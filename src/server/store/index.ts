import "server-only";
import { supabaseEnabled } from "../config";
import { LocalStore } from "./local";
import { SupabaseStore } from "./supabase";
import type { GameStore } from "./types";

const g = globalThis as unknown as { __floorStore?: GameStore };

export function getStore(): GameStore {
  if (!g.__floorStore) g.__floorStore = supabaseEnabled() ? new SupabaseStore() : new LocalStore();
  return g.__floorStore;
}

export function getSupabaseStore(): SupabaseStore {
  const s = getStore();
  if (!(s instanceof SupabaseStore)) throw new Error("Supabase is not configured");
  return s;
}
