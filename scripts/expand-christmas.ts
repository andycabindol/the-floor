/**
 * Fleshes out thin Christmas categories by (1) reusing freely licensed images
 * from the full library backup, then (2) sourcing anything still missing.
 *
 *   npx tsx scripts/expand-christmas.ts
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { ContentBundle, TriviaQuestion } from "../src/content/types";
import { cleanCreator } from "./build-seed";
import { cacheName, download } from "./download-candidates";
import {
  imageInfo,
  leadImages,
  parseEntry,
  slug,
  type Candidate,
  type SourcedEntry,
} from "./source-images";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");
const FULL = path.join(ROOT, "data/seed/content.full.json");
const CACHE = path.join(ROOT, "data/sourcing/cache");
const LIBRARY = path.join(ROOT, "public/library");

/** Extra answers to add. Format matches catalog entries. */
const EXTRA: Record<string, string[]> = {
  "holiday-drinks": [
    "Champagne",
    "Punch|Punch (drink)|Fruit punch",
    "Coffee",
    "Tea",
    "Mexican hot chocolate|@Mexican hot chocolate|Champurrado|m",
    "Peppermint mocha|@Peppermint mocha|m",
    "Mulled cider|@Mulled cider|Hot cider|m",
    "Hot toddy",
    "Irish coffee",
    "Ginger tea|@Ginger tea|m",
    "Cranberry juice",
    "Sparkling cider|@Sparkling cider|m",
  ],
  "winter-weather": [
    "Beanie|Knit cap|Knit cap;Winter hat",
    "Earmuffs",
    "Parka",
    "Snow boots|@Snow boots|Boots|m",
    "Ski|Skiing|Skis",
    "Gloves|Glove|Winter gloves",
    "Winter coat|@Winter coat|Coat",
    "Sled|Sled|Sledge",
    "Snow shovel|@Snow shovel|m",
    "Icicle",
    "Blizzard",
    "Frost",
  ],
  "kids-presents": [
    "Doll",
    "Puzzle|Jigsaw puzzle|Jigsaw puzzle",
    "Crayons|Crayon|Crayon",
    "Board game",
    "Train set|Toy train|Toy train",
    "Building blocks|Toy block|Blocks",
    "Remote control car|Radio-controlled car|RC car|m",
    "Action figure",
    "Play-Doh|Play-Doh|Playdough",
    "Kite",
    "Video game console",
    "Art set|@art supplies crayons paints|Art kit|m",
    "Stuffed animal|Stuffed toy|Plush;Soft toy",
    "Scooter|Kick scooter|Scooter",
    "Drums|Drum|Toy drums|m",
    "Basketball|Basketball (ball)|Basketball",
  ],
  "winter-animals": [
    "Arctic fox",
    "Moose",
    "Husky|Siberian Husky|Husky",
    "Snowy owl",
    "Walrus",
    "Puffin|Atlantic puffin|Puffin",
    "Arctic hare",
    "Caribou|Reindeer|Caribou|m",
    "Beluga|Beluga whale|Beluga|m",
    "Lynx|Eurasian lynx|Lynx|m",
  ],
  "holiday-food": [
    "Roast turkey|Turkey as food|Turkey",
    "Mashed potatoes|Mashed potato|Mashed potato",
    "Stuffing||Dressing",
    "Gravy",
    "Cranberry sauce",
    "Dinner rolls|Bread roll|Rolls",
    "Green bean casserole",
    "Sweet potato casserole|@Sweet potato casserole|m",
    "Brussels sprouts|Brussels sprout",
    "Cornbread",
  ],
  "christmas-treats": [
    "Chocolate",
    "Macaron||Macaroon|m",
    "Cupcake",
    "Cinnamon roll",
    "Biscotti||m",
    "Shortbread",
    "Peppermint bark|@Peppermint bark|m",
    "Fudge",
  ],
  "santas-workshop": [
    "Toy workshop|@toy workshop|Workshop|m",
    "Workbench",
    "Hammer",
    "Paintbrush",
    "Ribbon",
    "Gift bag|@Gift bag|m",
    "Toy soldier",
  ],
};

function isCopyrighted(q: TriviaQuestion) {
  return /copyrighted|private use/i.test(q.license);
}

function cloneInto(catId: string, order: number, src: TriviaQuestion, answer: string, alts: string[], difficulty: TriviaQuestion["difficulty"]): TriviaQuestion {
  const s = slug(answer);
  return {
    ...src,
    id: `${catId}.${s}`,
    categoryId: catId,
    answer,
    alternates: alts,
    difficulty,
    disabled: false,
    verified: true,
    sortOrder: order,
  };
}

async function sourceMissing(categoryId: string, entries: string[]): Promise<SourcedEntry[]> {
  const parsed = entries.map((e) => parseEntry(categoryId, e));
  const leads = await leadImages(parsed.filter((e) => !e.search).map((e) => e.source));
  const infos = await imageInfo([...new Set(leads.values())]);
  const results: SourcedEntry[] = [];
  let found = 0;
  for (const e of parsed) {
    let candidates: Candidate[] = [];
    if (!e.search) {
      const file = leads.get(e.source);
      const c = file ? infos.get(file) : undefined;
      if (c) candidates.push(c);
      if (!c) {
        // fall through to commons search via imageInfo on empty — use lead search by re-querying
        const { default: _ } = { default: null };
        void _;
      }
    }
    // Commons search for @query entries or failed leads — duplicate thin search from source-images
    if (!candidates.length) {
      candidates = await searchCommons(e.source, 3);
    }
    if (candidates.length) found++;
    results.push({ ...e, candidates });
  }
  console.log(`  sourced ${categoryId}: ${found}/${entries.length}`);
  return results;
}

async function searchCommons(query: string, limit: number): Promise<Candidate[]> {
  const UA = "TheFloorPartyGame/1.0 (self-hosted family party game; https://github.com/)";
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({
    format: "json",
    formatversion: "2",
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(limit + 4),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1280",
  })) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { "User-Agent": UA } }).catch(() => null);
  if (!res?.ok) return [];
  const json = await res.json();
  const pages = json.query?.pages ?? [];
  const files = pages.map((p: { title: string }) => p.title);
  const infos = await imageInfo(files);
  return files.map((f: string) => infos.get(f)).filter(Boolean).slice(0, limit) as Candidate[];
}

async function main() {
  const bundle: ContentBundle = JSON.parse(fs.readFileSync(SEED, "utf8"));
  const full: ContentBundle = JSON.parse(fs.readFileSync(FULL, "utf8"));
  const existing = new Set(bundle.questions.map((q) => `${q.categoryId}::${q.answer.toLowerCase()}`));
  let reused = 0;
  const stillNeed: Record<string, string[]> = {};

  for (const [categoryId, entries] of Object.entries(EXTRA)) {
    for (const raw of entries) {
      const parsed = parseEntry(categoryId, raw);
      const key = `${categoryId}::${parsed.answer.toLowerCase()}`;
      if (existing.has(key)) continue;

      const src = full.questions.find(
        (q) => q.answer.toLowerCase() === parsed.answer.toLowerCase() && q.verified && !q.disabled && !isCopyrighted(q) && q.imageUrl,
      );
      if (src) {
        const order = bundle.questions.filter((q) => q.categoryId === categoryId).length;
        bundle.questions.push(cloneInto(categoryId, order, src, parsed.answer, parsed.alternates, parsed.difficulty));
        existing.add(key);
        reused++;
        console.log(`  reuse ${categoryId}.${slug(parsed.answer)} ← ${src.id}`);
      } else {
        (stillNeed[categoryId] ??= []).push(raw);
      }
    }
  }
  console.log(`Reused ${reused} from full library.`);

  fs.mkdirSync(CACHE, { recursive: true });
  let downloaded = 0;
  for (const [categoryId, entries] of Object.entries(stillNeed)) {
    if (!entries.length) continue;
    console.log(`Sourcing ${categoryId} (+${entries.length})…`);
    const sourced = await sourceMissing(categoryId, entries);
    for (const e of sourced) {
      const c = e.candidates[0];
      if (!c) {
        console.log(`  skip ${e.key} (no free candidate)`);
        continue;
      }
      const dest = path.join(CACHE, cacheName(e.key, 0));
      const r = await download(c.url, dest);
      if (r === "fail") {
        console.log(`  fail ${e.key} ${c.url}`);
        continue;
      }
      const catDir = path.join(LIBRARY, e.categoryId);
      fs.mkdirSync(catDir, { recursive: true });
      const s = slug(e.answer);
      const file = path.join(catDir, `${s}.jpg`);
      const thumb = path.join(catDir, `${s}-t.jpg`);
      fs.copyFileSync(dest, file);
      await sharp(dest).resize(360, 360, { fit: "inside" }).jpeg({ quality: 76, mozjpeg: true }).toFile(thumb);
      const meta = await sharp(file).metadata();
      const order = bundle.questions.filter((q) => q.categoryId === e.categoryId).length;
      const q: TriviaQuestion = {
        id: `${e.categoryId}.${s}`,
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
        sortOrder: order,
      };
      const idx = bundle.questions.findIndex((x) => x.id === q.id);
      if (idx >= 0) bundle.questions[idx] = q;
      else bundle.questions.push(q);
      downloaded++;
      console.log(`  + ${q.id} (${c.license})`);
    }
  }

  for (const cat of bundle.categories) {
    const first = bundle.questions.find((q) => q.categoryId === cat.id && !q.disabled);
    cat.coverUrl = first?.thumbUrl ?? first?.imageUrl ?? cat.coverUrl;
  }

  fs.writeFileSync(SEED, `${JSON.stringify(bundle, null, 1)}\n`);
  console.log(`\nDone. Reused ${reused}, downloaded ${downloaded}.`);
  for (const cat of bundle.categories) {
    const n = bundle.questions.filter((q) => q.categoryId === cat.id && !q.disabled).length;
    console.log(`${cat.id.padEnd(22)} ${n}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
