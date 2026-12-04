/**
 * The game's motion style: low frame rate and jumpy, like stop-motion.
 * Every on-screen move happens in a handful of discrete steps instead of easing smoothly.
 */
export const JUMP_FPS = 8;

export function stepEase(frames: number) {
  const n = Math.max(2, Math.round(frames));
  return (t: number) => Math.min(1, Math.ceil(t * n - 1e-9) / n);
}

/** A stepped tween lasting `seconds`, updating about JUMP_FPS times per second. */
export function jump(seconds = 0.4, fps = JUMP_FPS) {
  return { duration: seconds, ease: stepEase(seconds * fps) };
}
