import type { TriviaQuestion } from "@/content/types";
import { deleteQuestion, listQuestions, upsertQuestions } from "@/server/content";
import { HttpError } from "@/server/game";
import { body, handle, json, requireAdmin } from "@/server/http";

export async function PUT(req: Request, ctx: RouteContext<"/api/admin/questions/[id]">) {
  return handle(async () => {
    requireAdmin(req);
    const id = decodeURIComponent((await ctx.params).id);
    const current = (await listQuestions()).find((q) => q.id === id);
    if (!current) throw new HttpError(404, "Question not found.");
    const patch = await body<Partial<TriviaQuestion>>(req);
    const next: TriviaQuestion = { ...current, ...patch, id };
    await upsertQuestions([next]);
    return json({ question: next });
  });
}

export async function DELETE(req: Request, ctx: RouteContext<"/api/admin/questions/[id]">) {
  return handle(async () => {
    requireAdmin(req);
    await deleteQuestion(decodeURIComponent((await ctx.params).id));
    return json({ ok: true });
  });
}
