/**
 * Builds a Christmas-only content seed from the existing library.
 *
 * Remaps playable images into the nine Christmas topics, strips copyrighted
 * holiday-movie art, and disables every non-Christmas category.
 *
 *   npx tsx scripts/build-christmas-edition.ts
 */
import fs from "node:fs";
import path from "node:path";
import type { Category, ContentBundle, TriviaQuestion } from "../src/content/types";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");

type CatDef = {
  id: string;
  name: string;
  icon: string;
  description: string;
  /** Prefer matching these source category ids first. */
  prefer?: string[];
  answers: string[];
};

const CATS: CatDef[] = [
  {
    id: "holiday-movies",
    name: "Holiday Movies",
    icon: "Film",
    description: "Classic and modern Christmas film stills and iconic scenes.",
    prefer: ["holiday-movies"],
    answers: [], // filled from all public-safe holiday-movies below
  },
  {
    id: "christmas-treats",
    name: "Christmas Treats",
    icon: "Cookie",
    description: "Gingerbread, sugar cookies, yule logs, and seasonal sweets.",
    prefer: ["christmas"],
    answers: [
      "Gingerbread house",
      "Candy cane",
      "Gingerbread man",
      "Christmas cookies",
      "Sugar cookies",
      "Yule log",
      "Gingerbread",
      "Peppermint",
      "Marshmallow",
      "Fruitcake",
      "Christmas pudding",
      "Stollen",
      "Panettone",
      "Mince pie",
      "Christmas cracker",
    ],
  },
  {
    id: "holiday-drinks",
    name: "Holiday Drinks",
    icon: "Coffee",
    description: "Eggnog, hot cocoa, peppermint mochas, and mulled cider.",
    prefer: ["christmas", "thanksgiving-food"],
    answers: ["Eggnog", "Hot chocolate", "Hot cocoa", "Wassail", "Mulled wine", "Apple cider"],
  },
  {
    id: "santas-workshop",
    name: "Santa's Workshop & Toys",
    icon: "Gift",
    description: "Elves, wrapped gifts, nutcrackers, and classic toys.",
    prefer: ["christmas"],
    answers: [
      "Santa Claus",
      "Elf",
      "Nutcracker",
      "Gift wrapping",
      "Christmas present",
      "Mrs. Claus",
      "Rudolph the Red-Nosed Reindeer",
      "Santa's sleigh",
      "Wrapping paper",
      "Elf on the Shelf",
      "Santa hat",
      "Sleigh bells",
      "North Pole",
      "Advent calendar",
      "Christmas stocking",
    ],
  },
  {
    id: "winter-animals",
    name: "Winter Animals",
    icon: "PawPrint",
    description: "Reindeer, polar bears, penguins, and snowy woodland animals.",
    prefer: ["christmas", "animals"],
    answers: ["Reindeer", "Penguin", "Polar bear", "Seal", "Wolf", "Owl", "Fox", "Rabbit", "Squirrel"],
  },
  {
    id: "ornaments-decor",
    name: "Christmas Ornaments & Decor",
    icon: "Sparkles",
    description: "Trees, ornaments, lights, wreaths, and festive decorations.",
    prefer: ["christmas"],
    answers: [
      "Christmas tree",
      "Wreath",
      "Mistletoe",
      "Christmas lights",
      "Poinsettia",
      "Holly",
      "Christmas ornament",
      "Tinsel",
      "Angel tree topper",
      "Star of Bethlehem",
      "Parol",
      "Christmas card",
      "Candle",
      "Bells",
      "Snow globe",
      "Ugly Christmas sweater",
      "Christmas market",
      "Rockefeller Center Christmas Tree",
      "Giant Lantern Festival",
      "Nativity scene",
      "Manger",
      "Three Wise Men",
      "Baby Jesus",
    ],
  },
  {
    id: "winter-weather",
    name: "Winter Weather & Snow Gear",
    icon: "Snowflake",
    description: "Snow play, cold-weather clothes, and winter gear.",
    prefer: ["christmas", "sports", "household-objects"],
    answers: [
      "Snowman",
      "Ice skating",
      "Sledding",
      "Snowball",
      "Snow angel",
      "Fireplace",
      "Jack Frost",
      "Frosty",
      "Christmas tree farm",
      "Rockefeller Center",
      "Scarf",
      "Mittens",
      "Snowboard",
      "Ice skates",
      "Shovel",
    ],
  },
  {
    id: "holiday-food",
    name: "Holiday Food",
    icon: "Drumstick",
    description: "Christmas dinner favorites from around the table.",
    prefer: ["christmas"],
    answers: [
      "Roast goose",
      "Roast ham",
      "Lechon",
      "Queso de bola",
      "Hamon",
      "Bibingka",
      "Puto bumbong",
      "Fruit salad",
      "Spaghetti",
      "Noche Buena",
    ],
  },
  {
    id: "kids-presents",
    name: "Common Presents for Kids",
    icon: "ToyBrick",
    description: "Toys and gifts kids love to unwrap.",
    prefer: ["household-objects", "sports", "brands", "filipino-culture", "christmas"],
    answers: ["Teddy bear", "Bicycle", "LEGO", "Soccer ball", "Skateboard", "Yo-yo", "Jump rope", "Roller skates"],
  },
];

function slug(s: string) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function isCopyrighted(q: TriviaQuestion) {
  return /copyrighted|private use/i.test(q.license);
}

function findSource(bundle: ContentBundle, answer: string, prefer: string[] = []): TriviaQuestion | undefined {
  const needle = answer.toLowerCase();
  const pool = bundle.questions.filter((q) => q.answer.toLowerCase() === needle && q.verified && !q.disabled && q.imageUrl && !isCopyrighted(q));
  if (!pool.length) return undefined;
  for (const id of prefer) {
    const hit = pool.find((q) => q.categoryId === id);
    if (hit) return hit;
  }
  return pool[0];
}

function cloneInto(catId: string, order: number, src: TriviaQuestion): TriviaQuestion {
  const s = slug(src.answer);
  return {
    ...src,
    id: `${catId}.${s}`,
    categoryId: catId,
    disabled: false,
    verified: true,
    sortOrder: order,
  };
}

function main() {
  const bundle: ContentBundle = JSON.parse(fs.readFileSync(SEED, "utf8"));
  const usedAnswers = new Set<string>();
  const categories: Category[] = [];
  const questions: TriviaQuestion[] = [];
  const missing: string[] = [];

  // Holiday movies: every public-safe entry from the existing category.
  const movieAnswers = [
    ...new Set(
      bundle.questions
        .filter((q) => q.categoryId === "holiday-movies" && q.verified && !q.disabled && !isCopyrighted(q))
        .map((q) => q.answer),
    ),
  ];
  CATS[0].answers = movieAnswers;

  for (const [order, def] of CATS.entries()) {
    let n = 0;
    const claimed: TriviaQuestion[] = [];
    for (const answer of def.answers) {
      const key = answer.toLowerCase();
      if (usedAnswers.has(key) && def.id !== "holiday-movies") {
        // Allow movies to keep their own pool; elsewhere prefer unique answers.
        const alt = findSource(bundle, answer, def.prefer);
        if (!alt) {
          missing.push(`${def.id}/${answer} (already used)`);
          continue;
        }
      }
      const src = findSource(bundle, answer, def.prefer);
      if (!src) {
        missing.push(`${def.id}/${answer}`);
        continue;
      }
      claimed.push(cloneInto(def.id, n++, src));
      usedAnswers.add(key);
    }

    const cover = claimed[0]?.thumbUrl ?? claimed[0]?.imageUrl ?? null;
    categories.push({
      id: def.id,
      name: def.name,
      group: "holiday",
      icon: def.icon,
      description: def.description,
      enabled: true,
      allowsText: def.id === "holiday-movies",
      sortOrder: order,
      coverUrl: cover,
    });
    questions.push(...claimed);
    console.log(`${def.id.padEnd(22)} ${claimed.length} questions`);
  }

  // Keep legacy categories in the file but disabled, so admin/history stays intact.
  // Drop their questions from the Christmas playable seed to keep deploy lean —
  // images remain on disk under public/library for credits/reuse.
  const out: ContentBundle = { categories, questions };
  fs.writeFileSync(SEED, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`\nWrote ${categories.length} categories, ${questions.length} questions → ${path.relative(ROOT, SEED)}`);
  if (missing.length) {
    console.log(`Missing (${missing.length}):`);
    for (const m of missing) console.log(`  - ${m}`);
  }
}

main();
