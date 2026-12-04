"use client";

import { create } from "zustand";
import type { GameState, PublicState } from "@/engine/types";

type AnyState = GameState | PublicState;

type SessionStore = {
  state: AnyState | null;
  /** serverTime ≈ Date.now() + offset */
  offset: number;
  bestRtt: number;
  connected: boolean;
  error: string | null;
  notFound: boolean;
  apply: (s: AnyState) => void;
  sample: (serverNow: number, sentAt: number, receivedAt: number) => void;
  setConnected: (c: boolean) => void;
  setError: (e: string | null) => void;
  setNotFound: () => void;
};

export const useSession = create<SessionStore>((set, get) => ({
  state: null,
  offset: 0,
  bestRtt: Infinity,
  connected: false,
  error: null,
  notFound: false,
  apply: (s) => {
    const cur = get().state;
    if (cur && cur.id === s.id && s.version < cur.version) return;
    set({ state: s, error: null });
  },
  sample: (serverNow, sentAt, receivedAt) => {
    const rtt = receivedAt - sentAt;
    const { bestRtt } = get();
    // Prefer low-latency samples, but let the estimate age so clock drift is corrected.
    if (rtt <= bestRtt * 1.25 + 15) {
      set({ offset: serverNow - (sentAt + rtt / 2), bestRtt: Math.min(rtt, bestRtt * 1.02 + 2) });
    } else {
      set({ bestRtt: bestRtt * 1.05 });
    }
  },
  setConnected: (connected) => set({ connected }),
  setError: (error) => set({ error }),
  setNotFound: () => set({ notFound: true }),
}));

export function serverNow(): number {
  return Date.now() + useSession.getState().offset;
}
