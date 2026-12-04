"use client";

import { jump, stepEase } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useMemo } from "react";
import { useViewport } from "@/client/useViewport";
import { colorOf, PLAYER_COLORS } from "@/engine/colors";
import { territorySize } from "@/engine/grid";
import type { Player, PublicState } from "@/engine/types";
import { Avatar } from "../Avatar";
import { FloorGrid } from "../FloorGrid";

function Confetti({ seed }: { seed: number }) {
  const pieces = useMemo(() => {
    const colors = ["#000", ...PLAYER_COLORS, ...PLAYER_COLORS];
    return Array.from({ length: 90 }, (_, i) => {
      const r = (n: number) => ((Math.sin((seed + i) * 127.1 + n * 311.7) + 1) / 2) % 1;
      return {
        x: r(1) * 100,
        size: 0.8 + r(2) * 1.4,
        delay: r(3) * 2.5,
        dur: 3.2 + r(4) * 2.6,
        rot: r(5) * 720 - 360,
        drift: (r(6) - 0.5) * 18,
        color: colors[Math.floor(r(7) * colors.length)],
        wide: r(8) > 0.5,
      };
    });
  }, [seed]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {pieces.map((p, i) => (
        <motion.div
          key={i}
          className="absolute top-0"
          style={{ left: `${p.x}vw`, width: `${p.wide ? p.size * 1.8 : p.size}vh`, height: `${p.size}vh`, background: p.color }}
          initial={{ y: "-10vh", rotate: 0, x: 0 }}
          animate={{ y: "110vh", rotate: p.rot, x: `${p.drift}vw` }}
          transition={{ duration: p.dur, delay: p.delay, repeat: Infinity, ease: stepEase(p.dur * 6) }}
        />
      ))}
    </div>
  );
}

function Crown({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 120 84" className={className} style={style} aria-hidden>
      <path d="M10 72 L6 24 L36 46 L60 8 L84 46 L114 24 L110 72 Z" fill="#ffc400" stroke="#000" strokeWidth="6" strokeLinejoin="round" />
      <rect x="10" y="66" width="100" height="12" rx="3" fill="#ffc400" stroke="#000" strokeWidth="6" />
      <circle cx="6" cy="22" r="7" fill="#ff5fa8" stroke="#000" strokeWidth="4" />
      <circle cx="60" cy="8" r="8" fill="#2f6bff" stroke="#000" strokeWidth="4" />
      <circle cx="114" cy="22" r="7" fill="#1faa59" stroke="#000" strokeWidth="4" />
      <circle cx="36" cy="60" r="4" fill="#fff" stroke="#000" strokeWidth="3" />
      <circle cx="60" cy="60" r="4" fill="#fff" stroke="#000" strokeWidth="3" />
      <circle cx="84" cy="60" r="4" fill="#fff" stroke="#000" strokeWidth="3" />
    </svg>
  );
}

/** A ring of the champion's head, ticking around them in jumps; every third head tumbles. */
function HeadRing({ champ, count = 14, radiusVh = 27, headVh = 11 }: { champ: Player; count?: number; radiusVh?: number; headVh?: number }) {
  const spin = { duration: 9, repeat: Infinity, ease: stepEase(54) } as const;
  return (
    <motion.div className="pointer-events-none absolute inset-0" animate={{ rotate: 360 }} transition={spin}>
      {Array.from({ length: count }, (_, i) => {
        const a = (360 / count) * i;
        const tumble = i % 3 === 0;
        return (
          <div
            key={i}
            className="absolute"
            style={{ left: "50%", top: "50%", width: `${headVh}vh`, height: `${headVh}vh`, transform: `translate(-50%, -50%) rotate(${a}deg) translateY(-${radiusVh}vh) rotate(${-a}deg)` }}
          >
            <motion.div
              className="h-full w-full"
              animate={{ rotate: tumble ? 720 : -360 }}
              transition={tumble ? { duration: 4.5, repeat: Infinity, ease: stepEase(18) } : spin}
            >
              <div style={{ transform: i % 2 ? "scaleX(-1)" : undefined }}>
                <Avatar player={champ} size={`${headVh * (i % 2 ? 0.86 : 1)}vh`} thumb idle={i % 2 ? "wiggle" : undefined} />
              </div>
            </motion.div>
          </div>
        );
      })}
    </motion.div>
  );
}

function Hop({ text }: { text: string }) {
  return (
    <span aria-label={text}>
      {[...text].map((ch, i) => (
        <span key={i} aria-hidden className="anim-hop inline-block" style={{ animationDelay: `${i * 0.11}s`, whiteSpace: "pre" }}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function rankPlayers(state: PublicState): Player[] {
  return [...state.players].sort((a, b) => {
    if (a.id === state.championId) return -1;
    if (b.id === state.championId) return 1;
    return (b.eliminatedAt ?? 0) - (a.eliminatedAt ?? 0) || b.duelsWon - a.duelsWon;
  });
}

function duration(ms: number) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex flex-col items-center px-[2.5vw]">
      <div className="tabular font-extrabold" style={{ fontSize: "clamp(1.8rem, 4vw, 4.5rem)", lineHeight: 1 }}>
        {value}
      </div>
      <div className="tv-label mt-[0.8vh]">{label}</div>
    </div>
  );
}

export function VictoryScene({ state, now }: { state: PublicState; now: number }) {
  const vp = useViewport();
  const champ = state.players.find((p) => p.id === state.championId);
  const start = state.victoryStartedAt ?? state.stageStartedAt;
  const elapsed = now - start;
  const grid = state.grid;
  const takeoverDone = grid ? 500 + (grid.rows + grid.cols) * 140 + 900 : 0;

  if (state.gameOverView === "standings") {
    const ranked = rankPlayers(state);
    const cols = ranked.length > 20 ? 3 : ranked.length > 8 ? 2 : 1;
    const perCol = Math.ceil(ranked.length / cols);
    const rowVh = Math.min(8, 72 / perCol);
    return (
      <div className="tv flex flex-col items-center px-[6vw] pt-[5vh]">
        <div className="tv-label">Final standings</div>
        <div className="font-extrabold uppercase" style={{ fontSize: "clamp(2rem, 4.5vw, 5rem)" }}>
          The Floor
        </div>
        <div
          className="mt-[3vh] grid w-full grid-flow-col gap-x-[4vw]"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${perCol}, ${rowVh}vh)` }}
        >
          {ranked.map((p, i) => (
            <motion.div
              key={p.id}
              className="flex items-center gap-[1.4vw] border-t-2 border-ink"
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.06 }}
              style={{ background: i === 0 ? "#000" : undefined, color: i === 0 ? "#fff" : undefined, paddingLeft: i === 0 ? "1vw" : undefined }}
            >
              <span className="tabular w-[3vw] font-extrabold" style={{ fontSize: "clamp(1rem, 2vw, 2.2rem)" }}>
                {i + 1}
              </span>
              <Avatar player={p} size={`${rowVh * 0.78}vh`} thumb inverted={i === 0} />
              <span className="flex-1 truncate font-semibold" style={{ fontSize: "clamp(1rem, 2vw, 2.2rem)" }}>
                {p.name}
              </span>
              <span className="tabular pr-[1vw]" style={{ fontSize: "clamp(0.9rem, 1.5vw, 1.6rem)" }}>
                {p.duelsWon} {p.duelsWon === 1 ? "win" : "wins"}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    );
  }

  const cellPx = grid ? Math.floor(Math.min((vp.w * 0.9) / grid.cols, (vp.h * 0.8) / grid.rows)) : 0;
  const showChampion = elapsed > takeoverDone;
  const tiles = champ ? territorySize(grid, champ.id) : 0;

  return (
    <div className="tv">
      {grid && (
        <motion.div
          className="absolute inset-0 flex items-center justify-center"
          animate={{ opacity: showChampion ? 0 : 1, scale: showChampion ? 1.35 : 1 }}
          transition={jump(1.2)}
        >
          <FloorGrid grid={grid} players={state.players} cellPx={cellPx} now={now} fx={{ takeover: champ ? { ownerId: champ.id, at: start } : null }} />
        </motion.div>
      )}
      <AnimatePresence>
        {showChampion && champ && (
          <motion.div key={`champ-${start}`} className="absolute inset-0 overflow-hidden text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div
              className="pointer-events-none absolute top-[33vh] left-1/2"
              style={{
                width: "260vmax",
                height: "260vmax",
                marginLeft: "-130vmax",
                marginTop: "-130vmax",
                opacity: 0.2,
                background: `repeating-conic-gradient(${colorOf(champ)} 0deg 7.5deg, transparent 7.5deg 15deg)`,
              }}
              animate={{ rotate: 360 }}
              transition={{ duration: 24, repeat: Infinity, ease: stepEase(96) }}
            />
            <Confetti seed={start % 1000} />
            <div className="absolute top-[33vh] left-1/2 h-0 w-0">
              <HeadRing champ={champ} />
              <motion.div
                className="absolute"
                style={{ width: "32vh", height: "32vh", left: "-16vh", top: "-16vh" }}
                initial={{ scale: 0.2, rotate: -25 }}
                animate={{ scale: [0.2, 1.3, 0.9, 1.15, 1], rotate: 0 }}
                transition={{ duration: 0.8, ease: stepEase(6) }}
              >
                <motion.div className="h-full w-full" animate={{ scale: [1, 1.07, 1], y: ["0vh", "-1.5vh", "0vh"] }} transition={{ duration: 0.9, repeat: Infinity, ease: stepEase(4) }}>
                  <Avatar player={champ} size="32vh" idle="wiggle" />
                </motion.div>
                <motion.div
                  className="absolute left-1/2"
                  style={{ top: "-17%", width: "52%", marginLeft: "-26%", transformOrigin: "50% 100%" }}
                  initial={{ y: "-70vh", rotate: -30 }}
                  animate={{ y: 0, rotate: [-14, -4, -14] }}
                  transition={{ y: { duration: 0.7, delay: 0.6, ease: stepEase(5) }, rotate: { duration: 1.1, delay: 1.3, repeat: Infinity, ease: stepEase(4) } }}
                >
                  <Crown className="w-full" />
                </motion.div>
              </motion.div>
            </div>
            <div className="absolute inset-x-0 top-[66vh] flex flex-col items-center">
              <motion.div className="tv-label" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...jump(0.4), delay: 0.5 }}>
                The Floor Champion
              </motion.div>
              <motion.div className="tv-hero" style={{ fontSize: "clamp(2.4rem, 7vw, 7rem)" }} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.7, ...jump(0.4) }}>
                <Hop text={champ.name} />
              </motion.div>
              <motion.div className="mt-[2.5vh] flex divide-x-2 divide-ink" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...jump(0.4), delay: 1.2 }}>
                <Stat label="Duels won" value={champ.duelsWon} />
                <Stat label="Tiles" value={tiles} />
                <Stat label="Best streak" value={champ.bestStreak} />
                <Stat label="Game time" value={duration((state.endedAt ?? now) - (state.startedAt ?? now))} />
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
