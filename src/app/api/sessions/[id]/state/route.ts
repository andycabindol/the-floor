import { toPublicState } from "@/engine/sanitize";
import { isHost, tickSession } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";

export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]/state">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const state = await tickSession(id);
    const host = new URL(req.url).searchParams.get("role") === "host" && (await isHost(id, hostToken(req)));
    return json({ state: host ? state : toPublicState(state), role: host ? "host" : "public", serverNow: Date.now() });
  });
}
