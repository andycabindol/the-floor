/**
 * Replaces brand library images with Simple Icons marks (usually icon-only).
 * Private party use. Keeps Commons assets for brands with no SI slug.
 *
 *   npx tsx scripts/apply-simple-brand-marks.ts
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { ContentBundle } from "../src/content/types";
import { slug } from "./source-images";

const ROOT = process.cwd();
const SEED = path.join(ROOT, "data/seed/content.json");
const LIB = path.join(ROOT, "public/library/brands");
const ICONS = "/tmp/simple-icons/package/icons";

/** Answer → simple-icons filename (without .svg). */
const SLUGS: Record<string, string> = {
  Apple: "apple",
  Nike: "nike",
  "McDonald's": "mcdonalds",
  Starbucks: "starbucks",
  Target: "target",
  Shell: "shell",
  Audi: "audi",
  Toyota: "toyota",
  Volkswagen: "volkswagen",
  Ferrari: "ferrari",
  Android: "android",
  Instagram: "instagram",
  WhatsApp: "whatsapp",
  YouTube: "youtube",
  Spotify: "spotify",
  "Coca-Cola": "cocacola",
  Mitsubishi: "mitsubishi",
  Twitter: "x",
  Playstation: "playstation",
  Facebook: "facebook",
  Adidas: "adidas",
  Puma: "puma",
  BMW: "bmw",
  Honda: "honda",
  Ford: "ford",
  Chevrolet: "chevrolet",
  Tesla: "tesla",
  Samsung: "samsung",
  Sony: "sony",
  Amazon: "amazon",
  IKEA: "ikea",
  "Burger King": "burgerking",
  KFC: "kfc",
  Netflix: "netflix",
  Intel: "intel",
  Visa: "visa",
  Mastercard: "mastercard",
  PayPal: "paypal",
  Uber: "uber",
  Airbnb: "airbnb",
  Pinterest: "pinterest",
  Snapchat: "snapchat",
  TikTok: "tiktok",
  Adobe: "adobe",
  Reebok: "reebok",
  "Under Armour": "underarmour",
  Lamborghini: "lamborghini",
  Porsche: "porsche",
  "Red Bull": "redbull",
  "Taco Bell": "tacobell",
  Mini: "mini",
  Volvo: "volvo",
  Hyundai: "hyundai",
  Kia: "kia",
  Jeep: "jeep",
  Nikon: "nikon",
  Zoom: "zoom",
  Slack: "slack",
  Reddit: "reddit",
  Discord: "discord",
  Twitch: "twitch",
  Wikipedia: "wikipedia",
};

async function svgToJpg(svgPath: string, outJpg: string, outThumb: string) {
  let svg = await fs.readFile(svgPath, "utf8");
  // Dark mark on white — avoid transparent→black edges from the SVG rasterizer.
  svg = svg.replace(/fill="#[0-9A-Fa-f]{3,8}"/g, 'fill="#111111"');
  if (!/viewBox=/i.test(svg)) {
    /* keep as-is */
  }
  const buf = Buffer.from(svg);
  const white = { r: 255, g: 255, b: 255, alpha: 1 };
  await sharp(buf, { density: 384 })
    .ensureAlpha()
    .resize(900, 900, { fit: "contain", background: white })
    .extend({ top: 190, bottom: 190, left: 190, right: 190, background: white })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 92, mozjpeg: true })
    .toFile(outJpg);
  await sharp(outJpg).resize(360, 360, { fit: "inside" }).jpeg({ quality: 80, mozjpeg: true }).toFile(outThumb);
}

(async () => {
  const bundle: ContentBundle = JSON.parse(await fs.readFile(SEED, "utf8"));
  let ok = 0;
  let skip = 0;
  for (const [answer, icon] of Object.entries(SLUGS)) {
    const q = bundle.questions.find((x) => x.categoryId === "brands" && x.answer === answer);
    if (!q) {
      skip++;
      continue;
    }
    const src = path.join(ICONS, `${icon}.svg`);
    if (!(await fs.access(src).then(() => true, () => false))) {
      console.warn(`no icon ${answer} (${icon})`);
      skip++;
      continue;
    }
    const s = slug(answer);
    const jpg = path.join(LIB, `${s}.jpg`);
    const thumb = path.join(LIB, `${s}-t.jpg`);
    await svgToJpg(src, jpg, thumb);
    const meta = await sharp(jpg).metadata();
    Object.assign(q, {
      imageUrl: `/library/brands/${s}.jpg`,
      thumbUrl: `/library/brands/${s}-t.jpg`,
      remoteUrl: `https://cdn.jsdelivr.net/npm/simple-icons@11/icons/${icon}.svg`,
      width: meta.width ?? null,
      height: meta.height ?? null,
      creator: "Simple Icons",
      sourceUrl: `https://simpleicons.org/?q=${icon}`,
      license: "Trademark (mark path via Simple Icons)",
      licenseUrl: "https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md",
      attributionRequired: false,
      verified: true,
    });
    console.log(`OK ${answer}`);
    ok++;
  }
  const cat = bundle.categories.find((c) => c.id === "brands");
  if (cat) cat.description = "Guess the brand from its logo mark — no name shown.";
  await fs.writeFile(SEED, `${JSON.stringify(bundle, null, 2)}\n`);
  await fs.rm(path.join(ROOT, "data/content.json"), { force: true }).catch(() => {});
  console.log(`done: ${ok} marks, ${skip} skipped`);
})();
