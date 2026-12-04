/**
 * Loads the bundled question library (data/seed/content.json) into the active content store.
 *
 *   npx tsx scripts/seed.ts                 # local: merge into .data/content.json (keeps your own categories/questions)
 *   npx tsx scripts/seed.ts --supabase      # upsert into Supabase tables (needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
 *   npx tsx scripts/seed.ts --supabase --upload-images
 *                                           # also copy images into the "questions" storage bucket
 *
 * Without --upload-images, image URLs stay relative (/library/...) and are served by the app itself.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { categoryToRow, questionToRow } from "../src/content/rows";
import type { ContentBundle } from "../src/content/types";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");

function loadEnv() {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(ROOT, name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

function mergeLocal(seed: ContentBundle) {
  const file = path.join(ROOT, process.env.FLOOR_DATA_DIR ?? ".data", "content.json");
  if (!fs.existsSync(file)) {
    console.log("No local edits yet; the app reads data/seed/content.json directly.");
    return;
  }
  const local: ContentBundle = JSON.parse(fs.readFileSync(file, "utf8"));
  const cats = new Map(local.categories.map((c) => [c.id, c]));
  for (const c of seed.categories) cats.set(c.id, { ...c, enabled: cats.get(c.id)?.enabled ?? c.enabled });
  const qs = new Map(local.questions.map((q) => [q.id, q]));
  for (const q of seed.questions) {
    const prev = qs.get(q.id);
    qs.set(q.id, prev ? { ...q, disabled: prev.disabled, alternates: prev.alternates, difficulty: prev.difficulty } : q);
  }
  fs.writeFileSync(file, JSON.stringify({ categories: [...cats.values()], questions: [...qs.values()] }));
  console.log(`Merged ${seed.categories.length} categories and ${seed.questions.length} questions into ${path.relative(ROOT, file)}`);
}

async function seedSupabase(seed: ContentBundle, upload: boolean) {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local or the environment).");
  const db = createClient(url, key, { auth: { persistSession: false } });

  if (upload) {
    let n = 0;
    for (const q of seed.questions) {
      for (const field of ["imageUrl", "thumbUrl"] as const) {
        const rel = q[field];
        if (!rel?.startsWith("/library/")) continue;
        const objectPath = rel.slice("/library/".length);
        const data = fs.readFileSync(path.join(ROOT, "public", rel));
        const { error } = await db.storage.from("questions").upload(objectPath, data, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
        if (error) throw new Error(`${objectPath}: ${error.message}`);
        q[field] = db.storage.from("questions").getPublicUrl(objectPath).data.publicUrl;
      }
      if (++n % 50 === 0) console.log(`  uploaded ${n}/${seed.questions.length}`);
    }
  }

  const c = await db.from("categories").upsert(seed.categories.map(categoryToRow));
  if (c.error) throw new Error(c.error.message);
  for (let i = 0; i < seed.questions.length; i += 500) {
    const r = await db.from("trivia_questions").upsert(seed.questions.slice(i, i + 500).map(questionToRow));
    if (r.error) throw new Error(r.error.message);
  }
  console.log(`Upserted ${seed.categories.length} categories and ${seed.questions.length} questions into Supabase.`);
}

async function main() {
  loadEnv();
  if (!fs.existsSync(SEED)) throw new Error("data/seed/content.json is missing. Run `npm run content:build` first.");
  const seed: ContentBundle = JSON.parse(fs.readFileSync(SEED, "utf8"));
  if (process.argv.includes("--supabase")) await seedSupabase(seed, process.argv.includes("--upload-images"));
  else mergeLocal(seed);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
