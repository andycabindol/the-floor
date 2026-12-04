"use client";

import { useEffect, useState } from "react";
import { formatClock, remainingMs } from "@/engine/clock";
import { GROUP_LABELS } from "@/content/types";
import { neighborIds, territorySize } from "@/engine/grid";
import type { GameState, Player } from "@/engine/types";
import { useServerNow } from "@/client/useNow";
import { Avatar } from "../Avatar";
import { FloorGrid } from "../FloorGrid";
import { useCategories } from "./useCategories";
import { BottomBar, Row, haptic, undo, useCommand } from "./ui";

type P = { state: GameState; sessionId: string };

const byId = (s: GameState, id: string | null | undefined) => s.players.find((p) => p.id === id) ?? null;

function PlayerLine({ player, state, right }: { player: Player; state: GameState; right?: React.ReactNode }) {
  const tiles = state.grid ? territorySize(state.grid, player.id) : 0;
  return (
    <div className="flex items-center gap-3">
      <Avatar player={player} size="48px" thumb />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[1.1rem] font-semibold">{player.name}</div>
        <div className="helper">
          {tiles} {tiles === 1 ? "tile" : "tiles"}
          {player.duelsWon ? ` · ${player.duelsWon} won` : ""}
        </div>
      </div>
      {right}
    </div>
  );
}

export function MiniFloor({ state, highlight, onCellClick }: { state: GameState; highlight?: Set<string> | null; onCellClick?: (i: number) => void }) {
  const [w, setW] = useState(360);
  useEffect(() => {
    const f = () => setW(Math.min(532, window.innerWidth - 28));
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const now = useServerNow(false);
  if (!state.grid) return null;
  const { rows, cols } = state.grid;
  const cellPx = Math.floor(Math.min(w / cols, 320 / rows));
  return (
    <div className="flex justify-center">
      <FloorGrid grid={state.grid} players={state.players} cellPx={cellPx} now={now} compact showNames={cellPx > 70} fx={{ focus: highlight ?? null, pulse: highlight ?? undefined }} onCellClick={onCellClick} />
    </div>
  );
}

// --- Floor stages ------------------------------------------------------------------

export function IntroPanel({ state, sessionId }: P) {
  const { run } = useCommand(sessionId);
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[1.25rem] font-bold">The intro is playing on the TV</h2>
      <MiniFloor state={state} />
      <BottomBar>
        <button className="btn btn-primary btn-lg" onClick={() => run({ type: "skipIntro" })}>
          Skip intro
        </button>
      </BottomBar>
    </div>
  );
}

export function GridIdlePanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const alive = state.players.filter((p) => !p.eliminated);
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[1.25rem] font-bold">The floor</h2>
        <p className="helper">
          {alive.length} players remaining · {state.duelCount} {state.duelCount === 1 ? "duel" : "duels"} played
        </p>
      </div>
      <MiniFloor state={state} />
      <BottomBar>
        <button className="btn btn-primary btn-lg" disabled={!!pending} onClick={() => run({ type: "activateRandomizer" })}>
          Spin the randomizer
        </button>
      </BottomBar>
    </div>
  );
}

export function RandomizerPanel({ state, sessionId }: P) {
  const { run } = useCommand(sessionId);
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[1.25rem] font-bold">Choosing a challenger…</h2>
      <p className="helper">The TV is cycling through players. The result is already decided and fair.</p>
      <MiniFloor state={state} />
      <BottomBar>
        <button className="btn btn-lg" onClick={() => run({ type: "rerollRandomizer" })}>
          Reroll
        </button>
        <button className="btn btn-primary btn-lg" onClick={() => run({ type: "skipRandomizer" })}>
          Reveal now
        </button>
      </BottomBar>
    </div>
  );
}

export function ChallengerPanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const c = byId(state, state.challengerId);
  return (
    <div className="flex flex-col gap-4">
      <span className="section-label">Challenger</span>
      {c && (
        <div className="flex flex-col items-center gap-3 py-4">
          <Avatar player={c} size="140px" />
          <div className="text-[2rem] font-extrabold uppercase">{c.name}</div>
        </div>
      )}
      <BottomBar>
        <button className="btn btn-lg" onClick={() => run({ type: "rerollRandomizer" })}>
          Reroll
        </button>
        <button className="btn btn-primary btn-lg" disabled={!!pending} onClick={() => run({ type: "continueToOpponent" })}>
          Choose opponent
        </button>
      </BottomBar>
    </div>
  );
}

export function OpponentPanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const c = byId(state, state.challengerId);
  const ids = state.grid && c ? neighborIds(state.grid, state.players, c.id) : [];
  const neighbors = ids.map((id) => byId(state, id)!).filter(Boolean);
  const highlight = new Set([...(c ? [c.id] : []), ...(state.opponentId ? [state.opponentId] : ids)]);
  const select = (id: string) => {
    if (id === state.opponentId) return;
    void run({ type: "selectOpponent", opponentId: id });
  };
  const assigned = state.settings.categoryMode === "assigned";
  return (
    <div className="flex flex-col gap-4">
      <div>
        <span className="section-label">Opponent for {c?.name}</span>
        <p className="helper">Only players sharing an edge can be challenged.</p>
      </div>
      <MiniFloor
        state={state}
        highlight={highlight}
        onCellClick={(i) => {
          const owner = state.grid?.cells[i]?.ownerId;
          if (owner && ids.includes(owner)) select(owner);
        }}
      />
      <div>
        {neighbors.map((p) => (
          <Row key={p.id} onClick={() => select(p.id)} active={p.id === state.opponentId}>
            <div className="flex-1">
              <PlayerLine
                player={p}
                state={state}
                right={assigned && p.assignedCategoryId ? <span className="text-[0.85rem]">{p.assignedCategoryId.replace(/-/g, " ")}</span> : null}
              />
            </div>
          </Row>
        ))}
      </div>
      <details>
        <summary>Reroll the challenger</summary>
        <button className="btn mt-2 w-full" onClick={() => run({ type: "rerollRandomizer" })}>
          Spin again
        </button>
      </details>
      <BottomBar>
        <button className="btn btn-lg" disabled={!state.opponentId} onClick={() => run({ type: "clearOpponent" })}>
          Back
        </button>
        <button className="btn btn-primary btn-lg" disabled={!state.opponentId || !!pending} onClick={() => run({ type: "confirmOpponent" })}>
          {state.opponentId ? `Challenge ${byId(state, state.opponentId)?.name}` : "Pick an opponent"}
        </button>
      </BottomBar>
    </div>
  );
}

export function CategoryPanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const { categories, minQuestions } = useCategories(sessionId, state.duelCount);
  const [chosen, setChosen] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const proposed = state.settings.categoryMode === "random" ? state.proposedCategory : null;
  const listVisible = !proposed || showList;
  const c = byId(state, state.challengerId);
  const o = byId(state, state.opponentId);
  const allowed = state.settings.categoryIds;
  const list = (categories ?? []).filter((x) => x.playable >= minQuestions && (!allowed.length || allowed.includes(x.id)));
  const assignedId = o?.assignedCategoryId ?? null;
  const groups = [...new Set(list.map((x) => x.group))];
  const pick = (id: string) => {
    setChosen(id);
    void run({ type: "chooseCategory", categoryId: id }).then((ok) => !ok && setChosen(null));
  };
  const diff = state.settings.difficulty;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <span className="section-label">
          {c?.name} vs {o?.name}
        </span>
        <h2 className="text-[1.25rem] font-bold">{proposed ? "Category up next" : "Choose a category"}</h2>
        {listVisible && <p className="helper">Numbers show images not yet used this game{diff !== "mixed" ? ` (${diff})` : ""}.</p>}
      </div>
      {proposed && (
        <div className="flex flex-col gap-3">
          <div className="border-[3px] border-ink px-3 py-6 text-center">
            <div className="section-label">The TV will reveal</div>
            <div data-testid="proposed-category" className="mt-1 text-[clamp(2rem,9vw,3rem)] leading-[1.05] font-extrabold break-words uppercase">
              {proposed.name}
            </div>
          </div>
          <button className="btn btn-primary btn-lg" disabled={!!pending} onClick={() => run({ type: "spinCategory" })}>
            Reveal on TV
          </button>
          <div className="flex gap-[10px]">
            <button className="btn flex-1" disabled={!!pending} onClick={() => run({ type: "rerollCategory" })}>
              Pick another at random
            </button>
            <button className="btn flex-1" disabled={!!pending} onClick={() => setShowList((v) => !v)}>
              {showList ? "Hide list" : "Choose one myself"}
            </button>
          </div>
        </div>
      )}
      {listVisible && categories === null && <p className="helper">Loading categories…</p>}
      {listVisible && assignedId && list.some((x) => x.id === assignedId) && (
        <button className="btn btn-primary btn-lg" disabled={!!pending} onClick={() => pick(assignedId)}>
          Play {o?.name}&apos;s category: {list.find((x) => x.id === assignedId)?.name}
        </button>
      )}
      {listVisible && groups.map((g) => (
        <section key={g}>
          <div className="section-label pt-3 pb-1">{GROUP_LABELS[g]}</div>
          {list
            .filter((x) => x.group === g)
            .map((x) => {
              const fresh = x.unusedThisGame ?? x.playable;
              const low = fresh < minQuestions;
              return (
                <Row key={x.id} onClick={pending ? undefined : () => pick(x.id)} active={chosen === x.id}>
                  <span className="flex-1 text-[1.05rem] font-semibold">{x.name}</span>
                  <span className={`text-[0.85rem] ${low && chosen !== x.id ? "text-strike" : ""}`}>
                    {fresh} new
                    {diff === "mixed" ? ` · ${x.byDifficulty.easy}E ${x.byDifficulty.medium}M` : ""}
                  </span>
                </Row>
              );
            })}
        </section>
      ))}
      <BottomBar>
        <button className="btn btn-lg" onClick={() => run({ type: "returnToGrid" }, { confirm: { title: "Cancel this duel?", body: "Nobody loses territory.", confirm: "Back to the floor" } })}>
          Cancel duel
        </button>
      </BottomBar>
    </div>
  );
}

// --- Duel -------------------------------------------------------------------------

function ClockPair({ state, now }: { state: GameState; now: number }) {
  const d = state.duel!;
  return (
    <div className="grid grid-cols-2 border border-ink">
      {d.sides.map((id, i) => {
        const p = byId(state, id)!;
        const active = d.activeId === id && d.endedAt === null;
        const ms = remainingMs(d, id, now, state.pausedAt);
        return (
          <div key={id} className={`flex items-center gap-2 px-3 py-2 ${i ? "border-l border-ink" : ""} ${active ? "bg-ink text-paper" : ""}`}>
            <Avatar player={p} size="34px" thumb inverted={active} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[0.85rem] font-semibold">{p.name}</div>
              <div className={`tabular text-[1.6rem] leading-none font-extrabold ${ms < 5000 && !active ? "text-strike" : ""}`}>{formatClock(ms)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DuelIntroPanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const d = state.duel!;
  const now = useServerNow(true, 100);
  const [a, b] = d.sides.map((id) => byId(state, id)!);
  const counting = d.countdownStartedAt !== null;
  const left = counting && d.startsAt ? Math.max(0, Math.ceil((d.startsAt - now) / 1000)) : null;
  const spinning = !!d.categorySpin && now < d.categorySpin.startedAt + d.categorySpin.durationMs;
  return (
    <div className="flex flex-col gap-4">
      <div className="text-center">
        <div className="section-label">{spinning ? "Choosing a category…" : d.category.name}</div>
        <div className="mt-2 text-[1.6rem] leading-tight font-extrabold uppercase">
          {a.name} <span className="font-light text-dim lowercase">vs</span> {b.name}
        </div>
        <p className="helper mt-1">{a.name} goes first.</p>
      </div>
      <div className="border-[3px] border-ink p-4 text-center">
        <div className="section-label">First answer</div>
        <div className="mt-1 text-[2.2rem] leading-none font-extrabold uppercase">{spinning ? "—" : d.current?.answer}</div>
      </div>
      {counting && <div className="tabular text-center text-[4rem] leading-none font-extrabold">{left || "Go"}</div>}
      <details>
        <summary>Problem with this duel</summary>
        <div className="mt-2 flex flex-col gap-2">
          <button className="btn" onClick={() => run({ type: "skipCategory" })}>
            Choose a different category
          </button>
          <button className="btn" onClick={() => run({ type: "returnToGrid" }, { confirm: { title: "Cancel this duel?", body: "Nobody loses territory.", confirm: "Back to the floor" } })}>
            Cancel duel
          </button>
        </div>
      </details>
      <BottomBar>
        <button className="btn btn-primary btn-lg" disabled={counting || spinning || !!pending} onClick={() => run({ type: "startCountdown" })}>
          {counting ? "Starting…" : spinning ? "Choosing category…" : "Start countdown"}
        </button>
      </BottomBar>
    </div>
  );
}

export function DuelPanel({ state, sessionId, onMore }: P & { onMore: () => void }) {
  const { run, pending } = useCommand(sessionId);
  const d = state.duel!;
  const now = useServerNow(true, 100);
  const paused = state.pausedAt !== null;
  const waiting = d.revealAt !== null && now < d.revealAt;
  const active = byId(state, d.activeId)!;
  const q = d.current;
  const disabled = paused || waiting || !!pending || d.endedAt !== null;
  const seq = d.turnSeq;

  return (
    <div className="flex flex-col gap-3 pb-[230px]">
      <ClockPair state={state} now={now} />
      <div className="flex items-baseline justify-between">
        <span className="section-label">{d.category.name}</span>
        <span className="helper">
          {active.name}&apos;s turn{waiting ? " · next image…" : ""}
        </span>
      </div>
      <div className={`border-[3px] border-ink px-3 py-4 text-center ${waiting ? "opacity-40" : ""}`}>
        <div data-testid="answer" className="text-[clamp(2.2rem,11vw,3.6rem)] leading-[1.02] font-extrabold break-words uppercase">
          {q?.answer ?? "—"}
        </div>
        {q && q.alternates.length > 0 && <div className="mt-2 text-[1rem] text-dim">Also accept: {q.alternates.join(", ")}</div>}
      </div>
      {q && (
        <div className={`${waiting ? "opacity-40" : ""}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={q.imageUrl} alt="" className="aspect-square w-full border-[3px] border-ink object-contain bg-white" />
          <p className="helper mt-1">What the TV shows. Skip if it looks wrong or blank.</p>
        </div>
      )}
      <div className="flex gap-[10px]">
        <button className="btn flex-1" onClick={() => run({ type: paused ? "resume" : "pause" })}>
          {paused ? "Resume" : "Pause"}
        </button>
        <button className="btn flex-1" disabled={paused || !!pending} onClick={() => run({ type: "skipQuestion", turnSeq: seq })}>
          Skip image
        </button>
        <button className="btn flex-1" onClick={onMore}>
          More
        </button>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink bg-paper pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[560px] flex-col gap-[10px] px-[14px] py-[10px]">
          {paused ? (
            <button className="btn btn-primary h-[96px] text-[1.8rem] font-extrabold uppercase" onClick={() => run({ type: "resume" })}>
              Resume
            </button>
          ) : (
            <button
              className="btn btn-primary h-[96px] text-[2rem] font-extrabold tracking-wide uppercase"
              disabled={disabled}
              onClick={() => {
                haptic(35);
                void run({ type: "correct", turnSeq: seq });
              }}
            >
              Correct
            </button>
          )}
          <button className="btn h-[64px] text-[1.3rem] font-bold uppercase" disabled={disabled} onClick={() => run({ type: "pass", turnSeq: seq })}>
            Pass · −{Math.round(state.settings.passPenaltyMs / 1000)}s
          </button>
        </div>
      </div>
    </div>
  );
}

export function DuelResultPanel({ state, sessionId }: P) {
  const d = state.duel;
  const { run } = useCommand(sessionId);
  const w = byId(state, d?.winnerId ?? state.lastCapture?.winnerId);
  const l = byId(state, d?.loserId ?? state.lastCapture?.loserId);
  const transfer = state.stage === "TERRITORY_TRANSFER";
  return (
    <div className="flex flex-col gap-4">
      {w && (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <Avatar player={w} size="120px" />
          <div className="text-[2rem] leading-none font-extrabold uppercase">{w.name} wins</div>
          {l && (
            <p className="helper">
              {transfer ? `Taking over ${l.name}'s territory` : d?.endReason === "timeout" ? `${l.name} ran out of time` : `Decided by the host`}
            </p>
          )}
        </div>
      )}
      {d && (
        <div className="grid grid-cols-2 border border-ink text-center">
          {d.sides.map((id, i) => (
            <div key={id} className={`p-2 ${i ? "border-l border-ink" : ""}`}>
              <div className="font-semibold">{byId(state, id)?.name}</div>
              <div className="helper">
                {d.counts[id].correct} correct · {d.counts[id].pass} passed
              </div>
            </div>
          ))}
        </div>
      )}
      {transfer && <MiniFloor state={state} />}
      <details>
        <summary>That was a mistake</summary>
        <p className="helper mt-2">Undo puts the duel back exactly where it was, paused.</p>
        <button className="btn mt-2 w-full" onClick={() => undo(sessionId)}>
          Undo the result
        </button>
        <button className="btn mt-2 w-full" onClick={() => run({ type: "restartDuel" })} disabled={transfer}>
          Replay this duel
        </button>
      </details>
    </div>
  );
}

export function WinnerDecisionPanel({ state, sessionId }: P) {
  const { run, pending } = useCommand(sessionId);
  const w = byId(state, state.challengerId);
  const canContinue = !!(w && state.grid && neighborIds(state.grid, state.players, w.id).length);
  return (
    <div className="flex flex-col gap-4">
      {w && (
        <div className="flex flex-col items-center gap-2 py-3 text-center">
          <Avatar player={w} size="110px" />
          <div className="text-[1.8rem] leading-none font-extrabold uppercase">{w.name}</div>
          <p className="helper">
            {w.streak > 1 ? `${w.streak} wins in a row. ` : ""}Keep playing, or go back to the floor?
          </p>
        </div>
      )}
      <MiniFloor state={state} highlight={w ? new Set([w.id]) : null} />
      <BottomBar>
        <button className="btn btn-lg" disabled={!!pending} onClick={() => run({ type: "returnToFloor" })}>
          Return to the floor
        </button>
        <button className="btn btn-primary btn-lg" disabled={!canContinue || !!pending} onClick={() => run({ type: "keepPlaying" })}>
          Keep playing
        </button>
      </BottomBar>
    </div>
  );
}

export function GameOverPanel({ state, sessionId, onNewGame }: P & { onNewGame: () => void }) {
  const { run } = useCommand(sessionId);
  const champ = byId(state, state.championId);
  const view = state.gameOverView;
  return (
    <div className="flex flex-col gap-4">
      {champ && (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <span className="section-label">Champion</span>
          <Avatar player={champ} size="140px" />
          <div className="text-[2.2rem] leading-none font-extrabold uppercase">{champ.name}</div>
          <p className="helper">
            {champ.duelsWon} {champ.duelsWon === 1 ? "duel" : "duels"} won · best streak {champ.bestStreak}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-[10px]">
        <button className="btn btn-lg" onClick={() => run({ type: "setGameOverView", view: view === "victory" ? "standings" : "victory" })}>
          {view === "victory" ? "Show final standings" : "Show the champion"}
        </button>
        <button className="btn btn-lg" onClick={() => run({ type: "replayVictory" })}>
          Replay victory animation
        </button>
        <button className="btn btn-lg" onClick={() => run({ type: "returnToLobby" })}>
          Return to lobby
        </button>
        <button className="btn btn-lg" onClick={onNewGame}>
          Start a new game with new players
        </button>
      </div>
      <BottomBar>
        <button className="btn btn-primary btn-lg" onClick={() => run({ type: "playAgain" })}>
          Play again with same players
        </button>
      </BottomBar>
    </div>
  );
}
