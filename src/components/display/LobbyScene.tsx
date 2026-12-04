"use client";

import { jump } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import type { Player, PublicState } from "@/engine/types";
import { Avatar } from "../Avatar";

type Spot = { x: number; y: number };

function seeded(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random, non-overlapping spots (in vw/vh percentages) that stay clear of the title. */
export function lobbySpots(players: Player[], aspect: number, sizeVh: number): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  const placed: Spot[] = [];
  const rx = (sizeVh / aspect) * 1.25;
  const ry = sizeVh * 1.45;
  for (const p of players) {
    const rand = seeded(p.seed + 17);
    let best: Spot = { x: 50, y: 50 };
    let bestScore = -Infinity;
    for (let attempt = 0; attempt < 80; attempt++) {
      const s = { x: 6 + rand() * 88, y: 9 + rand() * 78 };
      const inTitle = s.x > 14 && s.x < 86 && s.y > 30 && s.y < 66;
      const clearance = placed.reduce((m, o) => Math.min(m, Math.hypot((s.x - o.x) / rx, (s.y - o.y) / ry)), 9);
      const score = (inTitle ? -5 : 0) + Math.min(clearance, 1.4);
      if (score > bestScore) {
        best = s;
        bestScore = score;
      }
      if (!inTitle && clearance > 1.15) break;
    }
    placed.push(best);
    spots.set(p.id, best);
  }
  return spots;
}

export function avatarSizeVh(count: number) {
  if (count <= 8) return 15;
  if (count <= 14) return 12.5;
  if (count <= 20) return 10.5;
  return 9;
}

export function LobbyScene({ state, label, qr, shareUrl }: { state: PublicState; label: string; qr: string | null; shareUrl: string }) {
  const players = state.players;
  const size = avatarSizeVh(players.length);
  const spots = useMemo(() => lobbySpots(players, 16 / 9, size), [players, size]);

  return (
    <div className="tv tv-floor-lines">
      <AnimatePresence>
        {players.map((p) => {
          const spot = spots.get(p.id)!;
          return (
            <motion.div
              key={p.id}
              className="absolute flex flex-col items-center"
              style={{ left: `${spot.x}vw`, top: `${spot.y}vh`, translateX: "-50%", translateY: "-50%" }}
              initial={{ scale: 0, y: 80, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1, left: `${spot.x}vw`, top: `${spot.y}vh` }}
              exit={{ scale: 0, opacity: 0, transition: jump(0.3) }}
              transition={{ ...jump(0.4) }}
            >
              <Avatar player={p} size={`${size}vh`} idle="float" />
              <div className="mt-[1vh] font-semibold whitespace-nowrap" style={{ fontSize: `${Math.max(1.6, size * 0.15)}vh` }}>
                {p.name}
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-[2.2vh] text-center">
        <motion.h1
          className="tv-hero"
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={jump(1)}
        >
          The Floor
        </motion.h1>
        <div className="tv-label">Christmas edition · {label}</div>
        <motion.div
          key={players.length}
          className="tabular font-normal"
          style={{ fontSize: "clamp(1.4rem, 3vw, 3rem)" }}
          initial={{ scale: 1.25 }}
          animate={{ scale: 1 }}
          transition={{ ...jump(0.4) }}
        >
          {players.length} {players.length === 1 ? "player" : "players"}
        </motion.div>
      </div>

      <div className="absolute bottom-[3vh] left-[3vw] text-dim" style={{ fontSize: "clamp(0.9rem, 1.2vw, 1.3rem)" }}>
        Game code <span className="font-bold tracking-[0.2em] text-ink">{state.id}</span>
      </div>

      {qr && (
        <div className="absolute right-[3vw] bottom-[3vh] flex flex-col items-center gap-2 border border-ink bg-paper p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Scan to host" style={{ width: "12vh", height: "12vh" }} />
          <div className="font-bold uppercase" style={{ fontSize: "clamp(0.7rem, 1vw, 1rem)", letterSpacing: "0.06em" }}>
            Scan to host
          </div>
          <div className="text-dim" style={{ fontSize: "clamp(0.6rem, 0.8vw, 0.85rem)" }}>
            {shareUrl.replace(/^https?:\/\//, "").split("/")[0]}
          </div>
        </div>
      )}
    </div>
  );
}
