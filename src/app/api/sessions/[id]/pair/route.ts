import { newPairCode, requireHost } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";

/** Issues a one-time code so another phone can take over as host. */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/pair">) {
  return handle(async () => {
    const { id } = await ctx.params;
    await requireHost(id, hostToken(req));
    return json({ pairCode: await newPairCode(id) });
  });
}
