/**
 * Politely downloads every sourced candidate image (sequentially, honoring
 * Retry-After) into data/sourcing/cache as 1280px-max JPEGs. These files are
 * used for review contact sheets and become the cached library images.
 *
 *   npx tsx scripts/download-candidates.ts
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { SourcedEntry } from "./source-images";

const UA = "TheFloorPartyGame/1.0 (personal family party game; one-time image cache; contact via Wikimedia talk)";
const ROOT = process.cwd();
const CACHE = path.join(ROOT, "data/sourcing/cache");
const GAP_MS = Number(process.env.GAP_MS ?? 900);

export function cacheName(key: string, index: number) {
  return `${key.replace(/[/.]/g, "__")}__${index}.jpg`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type CurlResult = { ok: boolean; status: number; body: Buffer; headers: { get(name: string): string | null } };

/** Wikimedia throttles Node's HTTP client aggressively; curl is treated like any other polite client. */
function curl(url: string): Promise<CurlResult | null> {
  return new Promise((resolve) => {
    execFile(
      "curl",
      ["-s", "-L", "-A", UA, "-D", "-", "--max-time", "60", url],
      { encoding: "buffer", maxBuffer: 50 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        let rest = stdout as Buffer;
        let status = 0;
        const headers = new Map<string, string>();
        for (;;) {
          const end = rest.indexOf("\r\n\r\n");
          if (end < 0) break;
          const head = rest.subarray(0, end).toString("latin1");
          if (!head.startsWith("HTTP/")) break;
          status = Number(head.split(" ")[1]);
          headers.clear();
          for (const line of head.split("\r\n").slice(1)) {
            const i = line.indexOf(":");
            if (i > 0) headers.set(line.slice(0, i).toLowerCase(), line.slice(i + 1).trim());
          }
          rest = rest.subarray(end + 4);
          if (status < 300 || status >= 400) break;
        }
        resolve({ ok: status >= 200 && status < 300, status, body: rest, headers: { get: (n) => headers.get(n.toLowerCase()) ?? null } });
      },
    );
  });
}

export async function download(url: string, dest: string): Promise<"ok" | "skip" | "fail"> {
  try {
    await fs.access(dest);
    return "skip";
  } catch {}
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await curl(url);
    if (res?.ok) {
      const buf = res.body;
      const out = await sharp(buf)
        .rotate()
        .flatten({ background: "#ffffff" })
        .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true })
        .toBuffer();
      await fs.writeFile(dest, out);
      return "ok";
    }
    const retry = Number(res?.headers.get("retry-after") ?? 0);
    const wait = res?.status === 429 ? Math.max(retry * 1000, 30_000) : 3000 * (attempt + 1);
    if (res && res.status === 404) return "fail";
    console.log(`  ${res?.status ?? "network"} — waiting ${Math.round(wait / 1000)}s`);
    await sleep(wait);
  }
  return "fail";
}

async function main() {
  const entries: SourcedEntry[] = JSON.parse(await fs.readFile(path.join(ROOT, "data/sourcing/candidates.json"), "utf8"));
  await fs.mkdir(CACHE, { recursive: true });
  const jobs = entries.flatMap((e) => e.candidates.map((c, i) => ({ url: c.url, dest: path.join(CACHE, cacheName(e.key, i)) })));
  let ok = 0;
  let fail = 0;
  for (const [n, job] of jobs.entries()) {
    const r = await download(job.url, job.dest);
    if (r === "ok") {
      ok++;
      await sleep(GAP_MS);
    }
    if (r === "fail") {
      fail++;
      console.log(`  failed ${job.url}`);
    }
    if (n % 50 === 0) console.log(`${n}/${jobs.length} (new ${ok}, failed ${fail})`);
  }
  console.log(`done: new ${ok}, failed ${fail}, total ${jobs.length}`);
}

if (process.argv[1]?.endsWith("download-candidates.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
