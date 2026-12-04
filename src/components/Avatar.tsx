"use client";

import type { CSSProperties } from "react";

type AvatarPlayer = { name: string; avatarUrl: string | null; thumbUrl?: string | null; seed?: number };

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Per-player variation for idle animations, so avatars never move in lockstep. */
export function motionVars(seed = 0, kind: "float" | "wiggle" = "float"): CSSProperties {
  const r = (n: number) => ((Math.sin(seed * 9301 + n * 49297) + 1) / 2) % 1;
  const base = kind === "float" ? 3.4 : 2.4;
  return {
    ["--dur" as string]: `${(base + r(1) * 1.8).toFixed(2)}s`,
    ["--delay" as string]: `-${(r(2) * 4).toFixed(2)}s`,
    ["--tilt" as string]: `${(kind === "float" ? 2.5 + r(3) * 3 : 1.5 + r(3) * 2).toFixed(2)}deg`,
    ["--bob" as string]: `${(-6 - r(4) * 10).toFixed(1)}px`,
  };
}

export function Avatar({
  player,
  size,
  idle,
  thumb = false,
  inverted = false,
  className = "",
  style,
}: {
  player: AvatarPlayer;
  size: string;
  idle?: "float" | "wiggle";
  thumb?: boolean;
  inverted?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const src = (thumb ? player.thumbUrl : null) ?? player.avatarUrl ?? player.thumbUrl ?? null;
  // Avatars are head cutouts with transparent backgrounds: no ring, no frame, just a floating head.
  const lift = inverted ? "drop-shadow(0 0 2px #fff) drop-shadow(0 0 6px rgba(255,255,255,.35))" : "drop-shadow(0 1px 1px rgba(0,0,0,.28))";
  return (
    <div
      className={`${idle === "float" ? "anim-float" : idle === "wiggle" ? "anim-wiggle" : ""} ${className}`}
      style={{ width: size, height: size, ...(idle ? motionVars(player.seed, idle) : {}), ...style }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={player.name} draggable={false} className="h-full w-full object-contain select-none" style={{ filter: lift }} />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center rounded-full font-extrabold"
          style={{ fontSize: `calc(${size} * 0.36)`, background: inverted ? "#fff" : "#e9e9e9", color: "#000" }}
        >
          {initials(player.name)}
        </div>
      )}
    </div>
  );
}
