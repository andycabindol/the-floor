/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Gathers official artwork candidates (see scripts/content/official.ts) into
 * data/sourcing/official/, plus numbered contact sheets for review.
 *
 *   npx tsx scripts/source-official.ts [categoryId...]
 *
 * Then review the sheets, record the chosen letter per entry in
 * scripts/content/official-review.json, and run `npx tsx scripts/apply-official.ts`.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import sharp, { type OverlayOptions } from "sharp";
import { OFFICIAL, type OfficialSpec, WIKIS } from "./content/official";
import { OFFICIAL_MORE } from "./content/official-more";
import { slug } from "./source-images";

const run = promisify(execFile);
const UA = "TheFloorPartyGame/1.0 (private family party game; not published)";
const OUT = path.join(process.cwd(), "data/sourcing/official");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type OfficialCandidate = { letter: string; file: string; url: string; source: string; page: string; width: number; height: number };

async function api(wiki: string, params: Record<string, string>): Promise<any> {
  const base = WIKIS[wiki];
  if (!base) return null;
  const url = `${base}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  try {
    const { stdout } = await run("curl", ["-sfL", "--max-time", "25", "-A", UA, url], { maxBuffer: 20 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

const BAD = /(icon|logo|stub|signature|favicon|symbol|flag|commons-|wikipedia|wiki\.png|noimage|placeholder|button|badge|banner|cover|poster)/i;

async function pageImageUrls(wiki: string, title: string, searched = false): Promise<string[]> {
  const urls: string[] = [];
  const main = await api(wiki, { action: "query", prop: "pageimages", piprop: "original", ...(wiki === "wp" || wiki === "wiki" || wiki === "bulbapedia" ? { pilicense: "any" } : {}), titles: title, redirects: "1" });
  const orig = main?.query?.pages?.[0]?.original?.source;
  if (orig) urls.push(orig);
  // Other images on the page, in page order (infoboxes usually come first).
  const parsed = await api(wiki, { action: "parse", page: title, prop: "images", redirects: "1" });
  const names: string[] = (parsed?.parse?.images ?? []).filter((n: string) => /\.(png|jpe?g|webp)$/i.test(n) && !BAD.test(n)).slice(0, 6);
  if (names.length) {
    const info = await api(wiki, { action: "query", prop: "imageinfo", iiprop: "url|size|mime", titles: names.map((n) => `File:${n}`).join("|") });
    const pages: any[] = info?.query?.pages ?? [];
    const byName = new Map(pages.map((p) => [String(p.title).replace(/^File:/, "").replace(/_/g, " "), p.imageinfo?.[0]]));
    for (const n of names) {
      const ii = byName.get(n.replace(/_/g, " "));
      if (ii?.url && ii.width >= 300 && ii.height >= 300 && /^image\/(png|jpeg|webp)/.test(ii.mime ?? "") && !urls.includes(ii.url)) urls.push(ii.url);
    }
  }
  if (!urls.length && !searched && wiki !== "wp" && wiki !== "wiki" && wiki !== "bulbapedia") {
    const found = await api(wiki, { action: "query", list: "search", srsearch: title.replace(/\s*\(.*\)$/, ""), srlimit: "1" });
    const hit = found?.query?.search?.[0]?.title;
    if (hit && hit !== title) return pageImageUrls(wiki, hit, true);
  }
  return urls;
}

async function download(url: string, file: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await run("curl", ["-sfL", "--max-time", "40", "-A", UA, url], { encoding: "buffer", maxBuffer: 40 * 1024 * 1024 });
    const img = sharp(stdout);
    const meta = await img.metadata();
    if (!meta.width || !meta.height) return null;
    await img.flatten({ background: "#ffffff" }).resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 88 }).toFile(file);
    return { width: Math.min(meta.width, 1280), height: Math.min(meta.height, 1280) };
  } catch {
    return null;
  }
}

const MORE_KEYS = new Set(OFFICIAL_MORE.map((m) => `${m.category}/${slug(m.answer)}`));
const maxCandidates = (spec: OfficialSpec) => (MORE_KEYS.has(`${spec.category}/${slug(spec.answer)}`) ? (spec.category === "pokemon" ? 1 : 3) : 5);

async function gather(spec: OfficialSpec): Promise<OfficialCandidate[]> {
  const key = `${spec.category}/${slug(spec.answer)}`;
  const dir = path.join(OUT, spec.category);
  await fs.mkdir(dir, { recursive: true });
  const found: { url: string; source: string; page: string }[] = [];
  for (const src of spec.sources) {
    const [wiki, ...rest] = src.split(":");
    const page = rest.join(":");
    if (wiki === "pokeapi") {
      found.push({ url: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${page}.png`, source: "PokeAPI official artwork", page: `#${page}` });
      continue;
    }
    for (const url of await pageImageUrls(wiki, page)) found.push({ url, source: wiki, page });
    await sleep(120);
    if (found.length >= 4) break;
  }
  const out: OfficialCandidate[] = [];
  for (const f of found.slice(0, maxCandidates(spec))) {
    const letter = String.fromCharCode(97 + out.length);
    const file = path.join(dir, `${slug(spec.answer)}-${letter}.jpg`);
    const dims = await download(f.url, file);
    if (dims && Math.min(dims.width, dims.height) < 200) await fs.rm(file, { force: true });
    else if (dims) out.push({ letter, file: path.relative(process.cwd(), file), url: f.url, source: f.source, page: f.page, ...dims });
  }
  console.log(`${key}: ${out.length} candidate(s)`);
  return out;
}

type Entry = { spec: OfficialSpec; cands: OfficialCandidate[] };

/** Tile sheet: one tile per candidate, labelled "Answer letter WxH". */
async function sheet(prefix: string, category: string, entries: Entry[]) {
  const dir = path.join(OUT, "sheets");
  await fs.mkdir(dir, { recursive: true });
  const small = category === "pokemon";
  const cell = small ? 128 : 172;
  const cols = small ? 8 : 6;
  const rows = small ? 6 : 5;
  const label = 30;
  const tiles = entries.flatMap(({ spec, cands }) => cands.map((c) => ({ spec, c })));
  const perSheet = cols * rows;
  for (let page = 0; page * perSheet < tiles.length; page++) {
    const chunk = tiles.slice(page * perSheet, (page + 1) * perSheet);
    const layers: OverlayOptions[] = [];
    for (const [i, { spec, c }] of chunk.entries()) {
      const x = (i % cols) * cell;
      const y = Math.floor(i / cols) * (cell + label);
      const buf = await sharp(path.join(process.cwd(), c.file)).resize(cell - 6, cell - 6, { fit: "contain", background: "#fff" }).toBuffer();
      const name = spec.answer.length > 22 ? `${spec.answer.slice(0, 21)}…` : spec.answer;
      const text = `<svg width="${cell}" height="${label}"><text x="3" y="13" font-family="Helvetica" font-size="12" font-weight="700">${name.replace(/&/g, "&amp;")}</text><text x="3" y="26" font-family="Helvetica" font-size="11" fill="#d00">${c.letter} ${c.width}x${c.height}</text></svg>`;
      layers.push({ input: buf, left: x + 3, top: y + 3 });
      layers.push({ input: Buffer.from(text), left: x, top: y + cell - 3 });
    }
    await sharp({ create: { width: cols * cell, height: rows * (cell + label), channels: 3, background: "#fff" } })
      .composite(layers)
      .jpeg({ quality: 78 })
      .toFile(path.join(dir, `${prefix}-${category}-${String(page + 1).padStart(2, "0")}.jpg`));
  }
}

async function main() {
  const only = process.argv.slice(2);
  const seen = new Set<string>();
  const specs = OFFICIAL_MORE.filter((s) => {
    const key = `${s.category}/${slug(s.answer)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return !only.length || only.includes(s.category);
  });
  const all: Record<string, OfficialCandidate[]> = {};
  const file = path.join(OUT, "candidates.json");
  try {
    Object.assign(all, JSON.parse(await fs.readFile(file, "utf8")));
  } catch {}
  const byCat = new Map<string, Entry[]>();
  let n = 0;
  for (const spec of specs) {
    const key = `${spec.category}/${slug(spec.answer)}`;
    const cands = all[key]?.length ? all[key] : await gather(spec);
    all[key] = cands;
    byCat.set(spec.category, [...(byCat.get(spec.category) ?? []), { spec, cands }]);
    if (++n % 25 === 0) await fs.writeFile(file, JSON.stringify(all, null, 1));
  }
  await fs.mkdir(OUT, { recursive: true });
  await fs.writeFile(file, JSON.stringify(all, null, 1));
  for (const [cat, entries] of byCat) await sheet("more", cat, entries.filter((e) => e.cands.length));
  for (const [cat, entries] of byCat) console.log(`${cat}: ${entries.filter((e) => e.cands.length).length}/${entries.length} have candidates; missing: ${entries.filter((e) => !e.cands.length).map((e) => e.spec.answer).join(", ")}`);
}

main();
