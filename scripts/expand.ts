/**
 * Grows the free (Wikimedia Commons) part of the library using scripts/content/expansion.ts.
 *
 *   npx tsx scripts/expand.ts source [category…]   # find candidates (Wikipedia lead images, Commons search)
 *   npx tsx scripts/expand.ts download             # cache candidate images (polite, sequential)
 *   npx tsx scripts/expand.ts sheets [category…]   # numbered contact sheets for review
 *   npx tsx scripts/expand.ts apply                # write public/library + data/seed/content.json
 *
 * Review: record exceptions in scripts/content/expand-review.json as { "<category>": { "<Answer>": null | "b" } }.
 * null rejects the entry; a letter picks another candidate. Everything else uses candidate "a".
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { ContentBundle, TriviaQuestion } from "../src/content/types";
import { cleanCreator } from "./build-seed";
import { EXPANSION, PEOPLE_CATEGORIES } from "./content/expansion";
import { download } from "./download-candidates";
import { type Candidate, imageInfo, leadImages, parseEntry, searchCommons, slug } from "./source-images";

const ROOT = process.cwd();
const DIR = path.join(ROOT, "data/sourcing/expand");
const CAND = path.join(DIR, "candidates.json");
const CACHE = path.join(DIR, "cache");
const SEED = path.join(ROOT, "data/seed/content.json");
const REVIEW = path.join(ROOT, "scripts/content/expand-review.json");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Item = ReturnType<typeof parseEntry> & { candidates: Candidate[] };
const cacheFile = (key: string, i: number) => path.join(CACHE, `${key.replace(/[/.]/g, "__")}__${i}.jpg`);
const readJson = async <T>(file: string, fallback: T): Promise<T> => JSON.parse(await fs.readFile(file, "utf8").catch(() => JSON.stringify(fallback)));

async function source(only: string[]) {
  const bundle: ContentBundle = await readJson(SEED, { categories: [], questions: [] });
  const have = new Set(bundle.questions.map((q) => q.id));
  const all: Record<string, Item> = await readJson(CAND, {});
  for (const [cat, raw] of Object.entries(EXPANSION)) {
    if (only.length && !only.includes(cat)) continue;
    const seen = new Set<string>();
    const entries = raw
      .map((r) => parseEntry(cat, r))
      .filter((e) => {
        if (seen.has(e.key) || have.has(e.key.replace("/", ".")) || all[e.key]) return false;
        seen.add(e.key);
        return true;
      });
    const wiki = entries.filter((e) => !e.search);
    const leads = await leadImages(wiki.map((e) => e.source));
    const infos = await imageInfo([...new Set(leads.values())]);
    let found = 0;
    for (const e of entries) {
      let candidates: Candidate[] = [];
      const file = e.search ? undefined : leads.get(e.source);
      const c = file ? infos.get(file) : undefined;
      if (c) candidates.push(c);
      if (!candidates.length && (e.search || !PEOPLE_CATEGORIES.has(cat))) {
        try {
          candidates = await searchCommons(e.source, 2);
        } catch {
          candidates = [];
        }
        await sleep(350);
      }
      if (candidates.length) found++;
      all[e.key] = { ...e, candidates };
    }
    console.log(`${cat}: ${found}/${entries.length} with candidates`);
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(CAND, JSON.stringify(all, null, 1));
  }
}

async function downloadAll() {
  const all: Record<string, Item> = await readJson(CAND, {});
  await fs.mkdir(CACHE, { recursive: true });
  const jobs = Object.values(all).flatMap((e) => e.candidates.map((c, i) => ({ url: c.url, dest: cacheFile(e.key, i) })));
  let ok = 0;
  let fail = 0;
  for (const [n, job] of jobs.entries()) {
    const r = await download(job.url, job.dest);
    if (r === "ok") {
      ok++;
      await sleep(Number(process.env.GAP_MS ?? 700));
    } else if (r === "fail") fail++;
    if (n % 50 === 0) console.log(`${n}/${jobs.length} (new ${ok}, failed ${fail})`);
  }
  console.log(`done: new ${ok}, failed ${fail}, total ${jobs.length}`);
}

async function sheets(only: string[]) {
  const all: Record<string, Item> = await readJson(CAND, {});
  const out = path.join(DIR, "sheets");
  await fs.mkdir(out, { recursive: true });
  const cell = 128;
  const label = 26;
  const cols = 8;
  const rows = 5;
  const cats = [...new Set(Object.values(all).map((e) => e.categoryId))].filter((c) => !only.length || only.includes(c));
  for (const cat of cats) {
    const tiles: { e: Item; i: number; file: string }[] = [];
    for (const e of Object.values(all).filter((x) => x.categoryId === cat))
      for (const i of e.candidates.keys()) {
        const file = cacheFile(e.key, i);
        if (await fs.access(file).then(() => true, () => false)) tiles.push({ e, i, file });
      }
    for (let page = 0; page * cols * rows < tiles.length; page++) {
      const chunk = tiles.slice(page * cols * rows, (page + 1) * cols * rows);
      const layers: OverlayOptions[] = [];
      for (const [n, t] of chunk.entries()) {
        const x = (n % cols) * cell;
        const y = Math.floor(n / cols) * (cell + label);
        const buf = await sharp(t.file).resize(cell - 6, cell - 6, { fit: "contain", background: "#fff" }).toBuffer();
        const name = t.e.answer.length > 20 ? `${t.e.answer.slice(0, 19)}…` : t.e.answer;
        const text = `<svg width="${cell}" height="${label}"><text x="3" y="11" font-family="Helvetica" font-size="11" font-weight="700">${name.replace(/&/g, "&amp;")}</text><text x="3" y="23" font-family="Helvetica" font-size="10" fill="#d00">${String.fromCharCode(97 + t.i)}</text></svg>`;
        layers.push({ input: buf, left: x + 3, top: y + 3 }, { input: Buffer.from(text), left: x, top: y + cell - 3 });
      }
      await sharp({ create: { width: cols * cell, height: rows * (cell + label), channels: 3, background: "#fff" } })
        .composite(layers)
        .jpeg({ quality: 76 })
        .toFile(path.join(out, `${cat}-${String(page + 1).padStart(2, "0")}.jpg`));
    }
  }
}

async function apply() {
  const all: Record<string, Item> = await readJson(CAND, {});
  const review: Record<string, Record<string, string | null>> = await readJson(REVIEW, {});
  const bundle: ContentBundle = await readJson(SEED, { categories: [], questions: [] });
  let added = 0;
  for (const e of Object.values(all)) {
    const choice = e.answer in (review[e.categoryId] ?? {}) ? review[e.categoryId][e.answer] : "a";
    if (!choice) continue;
    const idx = choice.charCodeAt(0) - 97;
    const c = e.candidates[idx];
    const src = cacheFile(e.key, idx);
    if (!c || !(await fs.access(src).then(() => true, () => false))) continue;
    const meta = await sharp(src).metadata();
    if (Math.min(meta.width ?? 0, meta.height ?? 0) < 240) continue;
    const s = slug(e.answer);
    const id = `${e.categoryId}.${s}`;
    if (bundle.questions.some((q) => q.id === id)) continue;
    const dir = path.join(ROOT, "public/library", e.categoryId);
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(src, path.join(dir, `${s}.jpg`));
    await sharp(src).resize(360, 360, { fit: "inside" }).jpeg({ quality: 76, mozjpeg: true }).toFile(path.join(dir, `${s}-t.jpg`));
    const sortOrder = Math.max(-1, ...bundle.questions.filter((q) => q.categoryId === e.categoryId).map((q) => q.sortOrder)) + 1;
    const q: TriviaQuestion = {
      id,
      categoryId: e.categoryId,
      answer: e.answer,
      alternates: e.alternates,
      difficulty: e.difficulty,
      imageUrl: `/library/${e.categoryId}/${s}.jpg`,
      remoteUrl: c.url,
      thumbUrl: `/library/${e.categoryId}/${s}-t.jpg`,
      width: meta.width ?? null,
      height: meta.height ?? null,
      creator: cleanCreator(c.creator),
      sourceUrl: c.sourceUrl,
      license: c.license,
      licenseUrl: c.licenseUrl,
      attributionRequired: c.attributionRequired,
      verified: true,
      disabled: false,
      sortOrder,
    };
    bundle.questions.push(q);
    added++;
  }
  await fs.writeFile(SEED, `${JSON.stringify(bundle, null, 2)}\n`);
  console.log(`added ${added} questions`);
}

const [cmd, ...rest] = process.argv.slice(2);
const run = { source, download: downloadAll, sheets, apply }[cmd as "source"];
if (!run) {
  console.log("usage: expand.ts source|download|sheets|apply [category…]");
  process.exit(1);
}
run(rest).catch((err) => {
  console.error(err);
  process.exit(1);
});
