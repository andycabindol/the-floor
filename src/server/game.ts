import "server-only";
import { type Command, CommandError, NON_UNDOABLE, PUBLIC_COMMANDS } from "@/engine/commands";
import { newGameState } from "@/engine/defaults";
import { cryptoRng } from "@/engine/random";
import {
  applyCommand,
  contentNeeded,
  needsCategoryList,
  rebaseSnapshot,
  settle,
  type EngineEvent,
} from "@/engine/reducer";
import type { GameState } from "@/engine/types";
import { loadCategoryContent, playableCategoryRefs } from "./content";
import { hashToken, newSessionCode, newToken } from "./crypto";
import { getStore } from "./store";
import type { EventRecord } from "./store/types";

const rng = cryptoRng();
const MAX_RETRIES = 6;

/** Serializes commands per session within this process (the store also enforces versions). */
const g = globalThis as unknown as { __floorLocks?: Map<string, Promise<unknown>> };
const locks = g.__floorLocks ?? (g.__floorLocks = new Map());

function withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(id) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    id,
    next.catch(() => undefined),
  );
  return next;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function createSession(mode: "host" | "display") {
  const store = getStore();
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = newSessionCode();
    if (await store.loadSession(id)) continue;
    const hostToken = mode === "host" ? newToken() : null;
    const pairCode = mode === "display" ? newToken(9) : null;
    const state = newGameState(id, Date.now(), mode === "host");
    await store.createSession(state, hostToken ? hashToken(hostToken) : null, pairCode ? hashToken(pairCode) : null);
    return { sessionId: id, hostToken, pairCode };
  }
  throw new HttpError(500, "Could not allocate a session code.");
}

export async function requireSession(id: string): Promise<GameState> {
  const state = await getStore().loadSession(id);
  if (!state) throw new HttpError(404, "Game not found.");
  return state;
}

export async function isHost(id: string, token: string | null): Promise<boolean> {
  if (!token) return false;
  return getStore().hasHostToken(id, hashToken(token));
}

export async function requireHost(id: string, token: string | null) {
  if (!(await isHost(id, token))) throw new HttpError(401, "This device is not the host.");
}

/** Exchanges a one-time pairing code (shown as a QR on the TV) for a host token. */
export async function claimHost(id: string, pairCode: string) {
  const store = getStore();
  await requireSession(id);
  if (!(await store.consumePairCode(id, hashToken(pairCode)))) {
    throw new HttpError(403, "That pairing code has expired. Ask the current host for a new one.");
  }
  const token = newToken();
  await store.addHostToken(id, hashToken(token), "paired");
  await mutate(id, (s) => ({ state: { ...s, hostClaimed: true, lastAction: "Host connected" }, events: [] }), "system");
  return token;
}

export async function newPairCode(id: string) {
  const code = newToken(9);
  await getStore().setPairCode(id, hashToken(code));
  return code;
}

type Mutation = (state: GameState, now: number) => { state: GameState; events: EngineEvent[]; undoBefore?: GameState | null };

async function mutate(id: string, fn: Mutation, actor: EventRecord["actor"], commandId?: string): Promise<GameState> {
  const store = getStore();
  return withLock(id, async () => {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const current = await requireSession(id);
      if (commandId && current.recentCommandIds.includes(commandId)) return current;
      const now = Date.now();
      const result = fn(current, now);
      const next = result.state;
      if (commandId) next.recentCommandIds = [...current.recentCommandIds, commandId].slice(-60);
      if (next === current) return current;
      const events: EventRecord[] = result.events.map((e) => ({
        sessionId: id,
        version: current.version + 1,
        type: e.type,
        actor: e.type === "command" ? actor : "system",
        at: e.at,
        duelId: e.duelId ?? null,
        playerId: e.playerId ?? null,
        data: e.data ?? null,
        before: null,
        commandAt: null,
        undoable: false,
      }));
      if (result.undoBefore) {
        events.unshift({
          sessionId: id,
          version: current.version + 1,
          type: "undoPoint",
          actor,
          at: now,
          duelId: result.undoBefore.duel?.id ?? null,
          playerId: null,
          data: { action: next.lastAction },
          before: result.undoBefore,
          commandAt: now,
          undoable: true,
        });
      }
      if (await store.commitSession(id, current.version, next, events)) {
        return { ...next, version: current.version + 1 };
      }
    }
    throw new HttpError(409, "The game was busy. Try again.");
  });
}

export async function runCommand(
  id: string,
  cmd: Command,
  opts: { hostToken: string | null; commandId?: string },
): Promise<GameState> {
  if (!cmd || typeof cmd !== "object" || typeof cmd.type !== "string") throw new HttpError(400, "Bad command.");
  const publicCmd = PUBLIC_COMMANDS.has(cmd.type);
  if (!publicCmd) await requireHost(id, opts.hostToken);

  const snapshot = await requireSession(id);
  const categories = needsCategoryList(snapshot, cmd) ? await playableCategoryRefs(snapshot.settings.categoryIds) : undefined;
  const contentId = contentNeeded(snapshot, cmd);
  const content = contentId ? await loadCategoryContent(contentId) : null;

  try {
    return await mutate(
      id,
      (state, now) => {
        const settled = settle(state, now, rng);
        const result = applyCommand(settled.state, cmd, { now, rng, content, categories });
        const changed = JSON.stringify(result.state) !== JSON.stringify(state) || result.events.length > 0;
        if (!changed && !opts.commandId) return { state, events: [] };
        const undoable = !publicCmd && !NON_UNDOABLE.has(cmd.type);
        return {
          state: result.state,
          events: [
            ...settled.events,
            { type: "command", at: now, data: { command: cmd.type, payload: cmd as unknown as Record<string, unknown> } },
            ...result.events,
          ],
          undoBefore: undoable ? settled.state : null,
        };
      },
      publicCmd ? "display" : "host",
      opts.commandId,
    );
  } catch (err) {
    if (err instanceof CommandError) throw new HttpError(err.code === "stale" ? 409 : 400, err.message);
    throw err;
  }
}

/** Applies due time-based transitions (timeouts, end of animations). Safe to call from anyone. */
export async function tickSession(id: string): Promise<GameState> {
  const state = await requireSession(id);
  const probe = settle(state, Date.now(), rng);
  if (!probe.events.length && probe.state.stage === state.stage && probe.state.autoAdvanceAt === state.autoAdvanceAt) {
    return state;
  }
  return mutate(id, (s, now) => {
    const r = settle(s, now, rng);
    if (!r.events.length && r.state.stage === s.stage && r.state.autoAdvanceAt === s.autoAdvanceAt) return { state: s, events: [] };
    return { state: { ...r.state, updatedAt: now }, events: r.events };
  }, "system");
}

export async function undoLast(id: string, hostToken: string | null): Promise<GameState> {
  await requireHost(id, hostToken);
  const store = getStore();
  const event = await store.lastUndoable(id);
  if (!event?.before || event.commandAt === null) throw new HttpError(409, "Nothing to undo.");
  const result = await mutate(
    id,
    (current, now) => ({
      state: rebaseSnapshot(event.before!, event.commandAt!, now, current),
      events: [{ type: "undo", at: now, data: { undid: event.data?.action ?? event.type } }],
    }),
    "host",
  );
  await store.markUndone(id, event.id);
  return result;
}

export async function recentEvents(id: string, hostToken: string | null, limit = 50) {
  await requireHost(id, hostToken);
  return getStore().listEvents(id, limit);
}
