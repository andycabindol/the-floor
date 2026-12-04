import type { Command } from "@/engine/commands";
import type { GameState, PublicState } from "@/engine/types";
import { getHostToken } from "./storage";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init: RequestInit & { sessionId?: string } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.sessionId) {
    const token = getHostToken(init.sessionId);
    if (token) headers.set("x-host-token", token);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const res = await fetch(url, { ...init, headers, cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

export type StateResponse<S = GameState | PublicState> = { state: S; serverNow: number; role?: "host" | "public" };

export function newCommandId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Sends a host command. Retries network failures with the same id, so the server applies it at most once. */
export async function sendCommand(sessionId: string, command: Command, commandId = newCommandId()): Promise<StateResponse<GameState>> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await api<StateResponse<GameState>>(`/api/sessions/${sessionId}/command`, {
        method: "POST",
        sessionId,
        body: JSON.stringify({ command, commandId }),
      });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      lastErr = err;
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  throw lastErr;
}
