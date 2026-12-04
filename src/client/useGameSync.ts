"use client";

import { useCallback, useEffect, useRef } from "react";
import { expiresAt } from "@/engine/clock";
import type { GameState, PublicState } from "@/engine/types";
import { ApiError, api, type StateResponse } from "./api";
import { serverNow, useSession } from "./session-store";

type Role = "host" | "display";
type RuntimeConfig = { realtime: "supabase" | "sse"; supabaseUrl: string | null; supabaseAnonKey: string | null };

let configPromise: Promise<RuntimeConfig> | null = null;
function runtimeConfig() {
  configPromise ??= api<RuntimeConfig>("/api/config").catch(() => ({ realtime: "sse", supabaseUrl: null, supabaseAnonKey: null }) as RuntimeConfig);
  return configPromise;
}

/** Next server time at which a time-based transition is due (timeouts, end of animations). */
function nextDue(s: GameState | PublicState): number | null {
  if (s.pausedAt !== null) return null;
  const times: number[] = [];
  if (s.autoAdvanceAt !== null) times.push(s.autoAdvanceAt);
  if (s.duel && (s.stage === "DUEL_ACTIVE" || s.stage === "DUEL_INTRO")) {
    const exp = expiresAt(s.duel as Parameters<typeof expiresAt>[0]);
    if (exp !== null) times.push(exp);
  }
  return times.length ? Math.min(...times) : null;
}

/**
 * Keeps this screen in sync with the authoritative server state:
 * realtime notifications (SSE locally, Supabase Realtime when deployed),
 * a polling safety net, clock-offset sampling, and scheduled ticks.
 */
export function useGameSync(sessionId: string, role: Role) {
  const fetching = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const fetchState = useCallback(async () => {
    if (fetching.current) {
      again.current = true;
      return fetching.current;
    }
    const run = async () => {
      const store = useSession.getState();
      const sentAt = Date.now();
      try {
        const res = await api<StateResponse>(`/api/sessions/${sessionId}/state${role === "host" ? "?role=host" : ""}`, {
          sessionId: role === "host" ? sessionId : undefined,
        });
        store.sample(res.serverNow, sentAt, Date.now());
        store.apply(res.state);
        store.setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) store.setNotFound();
        else store.setError(err instanceof Error ? err.message : "Connection lost");
      }
    };
    const loop = async () => {
      do {
        again.current = false;
        await run();
      } while (again.current);
    };
    fetching.current = loop().finally(() => {
      fetching.current = null;
    });
    return fetching.current;
  }, [sessionId, role]);

  // Realtime subscription + polling safety net.
  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    const store = useSession.getState();
    void fetchState();

    void runtimeConfig().then(async (cfg) => {
      if (disposed) return;
      if (cfg.realtime === "supabase" && cfg.supabaseUrl && cfg.supabaseAnonKey) {
        const { createClient } = await import("@supabase/supabase-js");
        const client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: false } });
        const channel = client
          .channel(`floor-${sessionId}-${Math.random().toString(36).slice(2)}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "session_public", filter: `id=eq.${sessionId}` }, () => {
            void fetchState();
          })
          .subscribe((status) => {
            store.setConnected(status === "SUBSCRIBED");
            if (status === "SUBSCRIBED") void fetchState();
          });
        cleanup = () => {
          void client.removeChannel(channel);
        };
      } else {
        let es: EventSource | null = null;
        let retry: ReturnType<typeof setTimeout> | undefined;
        const open = () => {
          es = new EventSource(`/api/sessions/${sessionId}/events`);
          es.addEventListener("version", (e) => {
            store.setConnected(true);
            const v = Number((e as MessageEvent).data);
            const cur = useSession.getState().state;
            if (!cur || v > cur.version) void fetchState();
          });
          es.onerror = () => {
            store.setConnected(false);
            if (es?.readyState === EventSource.CLOSED) {
              es.close();
              retry = setTimeout(open, 1500);
            }
          };
        };
        open();
        cleanup = () => {
          clearTimeout(retry);
          es?.close();
        };
      }
    });

    const poll = setInterval(() => {
      const connected = useSession.getState().connected;
      if (!connected || Math.random() < 0.3) void fetchState();
    }, 2500);
    const wake = () => {
      if (document.visibilityState === "visible") void fetchState();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);

    return () => {
      disposed = true;
      cleanup();
      clearInterval(poll);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
    };
  }, [sessionId, fetchState]);

  // Ask the server to apply time-based transitions right when they are due.
  const state = useSession((s) => s.state);
  useEffect(() => {
    if (!state) return;
    const due = nextDue(state);
    if (due === null) return;
    const delay = Math.max(0, due - serverNow()) + (role === "display" ? 40 : 250);
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await api<StateResponse>(`/api/sessions/${sessionId}/tick`, { method: "POST" });
        if (role === "display") useSession.getState().apply(res.state);
        else void fetchState();
        if (res.state.version === state.version && attempts++ < 8) timer = setTimeout(tick, 150);
      } catch {
        if (attempts++ < 8) timer = setTimeout(tick, 500);
      }
    };
    timer = setTimeout(tick, Math.min(delay, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [state, sessionId, role, fetchState]);

  return { refresh: fetchState };
}
