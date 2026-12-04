/**
 * Validates the question library before game night.
 *
 *   npx tsx scripts/validate-images.ts [--content path/to/content.json] [--disable-broken]
 *
 * Checks every question for: a reachable, decodable image; low resolution; duplicate images
 * (perceptual hash); missing answers or license data. Reports categories with too few
 * playable questions. Exits non-zero when errors are found.
 * --disable-broken marks unreachable/undecodable questions as disabled (local content only).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import type { ContentBundle, TriviaQuestion } from "../src/content/types";

const run = promisify(execFile);
const ROOT = process.cwd();
const MIN_PLAYABLE = 6;
const TARGET = 25;
const LOW_RES = 480;

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function contentPath() {
  const explicit = arg("--content");
  if (explicit) return path.resolve(explicit);
  const local = path.join(ROOT, process.env.FLOOR_DATA_DIR ?? ".data", "content.json");
  return fs.existsSync(local) ? local : path.join(ROOT, "data/seed/content.json");
}

async function loadImage(url: string): Promise<Buffer> {
  if (url.startsWith("/api/files/")) return fs.promises.readFile(path.join(ROOT, process.env.FLOOR_DATA_DIR ?? ".data", "uploads", url.slice("/api/files/".length)));
  if (url.startsWith("/")) return fs.promises.readFile(path.join(ROOT, "public", url));
  // Remote images: curl is used because some hosts throttle Node's fetch.
  const { stdout } = await run("curl", ["-sfL", "--max-time", "30", "-A", "TheFloorPartyGame/1.0", url], { encoding: "buffer", maxBuffer: 30 * 1024 * 1024 });
  return stdout as unknown as Buffer;
}

/** Coarse 4×4 color signature, so same-shape images in different colors (flags) aren't duplicates. */
async function colorSig(buf: Buffer): Promise<number[]> {
  return [...(await sharp(buf).removeAlpha().resize(4, 4, { fit: "fill" }).raw().toBuffer())];
}

const colorDistance = (a: number[], b: number[]) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;

/** 64-bit difference hash. */
async function dHash(buf: Buffer): Promise<bigint> {
  const px = await sharp(buf).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let h = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h = (h << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
  return h;
}

const hamming = (a: bigint, b: bigint) => {
  let x = a ^ b;
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
};

type Issue = { level: "error" | "warn"; q?: TriviaQuestion; category?: string; message: string };

async function main() {
  const file = contentPath();
  const bundle: ContentBundle = JSON.parse(fs.readFileSync(file, "utf8"));
  console.log(`Validating ${bundle.questions.length} questions in ${path.relative(ROOT, file)}\n`);
  const issues: Issue[] = [];
  const hashes: { q: TriviaQuestion; h: bigint; c: number[] }[] = [];
  const broken = new Set<string>();
  const active = bundle.questions.filter((q) => !q.disabled);

  let done = 0;
  const queue = [...active];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let q = queue.shift(); q; q = queue.shift()) {
        if (!q.answer?.trim()) issues.push({ level: "error", q, message: "missing answer" });
        if (!q.license) issues.push({ level: "warn", q, message: "missing license" });
        if (q.attributionRequired && (!q.creator || q.creator === "Unknown")) issues.push({ level: "warn", q, message: "attribution required but creator unknown" });
        if (!q.verified) issues.push({ level: "warn", q, message: "license not reviewed (not playable)" });
        try {
          const buf = await loadImage(q.imageUrl);
          const meta = await sharp(buf).metadata();
          if (!meta.width || !meta.height) throw new Error("no dimensions");
          if (Math.max(meta.width, meta.height) < LOW_RES) issues.push({ level: "warn", q, message: `low resolution ${meta.width}×${meta.height}` });
          hashes.push({ q, h: await dHash(buf), c: await colorSig(buf) });
          if (q.thumbUrl && q.thumbUrl !== q.imageUrl) await loadImage(q.thumbUrl).catch(() => issues.push({ level: "warn", q, message: "thumbnail missing" }));
        } catch (err) {
          broken.add(q.id);
          issues.push({ level: "error", q, message: `image unavailable or unreadable (${err instanceof Error ? err.message.split("\n")[0] : err})` });
        }
        if (++done % 100 === 0) console.log(`  ${done}/${active.length}`);
      }
    }),
  );

  for (let i = 0; i < hashes.length; i++) {
    for (let j = i + 1; j < hashes.length; j++) {
      if (hamming(hashes[i].h, hashes[j].h) <= 3 && colorDistance(hashes[i].c, hashes[j].c) < 14) {
        issues.push({ level: "warn", q: hashes[j].q, message: `looks like a duplicate of ${hashes[i].q.id}` });
      }
    }
  }

  for (const c of bundle.categories) {
    const playable = active.filter((q) => q.categoryId === c.id && q.verified && !broken.has(q.id)).length;
    if (playable < MIN_PLAYABLE) issues.push({ level: c.enabled ? "error" : "warn", category: c.id, message: `only ${playable} playable questions (needs ${MIN_PLAYABLE})` });
    else if (playable < TARGET) issues.push({ level: "warn", category: c.id, message: `${playable} playable questions (aim for ${TARGET}+)` });
  }

  const errors = issues.filter((i) => i.level === "error");
  const warns = issues.filter((i) => i.level === "warn");
  for (const i of [...errors, ...warns]) console.log(`${i.level === "error" ? "ERROR" : "warn "}  ${i.q?.id ?? i.category}: ${i.message}`);
  console.log(`\n${errors.length} errors, ${warns.length} warnings`);

  if (process.argv.includes("--disable-broken") && broken.size) {
    for (const q of bundle.questions) if (broken.has(q.id)) q.disabled = true;
    fs.writeFileSync(file, JSON.stringify(bundle, null, 1));
    console.log(`Disabled ${broken.size} broken questions in ${path.relative(ROOT, file)}`);
  }
  process.exit(errors.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
