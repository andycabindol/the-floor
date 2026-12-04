import type { Category } from "@/content/types";
import { categorySummaries, upsertCategory } from "@/server/content";
import { HttpError } from "@/server/game";
import { body, handle, json, requireAdmin } from "@/server/http";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    return json({ categories: await categorySummaries() });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const input = await body<Partial<Category>>(req);
    const name = String(input.name ?? "").trim();
    if (!name) throw new HttpError(400, "Enter a category name.");
    const id =
      input.id ||
      name
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    const existing = (await categorySummaries()).find((c) => c.id === id);
    const category: Category = {
      id,
      name,
      group: input.group ?? existing?.group ?? "custom",
      icon: input.icon ?? existing?.icon ?? "Image",
      description: input.description ?? existing?.description ?? "",
      enabled: input.enabled ?? existing?.enabled ?? true,
      allowsText: input.allowsText ?? existing?.allowsText ?? false,
      sortOrder: input.sortOrder ?? existing?.sortOrder ?? 1000,
      coverUrl: input.coverUrl ?? existing?.coverUrl ?? null,
    };
    await upsertCategory(category);
    return json({ category }, 201);
  });
}
