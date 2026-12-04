"use client";

import { jump } from "./jump";
import { AnimatePresence, motion } from "motion/react";
import { colorOf, inkOn, lighten } from "@/engine/colors";
import { boundaryEdges, representativeCell } from "@/engine/grid";
import type { Grid, Player } from "@/engine/types";
import { Avatar } from "./Avatar";

export type GridFx = {
  /** Kept for callers that mark owners as active; territories are always drawn in their color. */
  fill?: Set<string>;
  /** When set, owners not in this set are dimmed. */
  focus?: Set<string> | null;
  /** Owners whose territory glows in and out in its own color. */
  pulse?: Set<string>;
  /** Owners whose tiles are drawn in a lighter shade (the randomizer's current pick). */
  lighten?: Set<string>;
  capture?: { cells: number[]; at: number; winnerId: string; loserId: string; perCellMs: number } | null;
  takeover?: { ownerId: string; at: number } | null;
  /** Opening deal: tiles appear one by one, flying out from the middle of the board. */
  deal?: { startAt: number; perDealMs: number; rank: Map<number, number> } | null;
};

const HAIRLINE = "#dcdcdc";

export function captureFlipAt(capture: NonNullable<GridFx["capture"]>, cellIndex: number) {
  const k = capture.cells.indexOf(cellIndex);
  return k < 0 ? null : capture.at + 450 + k * capture.perCellMs;
}

export function FloorGrid({
  grid,
  players,
  cellPx,
  now,
  fx = {},
  showNames = true,
  compact = false,
  onCellClick,
  deck,
}: {
  grid: Grid;
  players: Player[];
  cellPx: number;
  now: number;
  fx?: GridFx;
  showNames?: boolean;
  compact?: boolean;
  onCellClick?: (index: number) => void;
  /** Drawn over the middle of the board (the shuffling deck). */
  deck?: React.ReactNode;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));

  // Ownership as it should appear right now (captured tiles flip one by one).
  const shown: Grid = {
    ...grid,
    cells: grid.cells.map((c) => {
      if (fx.capture && c.ownerId === fx.capture.winnerId) {
        const flipAt = captureFlipAt(fx.capture, c.index);
        if (flipAt !== null && now < flipAt) return { ...c, ownerId: fx.capture.loserId };
      }
      return c;
    }),
  };
  const reps = new Map<string, number>();
  for (const p of players) {
    const rep = representativeCell(shown, p.id);
    if (rep) reps.set(p.id, rep.index);
  }

  const line = Math.max(2, Math.round(cellPx * (compact ? 0.03 : 0.022)));
  const avatarPx = cellPx * (compact ? 0.62 : 0.56);
  const nameSize = Math.max(compact ? 9 : 12, cellPx * 0.085);
  return (
    <div
      className="relative grid"
      style={{
        gridTemplateColumns: `repeat(${grid.cols}, ${cellPx}px)`,
        gridTemplateRows: `repeat(${grid.rows}, ${cellPx}px)`,
        border: `${line}px solid #000`,
        perspective: 1200,
      }}
    >
      {shown.cells.map((cell) => {
        const owner = cell.ownerId ? byId.get(cell.ownerId) : undefined;
        if (!cell.active || !owner) {
          return <div key={cell.index} style={{ background: "#f4f4f4", boxShadow: `inset 0 0 0 0.5px ${HAIRLINE}` }} />;
        }
        const rank = fx.deal?.rank.get(cell.index);
        const dealtAt = fx.deal && rank !== undefined ? fx.deal.startAt + rank * fx.deal.perDealMs : null;
        if (dealtAt !== null && now < dealtAt) {
          return <div key={cell.index} style={{ background: "#f4f4f4", boxShadow: `inset 0 0 0 0.5px ${HAIRLINE}` }} />;
        }
        const flying = dealtAt !== null && now - dealtAt < 700;
        const edges = boundaryEdges(shown, cell);
        const takeoverAt = fx.takeover ? fx.takeover.at + 500 + (cell.row + cell.col) * 140 : null;
        const takenOver = takeoverAt !== null && now >= takeoverAt;
        const waitingForTakeover = takeoverAt !== null && !takenOver;
        const color = waitingForTakeover ? "#fff" : fx.lighten?.has(owner.id) ? lighten(colorOf(owner), 0.62) : colorOf(owner);
        const ink = inkOn(color);
        const dimmed = !!fx.focus && !fx.focus.has(owner.id);
        const isRep = reps.get(owner.id) === cell.index;
        const flipKey = `${owner.id}-${takenOver ? "t" : ""}`;
        const seed = (cell.index * 7919) % 13;
        const toCenter = { x: ((grid.cols - 1) / 2 - cell.col) * cellPx, y: ((grid.rows - 1) / 2 - cell.row) * cellPx };
        const edge = (on: boolean) => (on ? `${line}px solid #000` : `0.5px solid rgba(0,0,0,0.16)`);
        const glowing = !!fx.pulse?.has(owner.id);

        return (
          <motion.div
            key={cell.index}
            initial={flying ? { opacity: 1, ...toCenter, scale: 0.35, rotate: (seed - 6) * 9 } : false}
            animate={{ opacity: dimmed ? 0.2 : 1, y: 0, x: 0, rotate: 0, scale: flying ? [0.35, 1.22, 1] : 1 }}
            transition={{
              opacity: { ...jump(0.4) },
              scale: { ...jump(flying ? 0.5 : 0.4) },
              default: { ...jump(flying ? 0.5 : 0.4) },
            }}
            className={`relative ${glowing ? "anim-glow" : ""}`}
            style={{ zIndex: flying ? 25 : glowing ? 10 : 1, transformStyle: "preserve-3d", ["--glow" as string]: colorOf(owner) }}
            onClick={onCellClick ? () => onCellClick(cell.index) : undefined}
          >
            <AnimatePresence initial={false}>
            <motion.div
              key={flipKey}
              className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden"
              initial={{ rotateX: -180, opacity: 0.4 }}
              animate={{ rotateX: 0, opacity: 1 }}
              transition={jump(0.5)}
              style={{
                background: color,
                color: ink,
                borderTop: edge(edges.top),
                borderRight: edge(edges.right),
                borderBottom: edge(edges.bottom),
                borderLeft: edge(edges.left),
                backfaceVisibility: "hidden",
              }}
            >
              {isRep ? (
                <>
                  <Avatar player={owner} size={`${avatarPx}px`} idle={compact ? undefined : "wiggle"} thumb={cellPx < 140} />
                  {showNames && (
                    <div
                      className="mt-[4%] max-w-[92%] truncate text-center leading-tight font-bold uppercase"
                      style={{ fontSize: nameSize, letterSpacing: "0.02em" }}
                    >
                      {owner.name}
                    </div>
                  )}
                </>
              ) : null}
            </motion.div>
            </AnimatePresence>
            {glowing && <div className="anim-glow-wash pointer-events-none absolute bg-white" style={{ inset: line }} />}
          </motion.div>
        );
      })}
      {deck && (
        <div className="pointer-events-none absolute" style={{ left: "50%", top: "50%", zIndex: 15, transform: "translate(-50%, -50%)" }}>
          {deck}
        </div>
      )}
    </div>
  );
}
