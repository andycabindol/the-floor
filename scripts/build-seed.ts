/**
 * Builds the bundled question library from reviewed, downloaded candidates.
 *
 *   npx tsx scripts/build-seed.ts
 *
 * Inputs:  data/sourcing/candidates.json  (scripts/source-images.ts)
 *          data/sourcing/cache/*.jpg      (scripts/download-candidates.ts)
 *          scripts/content/review.json    (manual contact-sheet review)
 * Outputs: public/library/<category>/<slug>.jpg (+ -t.jpg thumbnails)
 *          data/seed/content.json
 *
 * Only categories present in review.json are included, and only their approved images.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Category, ContentBundle, TriviaQuestion } from "../src/content/types";
import { catalog } from "./content/catalog";
import { cacheName } from "./download-candidates";
import { type SourcedEntry, slug } from "./source-images";

const ROOT = process.cwd();
const CANDIDATES = path.join(ROOT, "data/sourcing/candidates.json");
const CACHE = path.join(ROOT, "data/sourcing/cache");
const REVIEW = path.join(ROOT, "scripts/content/review.json");
const LIBRARY = path.join(ROOT, "public/library");
const OUT = path.join(ROOT, "data/seed/content.json");

type Review = Record<string, Record<string, string | null>>;

export function cleanCreator(raw: string): string {
  let s = (raw || "").replace(/\s+/g, " ").trim();
  const made = s.match(/This work was made by (.+?) and released/i);
  if (made) s = made[1];
  s = s.replace(/^.*?derivative work:\s*/i, "");
  s = s.replace(/^(File|Datei):\S+\s*/i, "");
  s = s.split(/ The making of| Canon | Nikon | Sony | \[at\]| \(talk\)| \[user:| - Own work/i)[0];
  s = s.replace(/\S+@\S+/g, "").replace(/\s+/g, " ").trim();
  s = s.replace(/\s+(Facebook|Instagram|Twitter|Flickr|YouTube)$/i, "");
  if (s.length > 70) s = `${s.slice(0, 67).replace(/\s+\S*$/, "")}…`;
  return s || "Unknown";
}

async function main() {
  const entries: SourcedEntry[] = JSON.parse(fs.readFileSync(CANDIDATES, "utf8"));
  const review: Review = JSON.parse(fs.readFileSync(REVIEW, "utf8"));
  const categories: Category[] = [];
  const questions: TriviaQuestion[] = [];
  const skipped: string[] = [];

  for (const [order, cat] of catalog.entries()) {
    const decisions = review[cat.id];
    if (!decisions) {
      skipped.push(`${cat.id} (not reviewed)`);
      continue;
    }
    const dir = path.join(LIBRARY, cat.id);
    fs.mkdirSync(dir, { recursive: true });
    let n = 0;
    const used = new Set<string>();
    for (const e of entries.filter((x) => x.categoryId === cat.id)) {
      const choice = e.answer in decisions ? decisions[e.answer] : "a";
      if (choice === null || !e.candidates.length || used.has(slug(e.answer))) continue;
      used.add(slug(e.answer));
      const index = choice.charCodeAt(0) - 97;
      const c = e.candidates[index];
      const src = path.join(CACHE, cacheName(e.key, index));
      if (!c || !fs.existsSync(src)) {
        skipped.push(`${e.key} (missing download)`);
        continue;
      }
      const s = slug(e.answer);
      const file = path.join(dir, `${s}.jpg`);
      const thumb = path.join(dir, `${s}-t.jpg`);
      fs.copyFileSync(src, file);
      await sharp(src).resize(360, 360, { fit: "inside" }).jpeg({ quality: 76, mozjpeg: true }).toFile(thumb);
      const meta = await sharp(file).metadata();
      questions.push({
        id: `${cat.id}.${s}`,
        categoryId: cat.id,
        answer: e.answer,
        alternates: e.alternates,
        difficulty: e.difficulty,
        imageUrl: `/library/${cat.id}/${s}.jpg`,
        remoteUrl: c.url,
        thumbUrl: `/library/${cat.id}/${s}-t.jpg`,
        width: meta.width ?? null,
        height: meta.height ?? null,
        creator: cleanCreator(c.creator),
        sourceUrl: c.sourceUrl,
        license: c.license,
        licenseUrl: c.licenseUrl,
        attributionRequired: c.attributionRequired,
        verified: true,
        disabled: false,
        sortOrder: n++,
      });
    }
    const first = questions.find((q) => q.categoryId === cat.id);
    categories.push({
      id: cat.id,
      name: cat.name,
      group: cat.group,
      icon: cat.icon,
      description: cat.description,
      enabled: true,
      allowsText: !!cat.allowsText,
      sortOrder: order,
      coverUrl: first?.thumbUrl ?? null,
    });
    console.log(`${cat.id.padEnd(24)} ${n} questions`);
  }

  const bundle: ContentBundle = { categories, questions };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(bundle, null, 1)}\n`);
  console.log(`\n${categories.length} categories, ${questions.length} questions → ${path.relative(ROOT, OUT)}`);
  if (skipped.length) console.log(`Skipped: ${skipped.join(", ")}`);
}

if (process.argv[1]?.endsWith("build-seed.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
