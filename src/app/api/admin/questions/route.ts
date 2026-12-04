import type { TriviaQuestion } from "@/content/types";
import { listQuestions, upsertQuestions } from "@/server/content";
import { HttpError } from "@/server/game";
import { body, handle, json, requireAdmin } from "@/server/http";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const categoryId = new URL(req.url).searchParams.get("category") ?? undefined;
    return json({ questions: await listQuestions(categoryId) });
  });
}

/** Creates a question, or bulk-updates order/flags when given `{ questions: [...] }`. */
export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const input = await body<Partial<TriviaQuestion> & { questions?: TriviaQuestion[] }>(req);
    if (Array.isArray(input.questions)) {
      await upsertQuestions(input.questions);
      return json({ ok: true });
    }
    const answer = String(input.answer ?? "").trim();
    if (!answer) throw new HttpError(400, "Enter the correct answer.");
    if (!input.categoryId) throw new HttpError(400, "Choose a category.");
    if (!input.imageUrl) throw new HttpError(400, "Add an image.");
    const q: TriviaQuestion = {
      id: input.id || `${input.categoryId}.${crypto.randomUUID().slice(0, 8)}`,
      categoryId: input.categoryId,
      answer,
      alternates: (input.alternates ?? []).map((s) => s.trim()).filter(Boolean),
      difficulty: input.difficulty ?? "easy",
      imageUrl: input.imageUrl,
      remoteUrl: input.remoteUrl ?? null,
      thumbUrl: input.thumbUrl ?? input.imageUrl,
      width: input.width ?? null,
      height: input.height ?? null,
      creator: input.creator ?? "Uploaded by host",
      sourceUrl: input.sourceUrl ?? "",
      license: input.license ?? "Private use (uploaded)",
      licenseUrl: input.licenseUrl ?? "",
      attributionRequired: input.attributionRequired ?? false,
      verified: input.verified ?? true,
      disabled: input.disabled ?? false,
      sortOrder: input.sortOrder ?? Date.now() % 1_000_000,
    };
    await upsertQuestions([q]);
    return json({ question: q }, 201);
  });
}
