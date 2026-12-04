import type { GameState } from "@/engine/types";

export type EventRecord = {
  sessionId: string;
  version: number;
  type: string;
  actor: "host" | "display" | "system";
  at: number;
  duelId: string | null;
  playerId: string | null;
  data: Record<string, unknown> | null;
  /** Undo snapshot: the settled state just before a host command. */
  before: GameState | null;
  commandAt: number | null;
  undoable: boolean;
};

export type StoredEvent = EventRecord & { id: string; undone: boolean };

export interface GameStore {
  kind: "local" | "supabase";
  createSession(state: GameState, hostTokenHash: string | null, pairCodeHash: string | null): Promise<void>;
  loadSession(id: string): Promise<GameState | null>;
  /** Atomically writes `next` if the stored version still equals `expectedVersion`. */
  commitSession(id: string, expectedVersion: number, next: GameState, events: EventRecord[]): Promise<boolean>;
  addHostToken(id: string, tokenHash: string, label: string): Promise<void>;
  hasHostToken(id: string, tokenHash: string): Promise<boolean>;
  setPairCode(id: string, codeHash: string | null): Promise<void>;
  consumePairCode(id: string, codeHash: string): Promise<boolean>;
  lastUndoable(id: string): Promise<StoredEvent | null>;
  markUndone(id: string, eventId: string): Promise<void>;
  listEvents(id: string, limit: number): Promise<StoredEvent[]>;
  /** Stores a file and returns a URL the browser can load. */
  putFile(bucket: "avatars" | "questions", path: string, data: Buffer, contentType: string): Promise<string>;
}
