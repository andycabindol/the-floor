import { recentEvents } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";

export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]/log">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const events = await recentEvents(id, hostToken(req), 60);
    return json({ events: events.map((e) => ({ ...e, before: undefined })) });
  });
}
