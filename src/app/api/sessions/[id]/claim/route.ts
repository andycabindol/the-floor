import { claimHost } from "@/server/game";
import { body, handle, json } from "@/server/http";

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/claim">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { pairCode } = await body<{ pairCode?: string }>(req);
    const hostToken = await claimHost(id, String(pairCode ?? ""));
    return json({ hostToken });
  });
}
