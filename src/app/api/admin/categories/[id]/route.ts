import type { Category } from "@/content/types";
import { deleteCategory, listCategories, upsertCategory } from "@/server/content";
import { HttpError } from "@/server/game";
import { body, handle, json, requireAdmin } from "@/server/http";

export async function PUT(req: Request, ctx: RouteContext<"/api/admin/categories/[id]">) {
  return handle(async () => {
    requireAdmin(req);
    const { id } = await ctx.params;
    const current = (await listCategories()).find((c) => c.id === id);
    if (!current) throw new HttpError(404, "Category not found.");
    const patch = await body<Partial<Category>>(req);
    const next: Category = { ...current, ...patch, id };
    await upsertCategory(next);
    return json({ category: next });
  });
}

export async function DELETE(req: Request, ctx: RouteContext<"/api/admin/categories/[id]">) {
  return handle(async () => {
    requireAdmin(req);
    const { id } = await ctx.params;
    await deleteCategory(id);
    return json({ ok: true });
  });
}
