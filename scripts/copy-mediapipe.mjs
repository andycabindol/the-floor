// Copies the MediaPipe WebAssembly runtime into /public so face detection runs without a CDN.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const src = path.join(process.cwd(), "node_modules/@mediapipe/tasks-vision/wasm");
const dest = path.join(process.cwd(), "public/mediapipe/wasm");
if (existsSync(src)) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
}
