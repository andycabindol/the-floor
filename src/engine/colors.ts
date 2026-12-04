/** Territory colors. Red is left out on purpose: it is reserved for strikes and losses. */
export const PLAYER_COLORS = [
  "#2f6bff", // blue
  "#1faa59", // green
  "#ffc400", // yellow
  "#8e4dff", // purple
  "#ff8a00", // orange
  "#00b8c4", // teal
  "#ff5fa8", // pink
  "#9bd400", // lime
  "#8b5a2b", // brown
  "#1b2a6b", // navy
  "#c2189b", // magenta
  "#5c6b7a", // slate
] as const;

const hsl = (h: number, s: number, l: number) => {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** Extra colors for big games: many hues at three brightness levels, skipping reds. */
const EXTRA_COLORS: string[] = (() => {
  const out: string[] = [];
  for (const [s, l] of [[75, 55], [85, 38], [70, 74]] as const) {
    for (let h = 15; h < 345; h += 15) out.push(hsl(h, s, l));
  }
  return out;
})();

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const gap = (a: string, b: string) => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
};

/** A color nobody is using: the hand-picked palette first, then whichever extra is farthest from the rest. */
export function nextColor(used: (string | undefined | null)[]): string {
  const taken = new Set(used.filter((c): c is string => !!c).map((c) => c.toLowerCase()));
  const free = PLAYER_COLORS.find((c) => !taken.has(c));
  if (free) return free;
  const mine = [...taken];
  let best = "";
  let bestGap = -1;
  for (const c of EXTRA_COLORS) {
    if (taken.has(c)) continue;
    const g = Math.min(...mine.map((m) => gap(c, m)));
    if (g > bestGap) {
      best = c;
      bestGap = g;
    }
  }
  return best || hsl((taken.size * 137) % 360, 70, 50);
}

/** Gives every player a color that nobody else has (fixes missing or duplicate colors from older games). Returns the same array when nothing changes. */
export function withUniqueColors<T extends { color?: string | null }>(players: T[]): T[] {
  const seen = new Set<string>();
  let changed = false;
  const out = players.map((p) => {
    const c = p.color?.toLowerCase();
    if (c && !seen.has(c)) {
      seen.add(c);
      return p;
    }
    changed = true;
    const color = nextColor([...seen, ...players.map((x) => x.color)]);
    seen.add(color.toLowerCase());
    return { ...p, color };
  });
  return changed ? out : players;
}

/** A player's territory color (older saved games without one fall back to their seed). */
export function colorOf(p: { color?: string | null; seed?: number }): string {
  return p.color ?? PLAYER_COLORS[(p.seed ?? 0) % PLAYER_COLORS.length];
}

/** Mixes `hex` toward white (0 = unchanged, 1 = white). */
export function lighten(hex: string, amount: number): string {
  const [r, g, b] = [(parseInt(hex.slice(1), 16) >> 16) & 255, (parseInt(hex.slice(1), 16) >> 8) & 255, parseInt(hex.slice(1), 16) & 255];
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, "0");
  return `#${mix(r)}${mix(g)}${mix(b)}`;
}

/** Black or white, whichever reads better on `hex`. */
export function inkOn(hex: string): "#000" | "#fff" {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150 ? "#000" : "#fff";
}
