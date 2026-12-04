"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { useQr, useShareOrigin } from "@/client/links";
import type { GameState, Player } from "@/engine/types";
import { Avatar } from "../Avatar";
import { SelfieCapture } from "./SelfieCapture";
import { BottomBar, Sheet, useCommand } from "./ui";

export function ConnectDisplay({ sessionId, compact = false }: { sessionId: string; compact?: boolean }) {
  const origin = useShareOrigin();
  const url = origin ? `${origin}/display/${sessionId}` : "";
  const qr = useQr(compact ? null : url, 240);
  return (
    <div className="notice flex flex-col gap-2">
      <div className="section-label">TV display</div>
      <div>
        On the TV or laptop, open <span className="font-semibold break-all">{url.replace(/^https?:\/\//, "") || "…"}</span>
      </div>
      <div className="helper">
        Or go to {origin.replace(/^https?:\/\//, "")} and enter code <span className="font-bold tracking-[0.2em] text-ink">{sessionId}</span>.
      </div>
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="Display link" className="h-32 w-32 self-start" />
      )}
    </div>
  );
}

export function LobbyPanel({ state, sessionId }: { state: GameState; sessionId: string }) {
  const { run, pending } = useCommand(sessionId);
  const [adding, setAdding] = useState(false);
  const [retake, setRetake] = useState<Player | null>(null);
  const [renaming, setRenaming] = useState<Player | null>(null);
  const [newName, setNewName] = useState("");
  const players = state.players;

  function move(i: number, dir: -1 | 1) {
    const ids = players.map((p) => p.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run({ type: "reorderPlayers", playerIds: ids });
  }

  return (
    <div className="flex flex-col gap-5">
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="section-label">Players</h3>
          <span className="helper">{players.length} registered</span>
        </div>
        {players.length === 0 && <p className="helper border-t border-ink py-4">Add each person with a quick photo. Faces appear on the TV right away.</p>}
        {players.map((p, i) => (
          <div key={p.id} className="flex items-center gap-3 border-t border-ink py-[8px]">
            <span className="w-6 text-[1.1rem] font-extrabold">{i + 1}</span>
            <button onClick={() => setRetake(p)} aria-label={`New photo for ${p.name}`}>
              <Avatar player={p} size="48px" thumb />
            </button>
            <button className="min-w-0 flex-1 truncate text-left text-[1.1rem] font-semibold" onClick={() => (setRenaming(p), setNewName(p.name))}>
              {p.name}
            </button>
            <div className="flex">
              <button className="btn h-11 w-11 p-0" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                <ChevronUp size={18} />
              </button>
              <button className="btn h-11 w-11 border-l-0 p-0" onClick={() => move(i, 1)} disabled={i === players.length - 1} aria-label="Move down">
                <ChevronDown size={18} />
              </button>
            </div>
          </div>
        ))}
      </section>

      <ConnectDisplay sessionId={sessionId} />

      <BottomBar>
        <button className="btn btn-lg" onClick={() => setAdding(true)}>
          Add player
        </button>
        <button className="btn btn-primary btn-lg" disabled={players.length < 2 || !!pending} onClick={() => run({ type: "openSetup" })}>
          Set up game
        </button>
      </BottomBar>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add player">
        {adding && <SelfieCapture key="add" sessionId={sessionId} onDone={() => setAdding(false)} />}
      </Sheet>
      <Sheet open={!!retake} onClose={() => setRetake(null)} title={retake ? `Photo: ${retake.name}` : ""}>
        {retake && <SelfieCapture key={retake.id} sessionId={sessionId} player={retake} onDone={() => setRetake(null)} />}
      </Sheet>
      <Sheet open={!!renaming} onClose={() => setRenaming(null)} title="Edit player">
        {renaming && (
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run({ type: "updatePlayer", playerId: renaming.id, name: newName })) setRenaming(null);
            }}
          >
            <label>
              <span className="label">Name</span>
              <input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={24} autoFocus />
            </label>
            <button className="btn btn-primary btn-lg" type="submit">
              Save name
            </button>
            <button type="button" className="btn btn-lg" onClick={() => (setRetake(renaming), setRenaming(null))}>
              Retake photo
            </button>
            <button
              type="button"
              className="btn btn-lg btn-strike"
              onClick={async () => {
                if (await run({ type: "removePlayer", playerId: renaming.id }, { confirm: { title: `Remove ${renaming.name}?`, body: "Their photo leaves the lobby.", confirm: "Remove" } })) setRenaming(null);
              }}
            >
              Remove player
            </button>
          </form>
        )}
      </Sheet>
    </div>
  );
}
