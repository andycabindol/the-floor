import { toPublicState } from "@/engine/sanitize";
import { tickSession } from "@/server/game";
import { handle, json } from "@/server/http";

export async function POST(_req: Request, ctx: RouteContext<"/api/sessions/[id]/tick">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const state = await tickSession(id);
    return json({ state: toPublicState(state), serverNow: Date.now() });
  });
}
