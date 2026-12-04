import { MIN_QUESTIONS_PER_DUEL } from "@/engine/defaults";
import { categorySummaries } from "@/server/content";
import { requireHost, requireSession } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";

/** Category list for the host, with how many questions remain unused this game. */
export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]/categories">) {
  return handle(async () => {
    const { id } = await ctx.params;
    await requireHost(id, hostToken(req));
    const state = await requireSession(id);
    const sums = await categorySummaries(state.usedQuestionIds);
    return json({ categories: sums.filter((c) => c.enabled), minQuestions: MIN_QUESTIONS_PER_DUEL });
  });
}
