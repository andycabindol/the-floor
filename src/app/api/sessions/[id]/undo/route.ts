import { undoLast } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/undo">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const state = await undoLast(id, hostToken(req));
    return json({ state, serverNow: Date.now() });
  });
}
