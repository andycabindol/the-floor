import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Category, CategorySummary, ContentBundle, TriviaQuestion } from "@/content/types";
import type { CategoryContent } from "@/engine/commands";
import { MIN_QUESTIONS_PER_DUEL } from "@/engine/defaults";
import type { CategoryRef, QuestionRef } from "@/engine/types";
import { config, supabaseEnabled } from "./config";
import { getSupabaseStore } from "./store";
import { type CategoryRow, type QuestionRow, categoryToRow, questionToRow, rowToCategory, rowToQuestion } from "@/content/rows";

const SEED_FILE = path.join(process.cwd(), "data/seed/content.json");

export function creditFor(q: TriviaQuestion): string | null {
  if (!q.license && !q.creator) return null;
  const who = q.creator && q.creator !== "Unknown" ? q.creator : "Unknown author";
  return `${who} · ${q.license || "license unknown"}`;
}

export function isPlayable(q: TriviaQuestion): boolean {
  return !q.disabled && q.verified && !!q.imageUrl && !!q.answer.trim();
}

// --- Local (file) repository ----------------------------------------------

const localFile = () => path.join(config.dataDir, "content.json");
const g = globalThis as unknown as { __floorContent?: ContentBundle; __floorContentLock?: Promise<unknown> };

async function readLocal(): Promise<ContentBundle> {
  if (g.__floorContent) return g.__floorContent;
  const raw = (await fs.readFile(localFile(), "utf8").catch(() => null)) ?? (await fs.readFile(SEED_FILE, "utf8").catch(() => null));
  const bundle: ContentBundle = raw ? JSON.parse(raw) : { categories: [], questions: [] };
  g.__floorContent = bundle;
  return bundle;
}

async function writeLocal(bundle: ContentBundle) {
  g.__floorContent = bundle;
  await fs.mkdir(path.dirname(localFile()), { recursive: true });
  const tmp = `${localFile()}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(bundle));
  await fs.rename(tmp, localFile());
}

async function mutateLocal<T>(fn: (b: ContentBundle) => T): Promise<T> {
  const run = async () => {
    const bundle = structuredClone(await readLocal());
    const result = fn(bundle);
    await writeLocal(bundle);
    return result;
  };
  const p = (g.__floorContentLock ?? Promise.resolve()).then(run, run);
  g.__floorContentLock = p.catch(() => undefined);
  return p;
}

// --- Supabase repository ---------------------------------------------------

function db() {
  return getSupabaseStore().client;
}

async function sbCategories(): Promise<Category[]> {
  const { data, error } = await db().from("categories").select("*").order("sort_order");
  if (error) throw new Error(error.message);
  return (data as CategoryRow[]).map(rowToCategory);
}

async function sbQuestions(categoryId?: string): Promise<TriviaQuestion[]> {
  const out: TriviaQuestion[] = [];
  for (let from = 0; ; from += 1000) {
    let q = db().from("trivia_questions").select("*").order("sort_order").range(from, from + 999);
    if (categoryId) q = q.eq("category_id", categoryId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...(data as QuestionRow[]).map(rowToQuestion));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// --- Public API ------------------------------------------------------------

export async function listCategories(): Promise<Category[]> {
  if (supabaseEnabled()) return sbCategories();
  return [...(await readLocal()).categories].sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function listQuestions(categoryId?: string): Promise<TriviaQuestion[]> {
  if (supabaseEnabled()) return sbQuestions(categoryId);
  const all = (await readLocal()).questions;
  return (categoryId ? all.filter((q) => q.categoryId === categoryId) : all).sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function categorySummaries(usedIds: string[] = []): Promise<CategorySummary[]> {
  const [cats, qs] = await Promise.all([listCategories(), listQuestions()]);
  const used = new Set(usedIds);
  return cats.map((c) => {
    const mine = qs.filter((q) => q.categoryId === c.id);
    const playable = mine.filter(isPlayable);
    return {
      ...c,
      coverUrl: c.coverUrl ?? playable[0]?.thumbUrl ?? playable[0]?.imageUrl ?? null,
      total: mine.length,
      playable: playable.length,
      byDifficulty: {
        easy: playable.filter((q) => q.difficulty === "easy").length,
        medium: playable.filter((q) => q.difficulty === "medium").length,
        hard: playable.filter((q) => q.difficulty === "hard").length,
      },
      unusedThisGame: playable.filter((q) => !used.has(q.id)).length,
    };
  });
}

export function toQuestionRef(q: TriviaQuestion): QuestionRef {
  return {
    id: q.id,
    categoryId: q.categoryId,
    imageUrl: q.imageUrl,
    answer: q.answer,
    alternates: q.alternates,
    difficulty: q.difficulty,
    credit: creditFor(q),
  };
}

export async function loadCategoryContent(categoryId: string): Promise<CategoryContent | null> {
  const cats = await listCategories();
  const cat = cats.find((c) => c.id === categoryId && c.enabled);
  if (!cat) return null;
  const questions = (await listQuestions(categoryId)).filter(isPlayable).map(toQuestionRef);
  return { category: { id: cat.id, name: cat.name }, questions };
}

export async function playableCategoryRefs(allowed: string[]): Promise<CategoryRef[]> {
  const sums = await categorySummaries();
  return sums
    .filter((c) => c.enabled && c.playable >= MIN_QUESTIONS_PER_DUEL && (!allowed.length || allowed.includes(c.id)))
    .map((c) => ({ id: c.id, name: c.name, group: c.group }));
}

// --- CMS mutations -----------------------------------------------------------

export async function upsertCategory(c: Category) {
  if (supabaseEnabled()) {
    const { error } = await db().from("categories").upsert(categoryToRow(c));
    if (error) throw new Error(error.message);
    return;
  }
  await mutateLocal((b) => {
    const i = b.categories.findIndex((x) => x.id === c.id);
    if (i >= 0) b.categories[i] = c;
    else b.categories.push(c);
  });
}

export async function deleteCategory(id: string) {
  if (supabaseEnabled()) {
    const { error } = await db().from("categories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  await mutateLocal((b) => {
    b.categories = b.categories.filter((c) => c.id !== id);
    b.questions = b.questions.filter((q) => q.categoryId !== id);
  });
}

export async function upsertQuestions(qs: TriviaQuestion[]) {
  if (!qs.length) return;
  if (supabaseEnabled()) {
    for (let i = 0; i < qs.length; i += 500) {
      const { error } = await db().from("trivia_questions").upsert(qs.slice(i, i + 500).map(questionToRow));
      if (error) throw new Error(error.message);
    }
    return;
  }
  await mutateLocal((b) => {
    const index = new Map(b.questions.map((q, i) => [q.id, i]));
    for (const q of qs) {
      const i = index.get(q.id);
      if (i === undefined) b.questions.push(q);
      else b.questions[i] = q;
    }
  });
}

export async function deleteQuestion(id: string) {
  if (supabaseEnabled()) {
    const { error } = await db().from("trivia_questions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return;
  }
  await mutateLocal((b) => {
    b.questions = b.questions.filter((q) => q.id !== id);
  });
}
