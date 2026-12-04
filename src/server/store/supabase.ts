import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { toPublicState } from "@/engine/sanitize";
import type { GameState } from "@/engine/types";
import { config } from "../config";
import type { EventRecord, GameStore, StoredEvent } from "./types";

type EventRow = {
  id: number;
  session_id: string;
  version: number;
  type: string;
  actor: EventRecord["actor"];
  at: number;
  duel_id: string | null;
  player_id: string | null;
  data: Record<string, unknown> | null;
  before_state: GameState | null;
  command_at: number | null;
  undoable: boolean;
  undone: boolean;
};

function fromRow(r: EventRow): StoredEvent {
  return {
    id: String(r.id),
    sessionId: r.session_id,
    version: r.version,
    type: r.type,
    actor: r.actor,
    at: Number(r.at),
    duelId: r.duel_id,
    playerId: r.player_id,
    data: r.data,
    before: r.before_state,
    commandAt: r.command_at === null ? null : Number(r.command_at),
    undoable: r.undoable,
    undone: r.undone,
  };
}

/** Supabase-backed store. All writes use the service role on the server only. */
export class SupabaseStore implements GameStore {
  kind = "supabase" as const;
  private db: SupabaseClient;

  constructor() {
    this.db = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  private check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  async createSession(state: GameState, hostTokenHash: string | null, pairCodeHash: string | null) {
    this.check(await this.db.from("game_sessions").insert({ id: state.id, version: state.version, state }));
    this.check(
      await this.db.from("session_public").insert({ id: state.id, version: state.version, state: toPublicState(state) }),
    );
    if (hostTokenHash) await this.addHostToken(state.id, hostTokenHash, "creator");
    if (pairCodeHash) await this.setPairCode(state.id, pairCodeHash);
  }

  async loadSession(id: string) {
    const data = this.check(await this.db.from("game_sessions").select("state, version").eq("id", id).maybeSingle());
    if (!data) return null;
    return { ...(data.state as GameState), version: data.version as number };
  }

  async commitSession(id: string, expectedVersion: number, next: GameState, events: EventRecord[]) {
    const stored = { ...next, version: expectedVersion + 1 };
    const data = this.check(
      await this.db.rpc("floor_commit", {
        p_id: id,
        p_expected_version: expectedVersion,
        p_state: stored,
        p_public_state: toPublicState(stored),
        p_events: events.map((e) => ({
          type: e.type,
          actor: e.actor,
          at: e.at,
          duel_id: e.duelId,
          player_id: e.playerId,
          data: e.data,
          before_state: e.before,
          command_at: e.commandAt,
          undoable: e.undoable,
        })),
      }),
    );
    return data === true;
  }

  async addHostToken(id: string, tokenHash: string, label: string) {
    this.check(await this.db.from("host_sessions").insert({ session_id: id, token_hash: tokenHash, label }));
  }

  async hasHostToken(id: string, tokenHash: string) {
    const data = this.check(
      await this.db.from("host_sessions").select("id").eq("session_id", id).eq("token_hash", tokenHash).limit(1),
    );
    return (data ?? []).length > 0;
  }

  async setPairCode(id: string, codeHash: string | null) {
    this.check(
      await this.db
        .from("pair_codes")
        .upsert({ session_id: id, code_hash: codeHash, consumed_at: null }, { onConflict: "session_id" }),
    );
  }

  async consumePairCode(id: string, codeHash: string) {
    const data = this.check(
      await this.db
        .from("pair_codes")
        .update({ code_hash: null, consumed_at: new Date().toISOString() })
        .eq("session_id", id)
        .eq("code_hash", codeHash)
        .select("session_id"),
    );
    return (data ?? []).length > 0;
  }

  async lastUndoable(id: string) {
    const data = this.check(
      await this.db
        .from("game_events")
        .select("*")
        .eq("session_id", id)
        .eq("undoable", true)
        .eq("undone", false)
        .order("id", { ascending: false })
        .limit(1),
    ) as EventRow[] | null;
    return data?.[0] ? fromRow(data[0]) : null;
  }

  async markUndone(_id: string, eventId: string) {
    this.check(await this.db.from("game_events").update({ undone: true }).eq("id", Number(eventId)));
  }

  async listEvents(id: string, limit: number) {
    const data = this.check(
      await this.db
        .from("game_events")
        .select("id, session_id, version, type, actor, at, duel_id, player_id, data, command_at, undoable, undone")
        .eq("session_id", id)
        .order("id", { ascending: false })
        .limit(limit),
    ) as EventRow[] | null;
    return (data ?? []).map((r) => fromRow({ ...r, before_state: null }));
  }

  async putFile(bucket: "avatars" | "questions", filePath: string, data: Buffer, contentType: string) {
    this.check(
      await this.db.storage.from(bucket).upload(filePath, data, { contentType, upsert: true, cacheControl: "31536000" }),
    );
    return this.db.storage.from(bucket).getPublicUrl(filePath).data.publicUrl;
  }

  get client() {
    return this.db;
  }
}
