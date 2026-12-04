"use client";

import { jump } from "../jump";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import { sound } from "@/client/audio";
import { useViewport } from "@/client/useViewport";
import { colorOf, inkOn } from "@/engine/colors";
import { introPlan, timings } from "@/engine/defaults";
import { cellsOf, neighborIds } from "@/engine/grid";
import type { Player, PublicState } from "@/engine/types";
import { Avatar } from "../Avatar";
import { captureFlipAt, FloorGrid, type GridFx } from "../FloorGrid";
import { VsComposition } from "./VsScene";

/** A stable shuffle of 0..len-1 for a given seed (so every re-render agrees on the order). */
function seededOrder(len: number, seed: number) {
  const out = Array.from({ length: len }, (_, i) => i);
  let x = (seed % 2147483647) + 1;
  for (let i = len - 1; i > 0; i--) {
    x = (x * 48271) % 2147483647;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function DeckCard({ player, size, rot = 0, className = "", style }: { player: Player; size: number; rot?: number; className?: string; style?: React.CSSProperties }) {
  const color = colorOf(player);
  return (
    <div
      className={`absolute flex flex-col items-center justify-center border-[3px] border-ink ${className}`}
      style={{ width: size * 0.86, height: size * 1.04, left: -size * 0.43, top: -size * 0.52, background: color, color: inkOn(color), transform: `rotate(${rot}deg)`, ...style }}
    >
      <Avatar player={player} size={`${size * 0.56}px`} thumb />
      <div className="mt-[4%] max-w-[90%] truncate text-center leading-tight font-bold uppercase" style={{ fontSize: Math.max(10, size * 0.085) }}>
        {player.name}
      </div>
    </div>
  );
}

/** A card that jumps left and right (held poses, no tweening) while the deck is being shuffled. */
function Riffle({ on, flip = false, children }: { on: boolean; flip?: boolean; children: React.ReactNode }) {
  const sign = flip ? -1 : 1;
  if (!on) return <div>{children}</div>;
  return (
    <motion.div
      animate={{ x: [`${-5 * sign}vh`, "0vh", `${5 * sign}vh`, "0vh"], y: ["0vh", "-2vh", "0vh", "2vh"], rotate: [-9 * sign, 0, 9 * sign, 0] }}
      transition={{ duration: 0.48, repeat: Infinity, ease: (t: number) => (t >= 1 ? 1 : 0) }}
    >
      {children}
    </motion.div>
  );
}

function currentFrame(state: PublicState, now: number): string | null {
  const r = state.randomizer;
  if (!r) return null;
  const t = now - r.startedAt;
  let id = r.frames[0]?.playerId ?? null;
  for (const f of r.frames) {
    if (f.at <= t) id = f.playerId;
    else break;
  }
  return id;
}

export function FloorScene({ state, now }: { state: PublicState; now: number }) {
  const vp = useViewport();
  const grid = state.grid!;
  const players = state.players;
  const name = (id: string | null) => players.find((p) => p.id === id)?.name ?? "";
  const living = players.filter((p) => !p.eliminated);
  const t = timings(state.settings.animationSpeed);

  const cellPx = Math.floor(Math.min((vp.w * 0.9) / grid.cols, (vp.h * 0.76) / grid.rows));
  const fx: GridFx = {};
  let heading: React.ReactNode = null;
  let overlay: React.ReactNode = null;
  let deck: React.ReactNode = null;

  // Opening: the players shuffle like a deck, then are dealt onto the board one by one.
  const living0 = players.filter((p) => !p.eliminated);
  const intro = introPlan(living0.length, state.settings.animationSpeed);
  const introMs = state.stage === "GAME_INTRO" ? now - state.stageStartedAt : -1;
  const dealOrder = useMemo(() => {
    const active = grid.cells.filter((c) => c.active && c.ownerId).map((c) => c.index);
    return seededOrder(active.length, state.stageStartedAt).map((i) => active[i]);
  }, [grid.cells, state.stageStartedAt]);
  const deckOrder = useMemo(() => seededOrder(players.length, state.stageStartedAt + 17), [players.length, state.stageStartedAt]);
  const shuffling = introMs >= intro.welcomeMs && introMs < intro.dealStartMs;
  const dealtCount = introMs >= intro.dealStartMs ? Math.min(dealOrder.length, Math.floor((introMs - intro.dealStartMs) / intro.perDealMs) + 1) : 0;
  const dealing = introMs >= intro.dealStartMs && dealtCount <= dealOrder.length && introMs < intro.dealStartMs + intro.dealMs;
  const shuffleStep = shuffling ? Math.floor((introMs - intro.welcomeMs) / 110) : -1;
  const introSound = shuffling ? `s${shuffleStep}` : dealing ? `d${dealtCount}` : null;
  const lastIntroSound = useRef<string | null>(null);
  useEffect(() => {
    if (introSound && introSound !== lastIntroSound.current) {
      lastIntroSound.current = introSound;
      sound.play(introSound.startsWith("s") ? "tick" : "categoryTick");
    }
  }, [introSound]);

  const frameId = state.stage === "RANDOMIZER" ? currentFrame(state, now) : null;
  const lastFrame = useRef<string | null>(null);
  useEffect(() => {
    if (frameId && frameId !== lastFrame.current) {
      lastFrame.current = frameId;
      sound.play("tick");
    }
  }, [frameId]);

  switch (state.stage) {
    case "GAME_INTRO": {
      fx.deal = { startAt: state.stageStartedAt + intro.dealStartMs, perDealMs: intro.perDealMs, rank: new Map(dealOrder.map((cellIndex, k) => [cellIndex, k])) };
      if (shuffling) heading = <span className="tv-label">Shuffling the floor</span>;
      else if (introMs >= intro.dealStartMs && introMs < intro.dealStartMs + intro.dealMs + 300) heading = <span className="tv-label">Taking your places</span>;
      const cardSize = cellPx * 0.95;
      const remaining = Math.max(0, dealOrder.length - dealtCount);
      const ownerOf = (cellIndex: number | undefined) => players.find((p) => p.id === grid.cells[cellIndex ?? -1]?.ownerId);
      if (shuffling || (dealing && remaining > 0)) {
        const behind = dealing ? Math.min(2, remaining - 1) : 2;
        const topPlayer = shuffling ? players[deckOrder[shuffleStep % players.length]] : ownerOf(dealOrder[dealtCount]);
        const second = shuffling ? players[deckOrder[(shuffleStep + 1) % players.length]] : topPlayer;
        const third = shuffling ? players[deckOrder[(shuffleStep + 2) % players.length]] : topPlayer;
        deck = (
          <motion.div
            key="deck"
            className="relative"
            initial={{ scale: 0.2, opacity: 0 }}
            animate={{ scale: dealing ? 0.55 + 0.45 * (remaining / Math.max(1, dealOrder.length)) : 1, opacity: 1 }}
            transition={jump(0.3)}
          >
            {topPlayer && behind >= 2 && third && (
              <Riffle on={shuffling} flip>
                <DeckCard player={third} size={cardSize} rot={dealing ? 7 : 0} />
              </Riffle>
            )}
            {topPlayer && behind >= 1 && second && (
              <Riffle on={shuffling}>
                <DeckCard player={second} size={cardSize} rot={dealing ? -5 : 0} />
              </Riffle>
            )}
            {topPlayer && (
              <div className={shuffling ? "anim-wiggle" : ""}>
                <DeckCard player={topPlayer} size={cardSize} />
              </div>
            )}
          </motion.div>
        );
      }
      if (introMs < intro.welcomeMs) {
        overlay = (
          <motion.div
            key="welcome"
            className="absolute inset-0 flex flex-col items-center justify-center bg-white/90 text-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: jump(0.4) }}
          >
            <motion.div className="tv-label mb-[2vh]" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...jump(0.3), delay: 0.1 }}>
              Welcome to
            </motion.div>
            <motion.div className="tv-hero" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...jump(0.35) }}>
              The Floor
            </motion.div>
            <motion.div className="tv-sub mt-[2vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...jump(0.3), delay: 0.4 }}>
              {living.length} players. One champion.
            </motion.div>
          </motion.div>
        );
      }
      break;
    }
    case "GRID_IDLE":
      heading = <span className="tv-label">The randomizer is next</span>;
      break;
    case "RANDOMIZER": {
      const r = state.randomizer!;
      fx.focus = new Set(r.eligibleIds);
      if (frameId) {
        fx.lighten = new Set([frameId]);
      }
      heading = <span className="tv-label">Randomizer</span>;
      break;
    }
    case "CHALLENGER_SELECTED": {
      const id = state.challengerId!;
      const p = players.find((x) => x.id === id)!;
      fx.focus = new Set([id]);
      fx.fill = new Set([id]);
      overlay = (
        <motion.div key={`sel-${id}`} className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div initial={{ scale: 0.3, y: 120 }} animate={{ scale: 1, y: 0 }} transition={{ ...jump(0.4) }}>
            <Avatar player={p} size="40vh" idle="wiggle" />
          </motion.div>
          <motion.div className="tv-hero mt-[3vh]" style={{ fontSize: "clamp(3rem, 8vw, 8rem)" }} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ ...jump(0.4), delay: 0.25 }}>
            {p.name}
          </motion.div>
          <motion.div className="tv-label mt-[1.5vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...jump(0.4), delay: 0.5 }}>
            You&apos;ve been selected
          </motion.div>
        </motion.div>
      );
      break;
    }
    case "OPPONENT_SELECTION": {
      const id = state.challengerId!;
      const near = neighborIds(grid, players, id);
      fx.fill = new Set([id]);
      fx.focus = new Set([id, ...near]);
      if (!state.opponentId) {
        fx.pulse = new Set(near);
        heading = (
          <span className="flex items-baseline gap-[1.2vw]">
            <span className="font-extrabold uppercase" style={{ fontSize: "clamp(1.4rem, 3vw, 3rem)" }}>
              {name(id)}
            </span>
            <span className="tv-label">Choose your opponent</span>
          </span>
        );
      } else {
        overlay = (
          <motion.div key="vs" className="tv-floor-lines absolute inset-0 bg-paper" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <VsComposition state={state} leftId={id} rightId={state.opponentId} />
          </motion.div>
        );
      }
      break;
    }
    case "TERRITORY_TRANSFER": {
      const cap = state.lastCapture!;
      fx.capture = { ...cap, perCellMs: t.transferPerCellMs };
      fx.fill = new Set([cap.winnerId]);
      fx.focus = new Set([cap.winnerId, cap.loserId]);
      const lastFlip = Math.max(...cap.cells.map((c) => captureFlipAt(fx.capture!, c) ?? 0));
      const total = cellsOf(grid, cap.winnerId).length;
      heading = (
        <span className="flex items-baseline gap-[1.2vw]">
          <span className="font-extrabold uppercase" style={{ fontSize: "clamp(1.4rem, 3vw, 3rem)" }}>
            {name(cap.winnerId)}
          </span>
          <span className="tv-label">
            {now < lastFlip + 300 ? `captures ${cap.cells.length} ${cap.cells.length === 1 ? "tile" : "tiles"}` : `now owns ${total} ${total === 1 ? "tile" : "tiles"}`}
          </span>
        </span>
      );
      break;
    }
    case "WINNER_DECISION": {
      const id = state.challengerId!;
      const p = players.find((x) => x.id === id)!;
      fx.fill = new Set([id]);
      fx.focus = new Set([id, ...neighborIds(grid, players, id)]);
      heading = (
        <span className="flex items-baseline gap-[1.2vw]">
          <span className="font-extrabold uppercase" style={{ fontSize: "clamp(1.4rem, 3vw, 3rem)" }}>
            {p.name}
          </span>
          <span className="tv-label">
            {p.streak > 1 ? `${p.streak} wins in a row · ` : ""}Keep playing or return to the floor
          </span>
        </span>
      );
      break;
    }
  }

  return (
    <div className="tv tv-floor-lines">
      <header className="absolute top-0 right-0 left-0 flex h-[11vh] items-center justify-between px-[3vw]">
        <div className="font-extrabold uppercase" style={{ fontSize: "clamp(1rem, 1.8vw, 2rem)", letterSpacing: "-0.01em" }}>
          The Floor
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={`${state.stage}-${state.challengerId}-${state.opponentId}`} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {heading}
          </motion.div>
        </AnimatePresence>
        <div className="tabular text-right" style={{ fontSize: "clamp(0.9rem, 1.4vw, 1.5rem)" }}>
          <span className="font-bold">{living.length}</span> <span className="text-dim">remaining</span>
        </div>
      </header>

      <div className="absolute inset-x-0 top-[11vh] bottom-[4vh] flex items-center justify-center">
        <motion.div
          initial={state.stage === "GAME_INTRO" ? { opacity: 0, scale: 0.94 } : false}
          animate={{ opacity: 1, scale: state.stage === "RANDOMIZER" ? 0.98 : 1 }}
          transition={jump(0.6)}
        >
          <FloorGrid grid={grid} players={players} cellPx={cellPx} now={now} fx={fx} deck={deck} />
        </motion.div>
      </div>

      <AnimatePresence>{overlay}</AnimatePresence>
    </div>
  );
}
