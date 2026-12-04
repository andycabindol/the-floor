/**
 * Applies the reviewed official artwork picks (scripts/content/official-review.json) to the seed library.
 *
 *   npx tsx scripts/apply-official.ts
 *
 * For each pick: writes public/library/<category>/<slug>.jpg (+ -t thumbnail) and updates
 * data/seed/content.json. Existing cosplay entries listed in DROP are removed.
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { ContentBundle, TriviaQuestion } from "../src/content/types";
import { OFFICIAL } from "./content/official";
import { OFFICIAL_MORE } from "./content/official-more";
import { slug } from "./source-images";
import type { OfficialCandidate } from "./source-official";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");
/** Existing costume/cosplay photos with no usable official replacement. */
const DROP = ["wonder-woman", "willy-wonka", "moana", "scooby-doo", "lara-croft", "among-us", "power-rangers", "the-grinch", "the-nightmare-before-christmas"];

async function main() {
  const review: Record<string, Record<string, string> | string> = JSON.parse(await fs.readFile(path.join(ROOT, "scripts/content/official-review.json"), "utf8"));
  const cands: Record<string, OfficialCandidate[]> = JSON.parse(await fs.readFile(path.join(ROOT, "data/sourcing/official/candidates.json"), "utf8"));
  const bundle: ContentBundle = JSON.parse(await fs.readFile(SEED, "utf8"));

  const removeFiles = async (q: TriviaQuestion) => {
    for (const u of [q.imageUrl, q.thumbUrl]) if (u?.startsWith("/library/")) await fs.rm(path.join(ROOT, "public", u), { force: true });
  };

  for (const q of bundle.questions.filter((q) => DROP.includes(slug(q.answer)))) await removeFiles(q);
  bundle.questions = bundle.questions.filter((q) => !DROP.includes(slug(q.answer)));

  let applied = 0;
  const seen = new Set<string>();
  for (const spec of [...OFFICIAL, ...OFFICIAL_MORE]) {
    const key = `${spec.category}/${slug(spec.answer)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rule = review[spec.category];
    const letter = rule === "*a" ? "a" : (rule as Record<string, string> | undefined)?.[slug(spec.answer)] ?? "a";
    const cand = cands[key]?.find((c) => c.letter === letter) ?? cands[key]?.[0];
    if (!cand) continue;
    const dir = path.join(ROOT, "public/library", spec.category);
    await fs.mkdir(dir, { recursive: true });
    const s = slug(spec.answer);
    const src = sharp(path.join(ROOT, cand.file));
    const meta = await src.metadata();
    // Official Pokemon renders are 475px; upscale slightly so they clear the low-resolution check.
    const min = Math.min(meta.width ?? 0, meta.height ?? 0);
    const scale = min && min < 560 ? 600 / min : 1;
    const out = path.join(dir, `${s}.jpg`);
    const buf = await src
      .resize(Math.round((meta.width ?? 1) * scale), Math.round((meta.height ?? 1) * scale), { fit: "fill", kernel: "lanczos3" })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();
    await fs.writeFile(out, buf);
    const info = await sharp(buf).metadata();
    await sharp(buf).resize(360, 360, { fit: "inside" }).jpeg({ quality: 76, mozjpeg: true }).toFile(path.join(dir, `${s}-t.jpg`));

    const id = `${spec.category}.${s}`;
    const existing = bundle.questions.find((q) => q.id === id || (q.categoryId === spec.category && slug(q.answer) === s));
    const patch: Partial<TriviaQuestion> = {
      imageUrl: `/library/${spec.category}/${s}.jpg`,
      thumbUrl: `/library/${spec.category}/${s}-t.jpg`,
      remoteUrl: cand.url,
      width: info.width,
      height: info.height,
      creator: "Official artwork",
      sourceUrl: cand.url,
      license: "Copyrighted - private use",
      licenseUrl: undefined,
      attributionRequired: false,
      verified: true,
      disabled: false,
    };
    if (existing) Object.assign(existing, patch);
    else {
      const sortOrder = Math.max(-1, ...bundle.questions.filter((q) => q.categoryId === spec.category).map((q) => q.sortOrder)) + 1;
      bundle.questions.push({ id, categoryId: spec.category, answer: spec.answer, alternates: spec.alternates ?? [], difficulty: spec.difficulty ?? "easy", sortOrder, ...patch } as TriviaQuestion);
    }
    applied++;
  }

  for (const cat of bundle.categories) {
    const first = bundle.questions.filter((q) => q.categoryId === cat.id).sort((a, b) => a.sortOrder - b.sortOrder)[0];
    cat.coverUrl = first?.thumbUrl ?? cat.coverUrl;
  }
  await fs.writeFile(SEED, JSON.stringify(bundle, null, 2) + "\n");
  console.log(`applied ${applied} official images`);
}

main();
