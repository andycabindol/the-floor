import "server-only";
import { EventEmitter } from "node:events";

/** In-process pub/sub used by the local store's server-sent events stream. */
const g = globalThis as unknown as { __floorBus?: EventEmitter };
const bus = g.__floorBus ?? (g.__floorBus = new EventEmitter().setMaxListeners(0));

export function publish(sessionId: string, version: number) {
  bus.emit(sessionId, version);
}

export function subscribe(sessionId: string, fn: (version: number) => void): () => void {
  bus.on(sessionId, fn);
  return () => bus.off(sessionId, fn);
}
