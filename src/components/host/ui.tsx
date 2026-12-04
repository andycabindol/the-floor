"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { ApiError, api, sendCommand, type StateResponse } from "@/client/api";
import { useSession } from "@/client/session-store";
import type { Command } from "@/engine/commands";
import type { GameState } from "@/engine/types";

// --- Toast -----------------------------------------------------------------

type ToastStore = { text: string | null; id: number; show: (t: string) => void };
export const useToast = create<ToastStore>((set) => ({
  text: null,
  id: 0,
  show: (text) => set((s) => ({ text, id: s.id + 1 })),
}));

export function Toast() {
  const { text, id } = useToast();
  const [dismissed, setDismissed] = useState(0);
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => setDismissed(id), 4500);
    return () => clearTimeout(t);
  }, [text, id]);
  if (!text || dismissed === id) return null;
  return (
    <div className="fixed inset-x-[14px] bottom-[84px] z-[60] mx-auto max-w-[532px] bg-ink px-4 py-3 text-[0.95rem] text-paper" role="status" onClick={() => setDismissed(id)}>
      {text}
    </div>
  );
}

// --- Confirm modal -----------------------------------------------------------

type ConfirmReq = { title: string; body?: string; confirm: string; resolve: (ok: boolean) => void };
type ConfirmStore = { req: ConfirmReq | null; ask: (r: Omit<ConfirmReq, "resolve">) => Promise<boolean>; close: (ok: boolean) => void };
export const useConfirm = create<ConfirmStore>((set, get) => ({
  req: null,
  ask: (r) => new Promise<boolean>((resolve) => set({ req: { ...r, resolve } })),
  close: (ok) => {
    get().req?.resolve(ok);
    set({ req: null });
  },
}));

export function ConfirmModal() {
  const { req, close } = useConfirm();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (req) cancelRef.current?.focus();
  }, [req]);
  if (!req) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-white/90 px-[14px]" role="dialog" aria-modal>
      <div className="w-full max-w-[420px] border border-ink bg-paper p-4">
        <h2 className="text-[1.25rem] font-bold">{req.title}</h2>
        {req.body && <p className="helper mt-2">{req.body}</p>}
        <div className="mt-4 flex gap-[10px]">
          <button ref={cancelRef} className="btn btn-lg flex-1" onClick={() => close(false)}>
            Cancel
          </button>
          <button className="btn btn-primary btn-lg flex-1" onClick={() => close(true)}>
            {req.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Sheet ---------------------------------------------------------------------

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-paper">
      <div className="mx-auto flex w-full max-w-[560px] items-center justify-between border-b border-ink px-[14px] py-3">
        <h2 className="text-[1.25rem] font-bold">{title}</h2>
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="mx-auto w-full max-w-[560px] flex-1 overflow-y-auto px-[14px] py-4 pb-24">{children}</div>
    </div>
  );
}

// --- Commands -------------------------------------------------------------------

export function haptic(ms = 12) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

/** Sends host commands; tracks in-flight state to prevent double submission. */
export function useCommand(sessionId: string) {
  const [pending, setPending] = useState<string | null>(null);
  const inflight = useRef(false);
  const run = useCallback(
    async (cmd: Command, opts: { confirm?: { title: string; body?: string; confirm: string }; quiet?: boolean } = {}) => {
      if (opts.confirm && !(await useConfirm.getState().ask(opts.confirm))) return false;
      if (inflight.current) return false;
      inflight.current = true;
      setPending(cmd.type);
      haptic();
      try {
        const res = await sendCommand(sessionId, cmd);
        useSession.getState().apply(res.state);
        return true;
      } catch (err) {
        if (!opts.quiet) useToast.getState().show(err instanceof ApiError ? err.message : "Connection problem. Try again.");
        return false;
      } finally {
        inflight.current = false;
        setPending(null);
      }
    },
    [sessionId],
  );
  return { run, pending };
}

export async function undo(sessionId: string) {
  haptic();
  try {
    const res = await api<StateResponse<GameState>>(`/api/sessions/${sessionId}/undo`, { method: "POST", sessionId });
    useSession.getState().apply(res.state);
    useToast.getState().show(`Undone: ${res.state.lastAction || "last action"}`);
  } catch (err) {
    useToast.getState().show(err instanceof ApiError ? err.message : "Connection problem. Try again.");
  }
}

export function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-ink bg-paper pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-[560px] gap-[10px] px-[14px] py-[10px] [&>*]:min-h-[52px] [&>*]:flex-1">{children}</div>
    </div>
  );
}

export function Row({ children, onClick, active, className = "" }: { children: React.ReactNode; onClick?: () => void; active?: boolean; className?: string }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={`flex w-full items-center gap-3 border-t border-ink py-[10px] text-left ${active ? "bg-ink px-2 text-paper" : ""} ${className}`}
    >
      {children}
    </Tag>
  );
}
