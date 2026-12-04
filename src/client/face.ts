"use client";

import type { FaceDetector, ImageSegmenter } from "@mediapipe/tasks-vision";

export type Box = { x: number; y: number; w: number; h: number; score: number };
export type Crop = { cx: number; cy: number; size: number };

type Models = { detector: FaceDetector | null; segmenter: ImageSegmenter | null };
let models: Promise<Models> | null = null;

/** MediaPipe's WebAssembly runtime reports routine info through console.error. */
function quietMediapipeLogs() {
  const w = window as unknown as { __floorQuiet?: boolean };
  if (w.__floorQuiet) return;
  w.__floorQuiet = true;
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === "string" && /^(INFO|I\d{4}|W\d{4})[: ]|XNNPACK|TensorFlow Lite|gl_context/.test(args[0])) return;
    original(...args);
  };
}

/** Loads the face detector and selfie segmenter (self-hosted in /public/mediapipe). Never throws. */
export function loadModels(): Promise<Models> {
  quietMediapipeLogs();
  models ??= (async () => {
    try {
      const { FilesetResolver, FaceDetector, ImageSegmenter } = await import("@mediapipe/tasks-vision");
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const [detector, segmenter] = await Promise.all([
        FaceDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/mediapipe/models/blaze_face_short_range.tflite", delegate: "CPU" },
          runningMode: "IMAGE",
          minDetectionConfidence: 0.45,
        }).catch(() => null),
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/mediapipe/models/selfie_segmenter.tflite", delegate: "CPU" },
          runningMode: "IMAGE",
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        }).catch(() => null),
      ]);
      return { detector, segmenter };
    } catch {
      return { detector: null, segmenter: null };
    }
  })();
  return models;
}

const MAX_SIDE = 1280;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Draws any image source into an upright, size-limited canvas. */
export function normalize(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = canvas(w * scale, h * scale);
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/** Reads a photo file with EXIF orientation applied. */
export async function fileToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return normalize(bmp, bmp.width, bmp.height);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return normalize(img, img.naturalWidth, img.naturalHeight);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Captures the current video frame un-mirrored (the way other people see the player). */
export function videoToCanvas(video: HTMLVideoElement): HTMLCanvasElement {
  return normalize(video, video.videoWidth, video.videoHeight);
}

export async function detectFaces(photo: HTMLCanvasElement): Promise<Box[] | null> {
  const { detector } = await loadModels();
  if (!detector) return null;
  try {
    const res = detector.detect(photo);
    const boxes = res.detections
      .map((d) => ({
        x: d.boundingBox?.originX ?? 0,
        y: d.boundingBox?.originY ?? 0,
        w: d.boundingBox?.width ?? 0,
        h: d.boundingBox?.height ?? 0,
        score: d.categories?.[0]?.score ?? 0,
      }))
      .filter((b) => b.w > 12 && b.h > 12)
      .sort((a, b) => b.w * b.h - a.w * a.h);
    const main = boxes[0];
    // Drop weak, small detections (patterns on clothing) next to a clear main face.
    return boxes.filter((b) => b === main || (b.score >= 0.7 && b.w * b.h >= main.w * main.h * 0.12));
  } catch {
    return null;
  }
}

/** A tight square crop around the head: hair above, a little chin below, no shoulders. */
export function cropForFace(box: Box): Crop {
  const side = Math.max(box.w, box.h) * 1.85;
  return { cx: box.x + box.w / 2, cy: box.y + box.h * 0.3, size: side };
}

export function centerCrop(photo: HTMLCanvasElement): Crop {
  const side = Math.min(photo.width, photo.height) * 0.8;
  return { cx: photo.width / 2, cy: photo.height * 0.45, size: side };
}

/** The face box to use for masking when none was detected: a guess at the middle of the frame. */
function guessFace(photo: HTMLCanvasElement): Box {
  const s = Math.min(photo.width, photo.height) * 0.4;
  return { x: photo.width / 2 - s / 2, y: photo.height * 0.45 - s / 2, w: s, h: s, score: 0 };
}

/**
 * How much of each pixel belongs to the head, from 0 to 1. An egg-shaped ellipse around the
 * detected face (roomy on top for hair, ending at the chin so neck and shoulders are cut away),
 * with a soft edge. `roomy` leaves extra space when a person mask is also applied.
 */
function headAlpha(face: Box, roomy: boolean) {
  const cx = face.x + face.w / 2;
  const cy = face.y + face.h / 2;
  const rx = face.w * (roomy ? 0.9 : 0.72);
  const up = face.h * (roomy ? 1.0 : 0.9);
  // The mask ends right at the chin: no neck, no shoulders.
  const down = face.h * (roomy ? 0.56 : 0.54);
  return (x: number, y: number) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / (y < cy ? up : down);
    const d = Math.sqrt(dx * dx + dy * dy);
    const t = (1 - d) / 0.08;
    return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  };
}

/** The photo with everything but the head made transparent (works without any model). */
export function headOnly(photo: HTMLCanvasElement, face: Box | null): HTMLCanvasElement {
  const out = canvas(photo.width, photo.height);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(photo, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const px = img.data;
  const alpha = headAlpha(face ?? guessFace(photo), false);
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const i = (y * out.width + x) * 4 + 3;
      px[i] = Math.round(px[i] * alpha(x, y));
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

/**
 * Returns a head-only cutout: the person mask limited to the head region, so hair and face
 * float on a transparent background. Null when segmentation is unavailable on this device.
 */
export async function removeBackground(photo: HTMLCanvasElement, face: Box | null): Promise<HTMLCanvasElement | null> {
  const { segmenter } = await loadModels();
  if (!segmenter) return null;
  try {
    const result = segmenter.segment(photo);
    const masks = result.confidenceMasks ?? [];
    if (!masks.length) return null;
    const mask = masks[masks.length - 1];
    const data = mask.getAsFloat32Array();
    const mw = mask.width;
    const mh = mask.height;
    // Make sure the mask means "person": the face center should be confidently foreground.
    const fx = face ? face.x + face.w / 2 : photo.width / 2;
    const fy = face ? face.y + face.h / 2 : photo.height / 2;
    const probe = data[Math.min(mh - 1, Math.floor((fy / photo.height) * mh)) * mw + Math.min(mw - 1, Math.floor((fx / photo.width) * mw))];
    const invert = probe < 0.5;
    const out = canvas(photo.width, photo.height);
    const ctx = out.getContext("2d")!;
    ctx.drawImage(photo, 0, 0);
    const img = ctx.getImageData(0, 0, out.width, out.height);
    const px = img.data;
    const head = headAlpha(face ?? guessFace(photo), true);
    for (let y = 0; y < out.height; y++) {
      const my = Math.min(mh - 1, Math.floor((y / out.height) * mh));
      for (let x = 0; x < out.width; x++) {
        const mx = Math.min(mw - 1, Math.floor((x / out.width) * mw));
        let c = data[my * mw + mx];
        if (invert) c = 1 - c;
        const a = c <= 0.25 ? 0 : c >= 0.7 ? 1 : (c - 0.25) / 0.45;
        px[(y * out.width + x) * 4 + 3] = Math.round(a * a * (3 - 2 * a) * 255 * head(x, y));
      }
    }
    ctx.putImageData(img, 0, 0);
    result.close?.();
    return out;
  } catch {
    return null;
  }
}

/** Renders the square crop. Areas outside the photo stay transparent. */
export function renderCrop(source: HTMLCanvasElement, crop: Crop, outSize: number): HTMLCanvasElement {
  const c = canvas(outSize, outSize);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  const scale = outSize / crop.size;
  ctx.drawImage(source, (crop.size / 2 - crop.cx) * scale, (crop.size / 2 - crop.cy) * scale, source.width * scale, source.height * scale);
  return c;
}

async function toBlob(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", quality));
  if (webp && webp.type === "image/webp") return webp;
  const png = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!png) throw new Error("Could not encode image");
  return png;
}

export async function encodeAvatar(source: HTMLCanvasElement, crop: Crop) {
  let full = await toBlob(renderCrop(source, crop, 512), 0.86);
  if (full.size > 1_200_000) full = await toBlob(renderCrop(source, crop, 360), 0.8);
  const thumb = await toBlob(renderCrop(source, crop, 160), 0.82);
  return { full, thumb };
}
