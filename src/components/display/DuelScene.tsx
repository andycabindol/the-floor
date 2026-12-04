"use client";

import { jump, stepEase } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { sound } from "@/client/audio";
import { formatClock, remainingMs } from "@/engine/clock";
import type { Duel, PublicDuel, PublicState } from "@/engine/types";
import { Avatar } from "../Avatar";

const asDuel = (d: PublicDuel) => d as unknown as Duel;

function Panel({
  state,
  id,
  side,
  ms,
  active,
  result,
  penalty,
}: {
  state: PublicState;
  id: string;
  side: "left" | "right";
  ms: number;
  active: boolean;
  result: "winner" | "loser" | null;
  /** A recent pass: the "-N" shown falling off this player's clock. */
  penalty: { at: number; seconds: number } | null;
}) {
  const p = state.players.find((x) => x.id === id)!;
  const low = active && ms <= 5000 && ms > 0 && !result;
  const lost = result === "loser";
  const won = result === "winner";
  const inverted = (active && !result) || won;
  const bg = lost ? "var(--strike)" : inverted ? "#000" : "#fff";
  const fg = lost || inverted ? "#fff" : "#000";
  const dimmed = !active && !result;

  return (
    <motion.div
      className="relative flex h-full flex-col items-center justify-center border-[3px] border-ink px-[1.5vw]"
      animate={{ opacity: dimmed ? 0.32 : 1, scale: active || won ? 1 : 0.94, backgroundColor: bg, color: fg }}
      transition={jump(0.25)}
      style={{ borderColor: lost ? "var(--strike)" : "#000" }}
    >
      <AnimatePresence>
        {won && (
          <motion.div
            className="absolute top-[3vh] font-extrabold uppercase"
            style={{ fontSize: "clamp(1.6rem, 3.4vw, 3.6rem)", letterSpacing: "0.04em" }}
            initial={{ y: 30, opacity: 0, scale: 0.6 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ ...jump(0.4), delay: 0.3 }}
          >
            Winner
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div
        key={active ? "on" : "off"}
        initial={active ? { scale: 0.75 } : false}
        animate={{ scale: won ? 1.3 : active ? 1.12 : 0.9 }}
        transition={{ ...jump(0.4) }}
      >
        <Avatar player={p} size="22vh" idle="wiggle" inverted={fg === "#fff"} />
      </motion.div>
      <div className="mt-[3vh] max-w-full truncate text-center font-bold uppercase" style={{ fontSize: "clamp(1.4rem, 2.8vw, 3rem)", lineHeight: 1.05 }}>
        {p.name}
      </div>
      <div className="relative mt-[1.5vh]">
        <motion.div
          className="tabular font-extrabold"
          style={{ fontSize: "clamp(3rem, 7.4vw, 8rem)", lineHeight: 1 }}
          animate={low ? { scale: [1, 1.08, 1] } : { scale: 1 }}
          transition={low ? { ...jump(0.5), repeat: Infinity } : jump(0.2)}
        >
          {formatClock(ms)}
        </motion.div>
        <AnimatePresence>
          {penalty && (
            <motion.div
              key={penalty.at}
              data-testid="penalty"
              className="tabular pointer-events-none absolute inset-x-0 top-0 text-center font-extrabold"
              style={{ fontSize: "clamp(2.4rem, 5.6vw, 6rem)", lineHeight: 1, color: "var(--strike)" }}
              initial={{ y: "-7vh", opacity: 1 }}
              animate={{ y: "14vh", opacity: [1, 1, 1, 0.6, 0] }}
              exit={{ opacity: 0 }}
              transition={jump(1.2)}
            >
              −{penalty.seconds}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="sr-only">{side}</div>
    </motion.div>
  );
}

function Chevrons({ dir }: { dir: "left" | "right" }) {
  return (
    <div className="flex h-[6vh] items-center justify-center overflow-hidden" style={{ transform: dir === "left" ? "scaleX(-1)" : undefined }}>
      <motion.div className="flex gap-[1.2vw]" animate={{ x: ["-2vw", "2vw"] }} transition={{ duration: 0.5, repeat: Infinity, ease: stepEase(4) }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <svg key={i} viewBox="0 0 20 32" style={{ height: "4.5vh", opacity: 0.25 + i * 0.18 }}>
            <path d="M3 2 L17 16 L3 30" fill="none" stroke="#000" strokeWidth="5" />
          </svg>
        ))}
      </motion.div>
    </div>
  );
}

/** Loads the image off-screen first so it appears complete, never half-painted. */
function DuelImage({ url }: { url: string }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setShown(url);
    img.onerror = () => alive && setShown(url);
    img.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return (
    <AnimatePresence mode="popLayout">
      {shown === url && (
        <motion.img
          key={url}
          src={url}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={jump(0.18)}
          draggable={false}
        />
      )}
    </AnimatePresence>
  );
}

export function DuelScene({ state, now }: { state: PublicState; now: number }) {
  const duel = state.duel!;
  const d = asDuel(duel);
  const [leftId, rightId] = duel.sides;
  const ended = duel.endedAt !== null;
  const paused = state.pausedAt !== null;
  const t = paused ? state.pausedAt! : now;
  const msL = remainingMs(d, leftId, now, state.pausedAt);
  const msR = remainingMs(d, rightId, now, state.pausedAt);
  const activeMs = duel.activeId === leftId ? msL : msR;
  const waiting = duel.revealAt !== null && t < duel.revealAt;
  const showImage = !!duel.current && !waiting && !paused && !ended;
  const last = duel.lastResult;
  const flash = last && !ended ? t - last.at : Infinity;
  const result = (id: string) => (ended ? (duel.winnerId === id ? "winner" : "loser") : null);

  // Countdown ticks under five seconds (display-only cue).
  const lastSecond = useRef<number | null>(null);
  useEffect(() => {
    if (ended || paused || waiting) return;
    const s = Math.ceil(activeMs / 1000);
    if (s <= 5 && s >= 1 && s !== lastSecond.current) {
      lastSecond.current = s;
      sound.play("lowTime");
    }
    if (s > 5) lastSecond.current = null;
  }, [activeMs, ended, paused, waiting]);

  const penaltyFor = (id: string) =>
    last?.type === "pass" && last.playerId === id && last.penaltyMs && !ended && !paused && flash < 1300
      ? { at: last.at, seconds: Math.round(last.penaltyMs / 1000) }
      : null;

  return (
    <div className="tv">
      <header className="flex h-[12vh] items-end justify-center pb-[1.5vh]">
        <div className="text-center">
          <div className="tv-label">Duel {duel.number}</div>
          <div className="font-extrabold uppercase" style={{ fontSize: "clamp(1.6rem, 3.4vw, 3.6rem)", lineHeight: 1.05 }}>
            {duel.category.name}
          </div>
        </div>
      </header>

      <div className="grid h-[80vh] grid-cols-[23vw_1fr_23vw] gap-[1.5vw] px-[2vw] pt-[2vh]">
        <motion.div key={`L-${duel.activeId === leftId}`} initial={duel.activeId === leftId && !ended ? { scale: 1.06 } : false} animate={{ scale: 1 }} transition={{ ...jump(0.4) }}>
          <Panel state={state} id={leftId} side="left" ms={msL} active={duel.activeId === leftId} result={result(leftId)} penalty={penaltyFor(leftId)} />
        </motion.div>

        <div className="flex min-h-0 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden border-[3px] border-ink bg-white">
            {duel.current && showImage && <DuelImage url={duel.current.imageUrl} />}

            <AnimatePresence>
              {last?.type === "correct" && flash < 700 && !ended && (
                <motion.div
                  key={`ok-${last.at}`}
                  data-testid="correct-flash"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1.06, 1, 1.12] }}
                  transition={{ duration: 0.7, times: [0, 0.14, 0.72, 1], ease: stepEase(3) }}
                >
                  <span
                    className="font-extrabold uppercase"
                    style={{ fontSize: "clamp(2.4rem, 6.4vw, 7rem)", lineHeight: 1, WebkitTextStroke: "1.2vh #fff", paintOrder: "stroke fill", color: "#000" }}
                  >
                    Correct
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {paused && !ended && (
                <motion.div key="paused" className="absolute inset-0 flex flex-col items-center justify-center bg-white" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <div className="font-extrabold uppercase" style={{ fontSize: "clamp(3rem, 8vw, 9rem)" }}>
                    Paused
                  </div>
                  <div className="tv-label mt-[1vh]">Clocks are stopped</div>
                </motion.div>
              )}
              {ended && (
                <motion.div key="end" className="absolute inset-0 flex flex-col items-center justify-center bg-white text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <motion.div
                    className="font-extrabold uppercase"
                    style={{ fontSize: "clamp(3rem, 8vw, 9rem)", lineHeight: 1, color: duel.endReason === "timeout" ? "var(--strike)" : "#000" }}
                    initial={{ scale: 0 }}
                    animate={{ scale: [0, 1.3, 0.9, 1.05, 1] }}
                    transition={jump(0.7)}
                  >
                    {duel.endReason === "timeout" ? "Time" : "Decided"}
                  </motion.div>
                  <motion.div className="tv-sub mt-[2vh] font-bold uppercase" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...jump(0.4), delay: 0.5 }}>
                    {state.players.find((p) => p.id === duel.winnerId)?.name} wins
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <div className="flex h-[6vh] items-center justify-between">
            {!ended ? <Chevrons dir={duel.activeId === leftId ? "left" : "right"} /> : <span />}
            <span />
          </div>
        </div>

        <motion.div key={`R-${duel.activeId === rightId}`} initial={duel.activeId === rightId && !ended ? { scale: 1.06 } : false} animate={{ scale: 1 }} transition={{ ...jump(0.4) }}>
          <Panel state={state} id={rightId} side="right" ms={msR} active={duel.activeId === rightId} result={result(rightId)} penalty={penaltyFor(rightId)} />
        </motion.div>
      </div>
    </div>
  );
}
