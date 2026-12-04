/**
 * Finds real, freely licensed images for every catalog entry using the
 * Wikipedia "pageimages" API (free lead images only) and Wikimedia Commons
 * search, then records license/attribution metadata from Commons.
 *
 * Output: data/sourcing/candidates.json (reviewed before building the seed).
 *
 *   npx tsx scripts/source-images.ts [categoryId...]
 */
import fs from "node:fs/promises";
import path from "node:path";
import { catalog } from "./content/catalog";

const UA = "TheFloorPartyGame/1.0 (self-hosted family party game; https://github.com/)";
const OUT = path.join(process.cwd(), "data/sourcing/candidates.json");

type ParsedEntry = {
  key: string;
  categoryId: string;
  answer: string;
  source: string;
  alternates: string[];
  difficulty: "easy" | "medium" | "hard";
  search: boolean;
};

export type Candidate = {
  file: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  mime: string;
  license: string;
  licenseUrl: string;
  creator: string;
  attributionRequired: boolean;
  sourceUrl: string;
  description: string;
};

export type SourcedEntry = ParsedEntry & { candidates: Candidate[] };

const DIFF = { e: "easy", m: "medium", h: "hard" } as const;

export function parseEntry(categoryId: string, raw: string): ParsedEntry {
  const [answer, source = "", alts = "", d = "e"] = raw.split("|");
  const search = source.startsWith("@");
  return {
    key: `${categoryId}/${slug(answer)}`,
    categoryId,
    answer: answer.trim(),
    source: search ? source.slice(1) : source || answer,
    alternates: alts.split(";").map((s) => s.trim()).filter(Boolean).filter((s) => s.toLowerCase() !== answer.toLowerCase()),
    difficulty: DIFF[(d.trim() || "e") as keyof typeof DIFF] ?? "easy",
    search,
  };
}

export function slug(s: string) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function api(host: string, params: Record<string, string>) {
  const url = new URL(`https://${host}/w/api.php`);
  for (const [k, v] of Object.entries({ format: "json", formatversion: "2", ...params })) url.searchParams.set(k, v);
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } }).catch(() => null);
    if (res?.ok) return res.json();
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  console.warn(`API failed: ${url}`);
  return null;
}

function stripHtml(s = "") {
  return s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

type ImageInfoPage = {
  title: string;
  imageinfo?: Array<{
    url: string;
    thumburl?: string;
    width: number;
    height: number;
    mime: string;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string }>;
  }>;
};

/** Wikimedia only renders thumbnails at these standard widths. */
const STEPS = [250, 330, 500, 960, 1280];

/**
 * Builds a thumbnail URL from an original Commons file URL. Thumbnails are
 * served reliably; originals are heavily rate-limited for automated clients.
 */
export function thumbFor(rawUrl: string, width: number, mime: string, target = 1280): string | null {
  const originalUrl = rawUrl.split("?")[0];
  const m = originalUrl.match(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/);
  if (!m) return null;
  const [, a, ab, name] = m;
  const vector = mime === "image/svg+xml";
  const w = vector ? target : [...STEPS].reverse().find((s) => s <= Math.min(width, target));
  if (!w) return null;
  const suffix = vector ? ".png" : mime === "image/tiff" ? ".jpg" : "";
  const prefix = mime === "image/tiff" ? "lossy-page1-" : "";
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${a}/${ab}/${name}/${prefix}${w}px-${name}${suffix}`;
}

function toCandidate(p: ImageInfoPage): Candidate | null {
  const ii = p.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  const license = stripHtml(m.LicenseShortName?.value);
  const nonFree = (m.NonFree?.value ?? "").toLowerCase() === "true";
  if (nonFree || !license) return null;
  const url = thumbFor(ii.url, ii.width, ii.mime);
  const thumbUrl = thumbFor(ii.url, ii.width, ii.mime, 330);
  if (!url || !thumbUrl) return null;
  return {
    file: p.title,
    url,
    thumbUrl,
    width: ii.width,
    height: ii.height,
    mime: ii.mime,
    license,
    licenseUrl: m.LicenseUrl?.value ?? "",
    creator: stripHtml(m.Artist?.value) || "Unknown",
    attributionRequired: (m.AttributionRequired?.value ?? "true") !== "false",
    sourceUrl: ii.descriptionurl,
    description: stripHtml(m.ImageDescription?.value).slice(0, 200),
  };
}

export async function imageInfo(files: string[]): Promise<Map<string, Candidate>> {
  const out = new Map<string, Candidate>();
  for (let i = 0; i < files.length; i += 40) {
    const batch = files.slice(i, i + 40);
    const json = await api("commons.wikimedia.org", {
      action: "query",
      titles: batch.join("|"),
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: "1280",
    });
    if (!json) continue;
    const norm = new Map<string, string>((json.query?.normalized ?? []).map((n: { from: string; to: string }) => [n.to, n.from]));
    for (const p of json.query?.pages ?? []) {
      const c = toCandidate(p);
      if (c) {
        out.set(p.title, c);
        const from = norm.get(p.title);
        if (from) out.set(from, c);
      }
    }
  }
  return out;
}

export async function leadImages(titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 15) {
    const batch = titles.slice(i, i + 15);
    const json = await api("en.wikipedia.org", {
      action: "query",
      titles: batch.join("|"),
      prop: "pageimages",
      piprop: "name",
      pilicense: "free",
      redirects: "1",
    });
    if (!json) continue;
    const alias = new Map<string, string>();
    for (const n of json.query?.normalized ?? []) alias.set(n.to, n.from);
    for (const r of json.query?.redirects ?? []) alias.set(r.to, alias.get(r.from) ?? r.from);
    for (const p of json.query?.pages ?? []) {
      if (!p.pageimage) continue;
      out.set(p.title, `File:${p.pageimage}`);
      let t: string | undefined = p.title;
      while (t && alias.has(t)) {
        t = alias.get(t);
        if (t) out.set(t, `File:${p.pageimage}`);
      }
    }
  }
  return out;
}

export async function searchCommons(query: string, limit = 4): Promise<Candidate[]> {
  const json = await api("commons.wikimedia.org", {
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(limit + 4),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1280",
  });
  const pages: Array<ImageInfoPage & { index: number }> = json.query?.pages ?? [];
  return pages
    .sort((a, b) => a.index - b.index)
    .map(toCandidate)
    .filter((c): c is Candidate => !!c && c.width >= 500 && c.height >= 400)
    .slice(0, limit);
}

async function main() {
  const only = process.argv.slice(2);
  const existing: SourcedEntry[] = JSON.parse(await fs.readFile(OUT, "utf8").catch(() => "[]"));
  const keep = existing.filter((e) => only.length && !only.includes(e.categoryId));
  const results: SourcedEntry[] = [...keep];

  for (const cat of catalog) {
    if (only.length && !only.includes(cat.id)) continue;
    const entries = cat.entries.map((e) => parseEntry(cat.id, e));
    const wikiEntries = entries.filter((e) => !e.search);
    const leads = await leadImages(wikiEntries.map((e) => e.source));
    const infos = await imageInfo([...new Set(leads.values())]);
    let found = 0;
    for (const e of entries) {
      let candidates: Candidate[] = [];
      if (!e.search) {
        const file = leads.get(e.source);
        const c = file ? infos.get(file) : undefined;
        if (c) candidates.push(c);
        if (!c) candidates = await searchCommons(e.source, 3);
      } else {
        candidates = await searchCommons(e.source, 4);
      }
      if (candidates.length) found++;
      results.push({ ...e, candidates });
    }
    console.log(`${cat.id}: ${found}/${entries.length} with candidates`);
  }

  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(results, null, 1));
  console.log(`wrote ${results.length} entries to ${OUT}`);
}

if (process.argv[1]?.endsWith("source-images.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
