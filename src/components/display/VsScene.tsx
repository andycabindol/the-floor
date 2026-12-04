"use client";

import { jump } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { sound } from "@/client/audio";
import { territorySize } from "@/engine/grid";
import type { PublicState } from "@/engine/types";
import { Avatar } from "../Avatar";

function Side({ state, id, from }: { state: PublicState; id: string; from: "left" | "right" }) {
  const p = state.players.find((x) => x.id === id);
  if (!p) return null;
  const tiles = territorySize(state.grid, id);
  return (
    <motion.div
      className="flex w-[34vw] flex-col items-center text-center"
      initial={{ x: from === "left" ? "-60vw" : "60vw", rotate: from === "left" ? -8 : 8 }}
      animate={{ x: 0, rotate: 0 }}
      transition={{ ...jump(0.4) }}
    >
      <Avatar player={p} size="38vh" idle="wiggle" />
      <div className="mt-[3vh] max-w-full truncate font-bold uppercase" style={{ fontSize: "clamp(2rem, 5vw, 5rem)", lineHeight: 1.05 }}>
        {p.name}
      </div>
      <div className="tv-label mt-[1vh]">
        {tiles} {tiles === 1 ? "tile" : "tiles"}
      </div>
    </motion.div>
  );
}

export function VsComposition({
  state,
  leftId,
  rightId,
  category,
  showBox = false,
}: {
  state: PublicState;
  leftId: string;
  rightId: string;
  category?: string | null;
  showBox?: boolean;
}) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center">
      <div className="flex items-center justify-center gap-[3vw]">
        <Side state={state} id={leftId} from="left" />
        <motion.div
          className="font-light text-dim"
          style={{ fontSize: "clamp(3rem, 9vw, 9rem)" }}
          initial={{ scale: 3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.35, ...jump(0.4) }}
        >
          vs
        </motion.div>
        <Side state={state} id={rightId} from="right" />
      </div>
      {showBox && (
        <div
          data-testid="category-box"
          className="relative mt-[5vh] flex w-[min(72vw,42rem)] items-center justify-center overflow-hidden border-[3px] border-ink bg-white px-[2vw] text-center font-extrabold uppercase text-ink"
          style={{
            height: "clamp(4.2rem, 9vh, 6.5rem)",
            fontSize: "clamp(1.4rem, 3.2vw, 3.2rem)",
          }}
        >
          <span className="block max-w-full truncate whitespace-nowrap">{category ?? "\u00a0"}</span>
        </div>
      )}
    </div>
  );
}

export function VsScene({ state, now }: { state: PublicState; now: number }) {
  const duel = state.duel;
  const leftId = duel?.sides[0] ?? state.challengerId!;
  const rightId = duel?.sides[1] ?? state.opponentId!;
  const countdownAt = duel?.countdownStartedAt ?? null;
  const startsAt = duel?.startsAt ?? null;
  const counting = countdownAt !== null && startsAt !== null && now < startsAt + 600;
  const n = startsAt !== null ? Math.ceil((startsAt - now) / 1000) : null;

  // Random category: fixed box; names cycle inside until the pick lands.
  const spin = duel?.categorySpin ?? null;
  const spinElapsed = spin ? now - spin.startedAt : 0;
  const spinning = !!spin && spinElapsed < spin.durationMs;
  let category = duel?.category.name ?? null;
  if (spin && spinning) {
    category = spin.frames[0]?.name ?? category;
    if (spinElapsed >= 0) for (const f of spin.frames) if (f.at <= spinElapsed) category = f.name;
  }
  const showBox = !!(spin || duel?.category);

  // A tick for every jump of the shuffle.
  const frameKey = spin && spinning && category ? `${spin.startedAt}:${category}:${spinElapsed < 0 ? 0 : spin.frames.filter((f) => f.at <= spinElapsed).length}` : null;
  const lastTick = useRef<string | null>(null);
  useEffect(() => {
    if (frameKey && frameKey !== lastTick.current) {
      lastTick.current = frameKey;
      sound.play("categoryTick");
    }
  }, [frameKey]);

  return (
    <div className="tv tv-floor-lines">
      <motion.div className="absolute inset-0" animate={{ opacity: counting ? 0.25 : 1, scale: counting ? 0.94 : 1 }} transition={jump(0.5)}>
        <VsComposition state={state} leftId={leftId} rightId={rightId} category={category} showBox={showBox} />
      </motion.div>
      {(state.stage === "CATEGORY_SELECTION" || spinning) && (
        <div className="tv-label absolute inset-x-0 bottom-[6vh] text-center">{spinning ? "Picking a category" : "Choosing a category"}</div>
      )}
      {state.stage === "DUEL_INTRO" && !counting && !spinning && (
        <div className="tv-label absolute inset-x-0 bottom-[5vh] text-center">Get ready</div>
      )}
      <AnimatePresence>
        {counting && n !== null && (
          <motion.div
            key={n > 0 ? n : "go"}
            className="absolute inset-0 flex items-center justify-center"
            initial={{ scale: 2.2, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.6, opacity: 0, transition: jump(0.2) }}
            transition={{ ...jump(0.4) }}
          >
            <span className="tabular font-extrabold" style={{ fontSize: n > 0 ? "42vh" : "22vh", lineHeight: 1 }}>
              {n > 0 ? n : "GO"}
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
