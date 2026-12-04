"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/client/api";
import { useQr, useShareOrigin } from "@/client/links";
import { remainingMs } from "@/engine/clock";
import type { GameState, SoundName } from "@/engine/types";
import { useServerNow } from "@/client/useNow";
import { Avatar } from "../Avatar";
import { ConnectDisplay } from "./LobbyPanel";
import { MiniFloor } from "./GamePanels";
import { Row, Sheet, undo, useCommand, useToast } from "./ui";

const SOUNDS: [SoundName, string][] = [
  ["correct", "Correct"],
  ["pass", "Pass"],
  ["timeExpired", "Time"],
  ["randomizerSelect", "Reveal"],
  ["opponentSelected", "Challenge"],
  ["capture", "Capture"],
  ["victory", "Victory"],
  ["whoosh", "Whoosh"],
];

const LIVE_DUEL = ["DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED"];
const CAN_RETURN = ["RANDOMIZER", "CHALLENGER_SELECTED", "OPPONENT_SELECTION", "CATEGORY_SELECTION", "DUEL_INTRO", "DUEL_ACTIVE", "DUEL_PAUSED", "WINNER_DECISION", "GAME_INTRO"];
const CAN_REASSIGN = ["GRID_IDLE", "WINNER_DECISION", "CHALLENGER_SELECTED", "OPPONENT_SELECTION", "CATEGORY_SELECTION"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-[10px] border-t border-ink py-4">
      <h3 className="section-label">{title}</h3>
      {children}
    </section>
  );
}

function ClockEditor({ state, sessionId }: { state: GameState; sessionId: string }) {
  const { run } = useCommand(sessionId);
  const d = state.duel!;
  const now = useServerNow(true, 500);
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <div className="flex flex-col gap-2">
      {d.sides.map((id) => {
        const p = state.players.find((x) => x.id === id)!;
        const current = (remainingMs(d, id, now, state.pausedAt) / 1000).toFixed(1);
        return (
          <div key={id} className="flex items-center gap-2">
            <span className="w-28 truncate font-semibold">{p.name}</span>
            <input
              className="input input-sm w-24"
              inputMode="decimal"
              placeholder={current}
              value={values[id] ?? ""}
              onChange={(e) => setValues({ ...values, [id]: e.target.value })}
            />
            <button
              className="btn flex-1"
              disabled={!values[id]}
              onClick={async () => {
                const sec = parseFloat(values[id] ?? "");
                if (!Number.isFinite(sec)) return;
                if (await run({ type: "setClock", playerId: id, remainingMs: sec * 1000 })) setValues({ ...values, [id]: "" });
              }}
            >
              Set seconds
            </button>
          </div>
        );
      })}
    </div>
  );
}

function TransferHost({ sessionId }: { sessionId: string }) {
  const origin = useShareOrigin();
  const [code, setCode] = useState<string | null>(null);
  const url = code && origin ? `${origin}/host/${sessionId}?pair=${code}` : null;
  const qr = useQr(url, 260);
  return code ? (
    <div className="flex flex-col gap-2">
      <p className="helper">Scan with the other phone. This phone stays a host too.</p>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="Host link" className="h-48 w-48" />
      )}
      <span className="helper break-all">{url}</span>
    </div>
  ) : (
    <button
      className="btn"
      onClick={async () => {
        try {
          const res = await api<{ pairCode: string }>(`/api/sessions/${sessionId}/pair`, { method: "POST", sessionId });
          setCode(res.pairCode);
        } catch (err) {
          useToast.getState().show(err instanceof Error ? err.message : "Could not create a code.");
        }
      }}
    >
      Add another host phone
    </button>
  );
}

type LogEvent = { id: string; type: string; at: number; playerId: string | null; undone?: boolean; data?: Record<string, unknown> };

function EventLog({ state, sessionId }: { state: GameState; sessionId: string }) {
  const [events, setEvents] = useState<LogEvent[] | null>(null);
  useEffect(() => {
    api<{ events: LogEvent[] }>(`/api/sessions/${sessionId}/log`, { sessionId })
      .then((r) => setEvents(r.events))
      .catch(() => setEvents([]));
  }, [sessionId, state.version]);
  const name = (id: string | null) => state.players.find((p) => p.id === id)?.name ?? "";
  if (!events) return <p className="helper">Loading…</p>;
  return (
    <ol className="flex flex-col">
      {events
        .filter((e) => e.type !== "undoPoint")
        .slice(0, 40)
        .map((e) => (
          <li key={e.id} className={`flex gap-3 border-t border-soft py-1 text-[0.9rem] ${e.undone ? "text-disabled line-through" : ""}`}>
            <span className="tabular w-16 text-dim">{new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }).replace(/\s?[AP]M$/i, "")}</span>
            <span className="flex-1">
              {e.type.replace(/([A-Z])/g, " $1").toLowerCase()}
              {e.playerId ? ` · ${name(e.playerId)}` : ""}
            </span>
          </li>
        ))}
    </ol>
  );
}

export function HostMenu({ open, onClose, state, sessionId }: { open: boolean; onClose: () => void; state: GameState; sessionId: string }) {
  const { run } = useCommand(sessionId);
  const [cell, setCell] = useState<number | null>(null);
  const [showLog, setShowLog] = useState(false);
  const d = state.duel;
  const liveDuel = !!d && LIVE_DUEL.includes(state.stage) && d.endedAt === null;
  const name = (id: string) => state.players.find((p) => p.id === id)?.name ?? "";
  const close = () => {
    setCell(null);
    onClose();
  };
  const act = async (...args: Parameters<typeof run>) => {
    if (await run(...args)) close();
  };

  return (
    <Sheet open={open} onClose={close} title="Host controls">
      <div className="flex flex-col">
        <div className="flex gap-[10px] pb-4">
          {state.pausedAt !== null ? (
            <button className="btn btn-primary btn-lg flex-1" onClick={() => act({ type: "resume" })}>
              Resume game
            </button>
          ) : (
            <button className="btn btn-lg flex-1" disabled={["LOBBY", "GAME_SETUP", "GAME_OVER"].includes(state.stage)} onClick={() => act({ type: "pause" })}>
              Pause game
            </button>
          )}
          <button className="btn btn-lg flex-1" onClick={() => void undo(sessionId)}>
            Undo last action
          </button>
        </div>
        {state.lastAction && <p className="helper pb-3">Last: {state.lastAction}</p>}

        {liveDuel && d && (
          <Section title="This duel">
            <ClockEditor state={state} sessionId={sessionId} />
            <div className="flex gap-[10px]">
              {d.sides.map((id) => (
                <button
                  key={id}
                  className="btn flex-1"
                  onClick={() => act({ type: "endDuel", winnerId: id }, { confirm: { title: `${name(id)} wins this duel?`, body: "The duel ends now and territory moves.", confirm: `${name(id)} wins` } })}
                >
                  {name(id)} wins
                </button>
              ))}
            </div>
            <button className="btn" onClick={() => act({ type: "restartDuel" }, { confirm: { title: "Restart this duel?", body: "Both clocks reset to the starting time.", confirm: "Restart duel" } })}>
              Restart duel
            </button>
            <button className="btn" onClick={() => act({ type: "skipCategory" })}>
              Choose a different category
            </button>
          </Section>
        )}

        {CAN_RETURN.includes(state.stage) && (
          <Section title="Floor">
            <button className="btn" onClick={() => act({ type: "returnToGrid" }, { confirm: { title: "Return to the floor?", body: "Any duel in progress is cancelled. Nobody loses territory.", confirm: "Return to the floor" } })}>
              Return to the floor
            </button>
          </Section>
        )}

        {state.grid && CAN_REASSIGN.includes(state.stage) && (
          <Section title="Fix the floor">
            <p className="helper">{cell === null ? "Tap a tile to give it to someone else." : `Tile ${cell + 1}: give it to…`}</p>
            <MiniFloor state={state} onCellClick={(i) => setCell(i)} />
            {cell !== null &&
              state.players.map((p) => (
                <Row key={p.id} onClick={() => act({ type: "reassignCell", cellIndex: cell, playerId: p.id })} active={state.grid?.cells[cell]?.ownerId === p.id}>
                  <Avatar player={p} size="36px" thumb />
                  <span className="flex-1 font-semibold">{p.name}</span>
                  {p.eliminated && <span className="helper">out</span>}
                </Row>
              ))}
          </Section>
        )}

        {state.grid && state.stage !== "GAME_OVER" && (
          <Section title="End the game">
            <details>
              <summary>Declare a champion now</summary>
              {state.players
                .filter((p) => !p.eliminated)
                .map((p) => (
                  <Row key={p.id} onClick={() => act({ type: "declareChampion", playerId: p.id }, { confirm: { title: `Make ${p.name} the champion?`, body: "The game ends and they take the whole floor.", confirm: `Crown ${p.name}` } })}>
                    <Avatar player={p} size="36px" thumb />
                    <span className="flex-1 font-semibold">{p.name}</span>
                  </Row>
                ))}
            </details>
          </Section>
        )}

        <Section title="Sound board">
          <div className="grid grid-cols-3 gap-[6px]">
            {SOUNDS.map(([s, label]) => (
              <button key={s} className="btn" onClick={() => run({ type: "playSound", sound: s }, { quiet: true })}>
                {label}
              </button>
            ))}
          </div>
          <div className="flex gap-[10px]">
            <button className="btn flex-1" onClick={() => run({ type: "updateSettings", settings: { soundEnabled: !state.settings.soundEnabled } })}>
              {state.settings.soundEnabled ? "Mute TV" : "Unmute TV"}
            </button>
            <button className="btn flex-1" onClick={() => run({ type: "updateSettings", settings: { musicVolume: state.settings.musicVolume > 0 ? 0 : 0.35 } })}>
              {state.settings.musicVolume > 0 ? "Music off" : "Music on"}
            </button>
          </div>
        </Section>

        <Section title="TV and phones">
          <button className="btn" onClick={() => act({ type: "reconnectDisplay" })}>
            Reload the TV
          </button>
          <ConnectDisplay sessionId={sessionId} compact />
          <TransferHost sessionId={sessionId} />
        </Section>

        <Section title="Event log">
          {showLog ? (
            <EventLog state={state} sessionId={sessionId} />
          ) : (
            <button className="btn" onClick={() => setShowLog(true)}>
              Show event log
            </button>
          )}
        </Section>

        <Section title="Library">
          <Link className="btn" href="/admin" target="_blank">
            Open question library
          </Link>
        </Section>

        <Section title="Start over">
          {state.stage !== "LOBBY" && (
            <button className="btn" onClick={() => act({ type: "returnToLobby" }, { confirm: { title: "Return to the lobby?", body: "The current game ends. Players and photos are kept.", confirm: "Return to lobby" } })}>
              Return to lobby
            </button>
          )}
          <button className="btn btn-strike" onClick={() => act({ type: "resetGame" }, { confirm: { title: "Reset everything?", body: "All players and photos are removed from this game.", confirm: "Reset game" } })}>
            Reset game
          </button>
        </Section>
      </div>
    </Sheet>
  );
}
