/** Returns an unbiased integer in [0, max). */
export type Rng = { int(max: number): number; id(prefix?: string): string };

export function cryptoRng(): Rng {
  return {
    int(max) {
      if (max <= 0) throw new Error("max must be positive");
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      for (;;) {
        globalThis.crypto.getRandomValues(buf);
        if (buf[0] < limit) return buf[0] % max;
      }
    },
    id(prefix = "") {
      return prefix + globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    },
  };
}

/** Deterministic generator for tests (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  let n = 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (max) => Math.floor(next() * max),
    id: (prefix = "") => `${prefix}${(++n).toString(36).padStart(4, "0")}${Math.floor(next() * 1e6).toString(36)}`,
  };
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pick<T>(items: T[], rng: Rng): T {
  return items[rng.int(items.length)];
}
