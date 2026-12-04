import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Command } from "@/engine/commands";
import { neighborIds } from "@/engine/grid";
import type { GameState, PublicState } from "@/engine/types";

type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

let dataDir: string;
let routes: {
  create: (req: Request) => Promise<Response>;
  state: Handler;
  command: Handler;
  claim: Handler;
  undo: Handler;
};

beforeAll(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "floor-test-"));
  vi.stubEnv("FLOOR_DATA_DIR", dataDir);
  vi.stubEnv("SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  routes = {
    create: (await import("@/app/api/sessions/route")).POST,
    state: (await import("@/app/api/sessions/[id]/state/route")).GET as unknown as Handler,
    command: (await import("@/app/api/sessions/[id]/command/route")).POST as unknown as Handler,
    claim: (await import("@/app/api/sessions/[id]/claim/route")).POST as unknown as Handler,
    undo: (await import("@/app/api/sessions/[id]/undo/route")).POST as unknown as Handler,
  };
});

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await fs.rm(dataDir, { recursive: true, force: true });
});

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function post(url: string, data: unknown, token?: string | null) {
  return new Request(`http://test${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-host-token": token } : {}) },
    body: JSON.stringify(data),
  });
}

async function createGame(mode: "host" | "display") {
  const res = await routes.create(post("/api/sessions", { mode }));
  expect(res.status).toBe(201);
  return (await res.json()) as { sessionId: string; hostToken: string | null; pairCode: string | null };
}

async function send(id: string, token: string | null, command: Command, commandId?: string) {
  const res = await routes.command(post(`/api/sessions/${id}/command`, { command, commandId }, token), ctx(id));
  const json = await res.json();
  return { status: res.status, state: json.state as GameState, error: json.error as string | undefined };
}

async function read(id: string, token?: string) {
  const req = new Request(`http://test/api/sessions/${id}/state${token ? "?role=host" : ""}`, {
    headers: token ? { "x-host-token": token } : {},
  });
  const res = await routes.state(req, ctx(id));
  return (await res.json()) as { state: GameState | PublicState; role: "host" | "public" };
}

async function addPlayers(id: string, token: string, names: string[]) {
  for (const name of names) {
    const r = await send(id, token, { type: "addPlayer", player: { name, avatarUrl: null, thumbUrl: null } });
    expect(r.status).toBe(200);
  }
}

describe("host authorization", () => {
  it("rejects game mutations without the host token", async () => {
    const { sessionId } = await createGame("host");
    const anon = await send(sessionId, null, { type: "addPlayer", player: { name: "Mallory", avatarUrl: null, thumbUrl: null } });
    expect(anon.status).toBe(401);
    const wrong = await send(sessionId, "not-a-real-token", { type: "startGame" });
    expect(wrong.status).toBe(401);
  });

  it("pairs a phone to a TV-created game exactly once", async () => {
    const { sessionId, pairCode, hostToken } = await createGame("display");
    expect(hostToken).toBeNull();
    const first = await routes.claim(post(`/api/sessions/${sessionId}/claim`, { pairCode }), ctx(sessionId));
    expect(first.status).toBe(200);
    const { hostToken: token } = await first.json();
    expect(token).toBeTruthy();
    const replay = await routes.claim(post(`/api/sessions/${sessionId}/claim`, { pairCode }), ctx(sessionId));
    expect(replay.status).toBe(403);
    await addPlayers(sessionId, token, ["Lola"]);
    const s = await read(sessionId, token);
    expect(s.role).toBe("host");
  });

  it("gives the public display a read-only, answer-free view", async () => {
    const { sessionId, hostToken } = await createGame("host");
    const pub = await read(sessionId);
    expect(pub.role).toBe("public");
    expect("recentCommandIds" in pub.state).toBe(false);
    const spoofed = await read(sessionId, "guess");
    expect(spoofed.role).toBe("public");
    expect(hostToken).toBeTruthy();
  });
});

describe("commands", () => {
  it("applies a retried command only once", async () => {
    const { sessionId, hostToken } = await createGame("host");
    const cmd: Command = { type: "addPlayer", player: { name: "Jun", avatarUrl: null, thumbUrl: null } };
    await send(sessionId, hostToken, cmd, "same-tap");
    const again = await send(sessionId, hostToken, cmd, "same-tap");
    expect(again.state.players).toHaveLength(1);
  });

  it("serializes concurrent commands without losing any", async () => {
    const { sessionId, hostToken } = await createGame("host");
    const names = Array.from({ length: 12 }, (_, i) => `Cousin ${i}`);
    const results = await Promise.all(
      names.map((name, i) => send(sessionId, hostToken, { type: "addPlayer", player: { name, avatarUrl: null, thumbUrl: null } }, `c${i}`)),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const s = (await read(sessionId, hostToken!)).state as GameState;
    expect(s.players.map((p) => p.name).sort()).toEqual([...names].sort());
  });

  it("undoes the last host action", async () => {
    const { sessionId, hostToken } = await createGame("host");
    await addPlayers(sessionId, hostToken!, ["A", "B"]);
    const res = await routes.undo(post(`/api/sessions/${sessionId}/undo`, {}, hostToken), ctx(sessionId));
    expect(res.status).toBe(200);
    const { state } = (await res.json()) as { state: GameState };
    expect(state.players.map((p) => p.name)).toEqual(["A"]);
  });
});

describe("a duel with the seeded library", () => {
  it("runs from setup to a territory transfer and never leaks answers to the TV", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-18T20:00:00Z"));
    const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

    const { sessionId: id, hostToken } = await createGame("host");
    const token = hostToken!;
    await addPlayers(id, token, ["Lola", "Tito", "Ate", "Kuya"]);
    expect((await send(id, token, { type: "startGame" })).state.stage).toBe("GAME_INTRO");
    await send(id, token, { type: "skipIntro" });
    await send(id, token, { type: "activateRandomizer" });
    let s = (await send(id, token, { type: "skipRandomizer" })).state;
    expect(s.stage).toBe("CHALLENGER_SELECTED");
    s = (await send(id, token, { type: "continueToOpponent" })).state;
    const challenger = s.challengerId!;
    const opponent = neighborIds(s.grid!, s.players, challenger)[0];
    const far = s.players.find((p) => p.id !== challenger && !neighborIds(s.grid!, s.players, challenger).includes(p.id));
    if (far) expect((await send(id, token, { type: "selectOpponent", opponentId: far.id })).status).toBe(400);
    await send(id, token, { type: "selectOpponent", opponentId: opponent });
    // Random is the default: the host sees the proposed category first; the TV does not.
    s = (await send(id, token, { type: "confirmOpponent" })).state;
    expect(s.stage).toBe("CATEGORY_SELECTION");
    const first = s.proposedCategory!.id;
    expect(JSON.stringify((await read(id)).state)).not.toContain("proposedCategory");
    s = (await send(id, token, { type: "rerollCategory" })).state;
    expect(s.proposedCategory!.id).not.toBe(first);
    const picked = s.proposedCategory!.id;
    // The TV shuffles to the proposed category.
    s = (await send(id, token, { type: "spinCategory" })).state;
    expect(s.stage).toBe("DUEL_INTRO");
    expect(s.duel!.category.id).toBe(picked);
    expect(s.duel!.categorySpin!.frames.at(-1)!.categoryId).toBe(picked);
    expect(s.duel!.current!.answer).toBeTruthy();
    expect((await send(id, token, { type: "startCountdown" })).status).toBe(409);
    advance(s.duel!.categorySpin!.durationMs + 1500);

    await send(id, token, { type: "startCountdown" });
    advance(3100);
    s = (await read(id, token)).state as GameState;
    expect(s.stage).toBe("DUEL_ACTIVE");

    const pub = (await read(id)).state;
    const text = JSON.stringify(pub);
    expect(text).not.toContain(`"answer"`);
    expect(text).not.toContain(`"alternates"`);
    expect(text).not.toContain(s.duel!.current!.answer);

    const seq = s.duel!.turnSeq;
    const ok = await send(id, token, { type: "correct", turnSeq: seq });
    expect(ok.state.duel!.activeId).not.toBe(s.duel!.activeId);
    const stale = await send(id, token, { type: "correct", turnSeq: seq });
    expect(stale.status).toBe(409);

    advance(21_000);
    s = (await read(id, token)).state as GameState;
    expect(["DUEL_RESULT", "TERRITORY_TRANSFER"]).toContain(s.stage);
    const loser = s.duel!.loserId!;
    advance(10_000);
    s = (await read(id, token)).state as GameState;
    expect(s.players.find((p) => p.id === loser)!.eliminated).toBe(true);
    expect(s.grid!.cells.some((c) => c.ownerId === loser)).toBe(false);
    vi.useRealTimers();
  });
});
