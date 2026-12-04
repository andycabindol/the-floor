/**
 * Replaces Famous Brands images with symbol/icon marks (no wordmark text).
 * Uses curated Commons File: titles; allows non-free logos for private use.
 *
 *   npx tsx scripts/refresh-brand-marks.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { ContentBundle, TriviaQuestion } from "../src/content/types";
import { cleanCreator } from "./build-seed";
import { download } from "./download-candidates";
import { slug, thumbFor } from "./source-images";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");
const LIB = path.join(ROOT, "public/library/brands");
const CACHE = path.join(ROOT, "data/sourcing/brand-marks");
const UA = "TheFloorPartyGame/1.0 (private family party game)";

/** Answer → Commons File title (icon / mark only, not the wordmark). */
const MARKS: Record<string, string> = {
  Apple: "File:Apple logo black.svg",
  Nike: "File:Logo NIKE.svg",
  "McDonald's": "File:McDonald's Golden Arches.svg",
  Starbucks: "File:Starbucks Corporation Logo 2011.svg",
  Target: "File:Target Corporation logo (vector).svg",
  Shell: "File:Shell logo.svg",
  "Mercedes-Benz": "File:Mercedes-Benz Star 2010.svg",
  Audi: "File:Audi logo.svg",
  Toyota: "File:Toyota logo.svg",
  Volkswagen: "File:Volkswagen logo 2019.svg",
  Pepsi: "File:Pepsi logo 2014.svg",
  Ferrari: "File:Cavallino Rampante (8093475367).jpg",
  Lacoste: "File:Lacoste logo.svg",
  Android: "File:Android robot.svg",
  "Google Chrome": "File:Google Chrome icon (February 2022).svg",
  Instagram: "File:Instagram logo 2016.svg",
  WhatsApp: "File:WhatsApp.svg",
  YouTube: "File:YouTube full-color icon (2017).svg",
  Spotify: "File:Spotify logo without text.svg",
  LEGO: "File:Lego 2x4 brick.jpg",
  "Coca-Cola": "File:Coca-Cola Contour Bottle.svg",
  Converse: "File:Converse chuck taylor all star logo.svg",
  Crocs: "File:Crocs logo.svg",
  Mitsubishi: "File:Mitsubishi logo.svg",
  Twitter: "File:Twitter bird logo 2012.svg",
  Playstation: "File:PlayStation logo (only crown).svg",
  Facebook: "File:Facebook f logo (2019).svg",
  Adidas: "File:Adidas Logo.svg",
  Puma: "File:Puma logo.svg",
  BMW: "File:BMW.svg",
  Honda: "File:Honda logo.svg",
  Ford: "File:Ford Motor Company Logo.svg",
  Chevrolet: "File:Chevrolet bowtie.svg",
  Tesla: "File:Tesla Motors.svg",
  Samsung: "File:Samsung logo blue.svg",
  Sony: "File:Sony logo.svg",
  Microsoft: "File:Microsoft logo (2012).svg",
  Amazon: "File:Amazon icon.svg",
  IKEA: "File:Ikea logo.svg",
  "Burger King": "File:Burger King logo.svg",
  KFC: "File:KFC logo-2.svg",
  Subway: "File:Subway logo.svg",
  "Domino's": "File:Domino's pizza logo.svg",
  "Pizza Hut": "File:Pizza Hut logo.svg",
  Walmart: "File:Walmart Spark (2007).svg",
  Netflix: "File:Netflix icon.svg",
  Intel: "File:Intel logo (2006).svg",
  Nintendo: "File:Nintendo.svg",
  Xbox: "File:Xbox logo 2019.svg",
  Visa: "File:Visa Inc. logo.svg",
  Mastercard: "File:Mastercard-logo.svg",
  PayPal: "File:PayPal.svg",
  Uber: "File:Uber logo 2018.svg",
  Airbnb: "File:Airbnb Logo Bélo.svg",
  Pinterest: "File:Pinterest Logo.svg",
  Snapchat: "File:Snapchat logo.svg",
  TikTok: "File:TikTok logo.svg",
  Adobe: "File:Adobe Corporate Logo.svg",
  Reebok: "File:Reebok logo.svg",
  "Under Armour": "File:Under Armour logo.svg",
  "Levi's": "File:Levi Strauss & Co. logo.svg",
  Gucci: "File:Gucci logo.svg",
  Rolex: "File:Rolex logo.svg",
  Lamborghini: "File:Lamborghini Logo.svg",
  Porsche: "File:Porsche Logo.svg",
  Fanta: "File:Fanta logo.svg",
  Sprite: "File:Sprite logo.svg",
  "7-Eleven": "File:7-Eleven logo 2021.svg",
  Heinz: "File:Heinz Tomato Ketchup 57 logo.svg",
  "Kellogg's": "File:Kellogg's logo.svg",
  Nestlé: "File:Nestlé logo.svg",
  Oreo: "File:Oreo logo.svg",
  "Red Bull": "File:Red Bull logo.svg",
  "Hello Kitty": "File:Hello Kitty brand logo.svg",
  "Dunkin'": "File:Dunkin' Donuts.svg",
  "Taco Bell": "File:Taco Bell logo.svg",
  "Wendy's": "File:Wendy's logo.svg",
  Pringles: "File:Pringles logo.svg",
  Haribo: "File:Haribo logo.svg",
  Mini: "File:Mini Cooper logo.svg",
  Volvo: "File:Volvo logo 2014.svg",
  Lexus: "File:Lexus logo.svg",
  Hyundai: "File:Hyundai logo.svg",
  Kia: "File:Kia logo.svg",
  Jeep: "File:Jeep logo.svg",
  "Harley-Davidson": "File:Harley-Davidson logo.svg",
  Yamaha: "File:Yamaha logo.svg",
  Canon: "File:Canon logo.svg",
  Nikon: "File:Nikon logo.svg",
  Zoom: "File:Zoom Video Communications Logo.svg",
  Slack: "File:Slack_Icon.png",
  LinkedIn: "File:LinkedIn logo initial.svg",
  Reddit: "File:Reddit logo.svg",
  Discord: "File:Discord-Logo-Blurple.svg",
  Twitch: "File:Twitch icon.svg",
  Wikipedia: "File:Wikipedia-logo-v2.svg",
};

/** Relative crop box [left, top, width, height] as 0–1 fractions — cuts wordmarks off mark+text lockups. */
const CROPS: Record<string, [number, number, number, number]> = {
  Adidas: [0.15, 0.02, 0.7, 0.55],
  BMW: [0.22, 0.22, 0.56, 0.56],
  Starbucks: [0.05, 0.0, 0.9, 0.85],
  "Mercedes-Benz": [0.1, 0.05, 0.8, 0.8],
  Audi: [0.05, 0.25, 0.9, 0.5],
  Pepsi: [0.15, 0.05, 0.7, 0.9],
  Hyundai: [0.05, 0.05, 0.9, 0.7],
  Kia: [0.05, 0.05, 0.9, 0.7],
  Wikipedia: [0.18, 0.0, 0.64, 0.58],
  Subway: [0.05, 0.05, 0.9, 0.55],
  Dunkin: [0.05, 0.0, 0.9, 0.7],
  "Dunkin'": [0.05, 0.0, 0.9, 0.7],
};

/** Prefer these when the primary file fails or is a wordmark. */
const FALLBACKS: Record<string, string[]> = {
  Nike: ["File:Swoosh.svg", "File:Nike swoosh logo.svg"],
  Adidas: ["File:Adidas-Logo.svg", "File:Adidas three stripes.svg"],
  Apple: ["File:Apple logo grey.svg", "File:Apple Computer Logo black.svg"],
  "McDonald's": ["File:McDonalds Golden Arches.svg", "File:Golden Arches.svg"],
  Target: ["File:Target logo.svg", "File:Target Corporation bullseye.svg"],
  "Mercedes-Benz": ["File:Mercedes-Benz logo.svg", "File:Mercedes Benz Star.svg"],
  Audi: ["File:Audi rings.svg", "File:Audi Logo.svg"],
  Pepsi: ["File:Pepsi globe logo.svg", "File:Pepsi logo (2014).svg"],
  Ferrari: ["File:Cavallino Rampante (6062832356).jpg", "File:Il Cavallino Rampante (33202615).jpeg"],
  Spotify: ["File:Spotify icon.svg", "File:Spotify icon grey.svg"],
  YouTube: ["File:YouTube play button logo (2017).svg", "File:YouTube Icon.svg"],
  Twitter: ["File:Twitter Logo.svg", "File:Twitter bird.svg"],
  Facebook: ["File:Facebook Logo (2019).svg", "File:F Logo.svg"],
  Playstation: ["File:PlayStation logo.svg", "File:PlayStation 5 logo mark.svg"],
  BMW: ["File:BMW logo (gray).svg", "File:BMW logo (white).svg"],
  Chevrolet: ["File:Chevrolet logo.svg", "File:Chevrolet Bowtie.svg"],
  Tesla: ["File:Tesla Motors logo.svg", "File:Tesla T logo.svg"],
  Amazon: ["File:Amazonicon.svg", "File:Amazon logo.svg"],
  Mastercard: ["File:Mastercard logo.svg", "File:MasterCard Logo.svg"],
  Airbnb: ["File:Airbnb Logo Bélo.jpg", "File:Airbnb Logo.svg"],
  Pinterest: ["File:Pinterest logo.svg", "File:Pinterest P.svg"],
  Snapchat: ["File:Snapchat Ghost Logo.svg", "File:Snapchat Ghost.svg", "File:Ghostlogo.svg"],
  Reddit: ["File:Reddit Alien.svg", "File:Reddit logo orange.svg"],
  Discord: ["File:Discord logo.svg", "File:Discord-Logo-Color.svg"],
  Twitch: ["File:TwitchGlitchPurple.svg", "File:Twitch logo.svg"],
  Wikipedia: ["File:Wikipedia-logo-v2.svg", "File:Wikipedia W.svg"],
  Walmart: ["File:Walmart spark (2025).svg", "File:Walmart logo (2008).svg"],
  Netflix: ["File:Netflix N logo.svg", "File:Netflix logo.svg"],
  Xbox: ["File:Xbox Logo.svg", "File:Xbox sphere.svg"],
  LinkedIn: ["File:LinkedIn logo.svg", "File:LinkedIn Icon Blue.svg", "File:Linkedin.png"],
  Slack: ["File:Slack Icon.png", "File:Slack_Mark_Webstore_RGB.png"],
  Puma: ["File:Puma Formstrip logo.svg", "File:Jumping puma logo.svg", "File:Puma AG.svg"],
  Honda: ["File:Honda.svg", "File:Honda H logo.svg"],
  Volkswagen: ["File:VW logo.svg", "File:Volkswagen emblem.svg"],
  Toyota: ["File:Toyota.svg", "File:Toyota emblem.svg"],
  "Coca-Cola": ["File:Coca-Cola bottle.svg", "File:Classic coke bottle.svg"],
  Samsung: ["File:Samsung logo.svg", "File:Samsung Galaxy logo.svg"],
  Microsoft: ["File:Microsoft Windows logo - 2021.svg", "File:Windows logo - 2012.svg"],
  Instagram: ["File:Instagram glyph.svg", "File:IG logo.svg"],
  WhatsApp: ["File:WhatsApp logo.svg", "File:Whatsapp logo.svg"],
  Android: ["File:Android logo 2019.svg", "File:Android robot head.svg"],
  "Google Chrome": ["File:Google Chrome icon (2011).svg", "File:Chrome logo.svg"],
  LEGO: ["File:Red lego brick.png", "File:2x4 lego brick outline.svg"],
  Mitsubishi: ["File:Mitsubishi motors new logo.svg", "File:Mitsubishi Motors SVG logo 2.svg"],
  Crocs: ["File:Pair of Crocs.jpg", "File:Crocs Classic Clog.jpg", "File:Crocs.jpg"],
  "7-Eleven": ["File:Logo of 7-Eleven (transparent).svg", "File:Seven-Eleven Japan Logo.svg"],
  "Under Armour": ["File:Under Armour logo.svg", "File:UA logo mark.svg", "File:UA logo.svg"],
  "Levi's": ["File:Levi's logo.svg", "File:Levi Strauss logo.svg"],
  Heinz: ["File:Heinz ketchup bottle.jpg", "File:Heinz Tomato Ketchup.jpg"],
  "Hello Kitty": ["File:Hello Kitty.svg", "File:Sanrio Hello Kitty.png", "File:HelloKitty.png"],
  "Dunkin'": ["File:Dunkin' logo.svg", "File:Dunkin Donuts logo.svg"],
  "Taco Bell": ["File:Taco Bell.svg", "File:Taco Bell logo 2016.svg", "File:Tacobell.svg"],
  Pringles: ["File:Julius Pringles.svg", "File:Pringles.svg", "File:Pringles man.svg"],
  Hyundai: ["File:Hyundai Motor Company logo.svg", "File:Hyundai emblem.svg"],
  Kia: ["File:Kia Motors logo.svg", "File:Kia emblem.svg"],
  Zoom: ["File:Zoom logo.svg", "File:Zoom Communications logo.svg"],
  Mini: ["File:MINI logo.svg", "File:Logo Mini.svg", "File:Mini (marque) logo.svg"],
  Porsche: ["File:Porsche crest.svg", "File:Coat of arms of Porsche.svg", "File:Porsche Logo.svg"],
  Nestlé: ["File:Nestle logo.svg", "File:Nestlé.svg"],
  Subway: ["File:Subway (restaurant) logo.svg", "File:Subway logo arrows.svg"],
};

type Cand = {
  file: string;
  url: string;
  width: number;
  height: number;
  mime: string;
  license: string;
  licenseUrl: string;
  creator: string;
  attributionRequired: boolean;
  sourceUrl: string;
};

async function api(params: Record<string, string>) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  for (const [k, v] of Object.entries({ format: "json", formatversion: "2", ...params })) url.searchParams.set(k, v);
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } }).catch(() => null);
    if (res?.ok) return res.json();
    await new Promise((r) => setTimeout(r, 1200 * (i + 1)));
  }
  return null;
}

function stripHtml(s = "") {
  return s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

/** Like source-images toCandidate but keeps non-free logos (private use). */
function toCand(p: {
  title: string;
  imageinfo?: Array<{
    url: string;
    width: number;
    height: number;
    mime: string;
    descriptionurl: string;
    extmetadata?: Record<string, { value: string }>;
  }>;
}): Cand | null {
  const ii = p.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  const license = stripHtml(m.LicenseShortName?.value) || "Trademark";
  const url = thumbFor(ii.url, ii.width, ii.mime) ?? ii.url;
  if (!url) return null;
  return {
    file: p.title,
    url: url.split("?")[0],
    width: ii.width,
    height: ii.height,
    mime: ii.mime,
    license,
    licenseUrl: m.LicenseUrl?.value ?? "",
    creator: stripHtml(m.Artist?.value) || "Unknown",
    attributionRequired: (m.AttributionRequired?.value ?? "true") !== "false",
    sourceUrl: ii.descriptionurl,
  };
}

async function resolveFile(title: string): Promise<Cand | null> {
  const json = await api({
    action: "query",
    titles: title,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1280",
  });
  const page = json?.query?.pages?.[0];
  if (!page || page.missing) return null;
  return toCand(page);
}

async function resolveMark(answer: string): Promise<Cand | null> {
  const tries = [MARKS[answer], ...(FALLBACKS[answer] ?? [])].filter(Boolean) as string[];
  for (const title of tries) {
    const c = await resolveFile(title);
    if (c) return c;
  }
  // Last resort: Commons search for "<brand> logo svg" — take first vector-ish hit.
  const q = `${answer} logo svg`;
  const json = await api({
    action: "query",
    generator: "search",
    gsrsearch: q,
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1280",
  });
  const pages = (json?.query?.pages ?? []).sort((a: { index: number }, b: { index: number }) => a.index - b.index);
  for (const p of pages) {
    const c = toCand(p);
    if (!c) continue;
    const name = (p.title as string).toLowerCase();
    // Prefer files that look like marks, skip obvious wordmark-heavy product shots.
    if (/wordmark|word mark|logotype|text logo|with slogan|taycan|ipad|galaxy logo/.test(name)) continue;
    if (/\(text\)/.test(name)) continue;
    if (/\.svg$/i.test(p.title) || /logo|icon|emblem|mark|swoosh|bowtie|arches|crest|glyph|spark|brick|ghost|belo|cavallino/i.test(name)) return c;
  }
  return null;
}

async function main() {
  const only = new Set(process.argv.slice(2));
  const bundle: ContentBundle = JSON.parse(await fs.readFile(SEED, "utf8"));
  const brands = bundle.questions.filter(
    (q) => q.categoryId === "brands" && !q.disabled && (!only.size || only.has(q.answer) || only.has(slug(q.answer))),
  );
  await fs.mkdir(CACHE, { recursive: true });
  await fs.mkdir(LIB, { recursive: true });

  let ok = 0;
  let fail = 0;
  for (const q of brands) {
    const c = await resolveMark(q.answer);
    if (!c) {
      console.warn(`MISS  ${q.answer}`);
      fail++;
      continue;
    }
    const s = slug(q.answer);
    const cachePath = path.join(CACHE, `${s}.jpg`);
    const r = await download(c.url, cachePath);
    if (r === "fail" || !(await fs.access(cachePath).then(() => true, () => false))) {
      console.warn(`DLFAIL ${q.answer} (${c.file})`);
      fail++;
      continue;
    }
    // Optional crop to drop wordmarks, then contain on white so the mark fills the frame.
    let pipeline = sharp(cachePath);
    const box = CROPS[q.answer];
    if (box) {
      const meta0 = await sharp(cachePath).metadata();
      const w = meta0.width ?? 0;
      const h = meta0.height ?? 0;
      if (w && h) {
        const [lx, ty, bw, bh] = box;
        pipeline = sharp(cachePath).extract({
          left: Math.round(w * lx),
          top: Math.round(h * ty),
          width: Math.max(1, Math.round(w * bw)),
          height: Math.max(1, Math.round(h * bh)),
        });
      }
    }
    await pipeline
      .resize(1280, 1280, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90, mozjpeg: true })
      .toFile(path.join(LIB, `${s}.jpg`));
    await sharp(path.join(LIB, `${s}.jpg`))
      .resize(360, 360, { fit: "inside" })
      .jpeg({ quality: 80, mozjpeg: true })
      .toFile(path.join(LIB, `${s}-t.jpg`));
    const meta = await sharp(path.join(LIB, `${s}.jpg`)).metadata();
    const patch: Partial<TriviaQuestion> = {
      imageUrl: `/library/brands/${s}.jpg`,
      thumbUrl: `/library/brands/${s}-t.jpg`,
      remoteUrl: c.url,
      width: meta.width ?? null,
      height: meta.height ?? null,
      creator: cleanCreator(c.creator),
      sourceUrl: c.sourceUrl,
      license: c.license,
      licenseUrl: c.licenseUrl,
      attributionRequired: c.attributionRequired,
      verified: true,
    };
    Object.assign(q, patch);
    console.log(`OK    ${q.answer.padEnd(22)} ← ${c.file}`);
    ok++;
    await new Promise((r) => setTimeout(r, 400));
  }

  const cat = bundle.categories.find((c) => c.id === "brands");
  if (cat) {
    cat.description = "Guess the brand from its logo mark — no name shown.";
    const cover = brands.find((q) => q.answer === "Nike") ?? brands[0];
    if (cover) cat.coverUrl = cover.thumbUrl;
  }

  await fs.writeFile(SEED, `${JSON.stringify(bundle, null, 2)}\n`);
  // Clear content cache file used by the server if present.
  const dataContent = path.join(ROOT, "data/content.json");
  await fs.rm(dataContent, { force: true }).catch(() => {});
  console.log(`\ndone: ${ok} updated, ${fail} missed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
