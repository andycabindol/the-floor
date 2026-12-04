import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { GameState } from "@/engine/types";
import { config } from "../config";
import { publish } from "../realtime";
import type { EventRecord, GameStore, StoredEvent } from "./types";

type Meta = { hostTokens: { hash: string; label: string; createdAt: number }[]; pairCodeHash: string | null };

const MAX_UNDO = 40;

/** File-backed store for running on a single laptop with no external services. */
export class LocalStore implements GameStore {
  kind = "local" as const;
  private cache = new Map<string, GameState>();
  private locks = new Map<string, Promise<unknown>>();

  private serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(id) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    this.locks.set(id, run.catch(() => {}));
    return run;
  }

  private dir(id: string) {
    if (!/^[A-Z0-9]{4,12}$/.test(id)) throw new Error("Bad session id");
    return path.join(config.dataDir, "sessions", id);
  }

  private async writeJson(file: string, data: unknown) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data));
    await fs.rename(tmp, file);
  }

  private async readJson<T>(file: string): Promise<T | null> {
    try {
      return JSON.parse(await fs.readFile(file, "utf8")) as T;
    } catch {
      return null;
    }
  }

  private async meta(id: string): Promise<Meta> {
    return (await this.readJson<Meta>(path.join(this.dir(id), "meta.json"))) ?? { hostTokens: [], pairCodeHash: null };
  }

  async createSession(state: GameState, hostTokenHash: string | null, pairCodeHash: string | null) {
    const dir = this.dir(state.id);
    const meta: Meta = {
      hostTokens: hostTokenHash ? [{ hash: hostTokenHash, label: "creator", createdAt: Date.now() }] : [],
      pairCodeHash,
    };
    await this.writeJson(path.join(dir, "meta.json"), meta);
    await this.writeJson(path.join(dir, "state.json"), state);
    this.cache.set(state.id, state);
  }

  async loadSession(id: string) {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const state = await this.readJson<GameState>(path.join(this.dir(id), "state.json"));
    if (state) this.cache.set(id, state);
    return state;
  }

  commitSession(id: string, expectedVersion: number, next: GameState, events: EventRecord[]) {
    return this.serial(id, () => this.commit(id, expectedVersion, next, events));
  }

  private async commit(id: string, expectedVersion: number, next: GameState, events: EventRecord[]) {
    const current = await this.loadSession(id);
    if (!current || current.version !== expectedVersion) return false;
    const stored = { ...next, version: expectedVersion + 1 };
    this.cache.set(id, stored);
    const dir = this.dir(id);
    await this.writeJson(path.join(dir, "state.json"), stored);
    if (events.length) {
      const lines = events.map((e, i) =>
        JSON.stringify({ ...e, before: undefined, id: `${stored.version}-${i}`, version: stored.version }),
      );
      await fs.appendFile(path.join(dir, "events.jsonl"), lines.join("\n") + "\n");
      const undoable = events.filter((e) => e.undoable && e.before);
      if (undoable.length) {
        const file = path.join(dir, "undo.json");
        const stack = (await this.readJson<StoredEvent[]>(file)) ?? [];
        for (const e of undoable) stack.push({ ...e, id: `${stored.version}-${events.indexOf(e)}`, version: stored.version, undone: false });
        await this.writeJson(file, stack.slice(-MAX_UNDO));
      }
    }
    publish(id, stored.version);
    return true;
  }

  addHostToken(id: string, tokenHash: string, label: string) {
    return this.serial(id, async () => {
      const meta = await this.meta(id);
      meta.hostTokens.push({ hash: tokenHash, label, createdAt: Date.now() });
      await this.writeJson(path.join(this.dir(id), "meta.json"), meta);
    });
  }

  async hasHostToken(id: string, tokenHash: string) {
    const meta = await this.meta(id);
    return meta.hostTokens.some((t) => t.hash === tokenHash);
  }

  setPairCode(id: string, codeHash: string | null) {
    return this.serial(id, async () => {
      const meta = await this.meta(id);
      meta.pairCodeHash = codeHash;
      await this.writeJson(path.join(this.dir(id), "meta.json"), meta);
    });
  }

  consumePairCode(id: string, codeHash: string) {
    return this.serial(id, async () => {
      const meta = await this.meta(id);
      if (!meta.pairCodeHash || meta.pairCodeHash !== codeHash) return false;
      meta.pairCodeHash = null;
      await this.writeJson(path.join(this.dir(id), "meta.json"), meta);
      return true;
    });
  }

  async lastUndoable(id: string) {
    const stack = (await this.readJson<StoredEvent[]>(path.join(this.dir(id), "undo.json"))) ?? [];
    for (let i = stack.length - 1; i >= 0; i--) if (!stack[i].undone) return stack[i];
    return null;
  }

  markUndone(id: string, eventId: string) {
    return this.serial(id, async () => {
      const file = path.join(this.dir(id), "undo.json");
      const stack = (await this.readJson<StoredEvent[]>(file)) ?? [];
      for (const e of stack) if (e.id === eventId) e.undone = true;
      await this.writeJson(file, stack);
    });
  }

  async listEvents(id: string, limit: number) {
    try {
      const raw = await fs.readFile(path.join(this.dir(id), "events.jsonl"), "utf8");
      return raw
        .trim()
        .split("\n")
        .slice(-limit)
        .map((l) => JSON.parse(l) as StoredEvent)
        .reverse();
    } catch {
      return [];
    }
  }

  async putFile(bucket: "avatars" | "questions", filePath: string, data: Buffer) {
    const safe = filePath.replace(/[^a-zA-Z0-9/_.-]/g, "_").replace(/\.\.+/g, ".");
    const full = path.join(config.dataDir, "uploads", bucket, safe);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
    return `/api/files/${bucket}/${safe}`;
  }
}
