import { HttpError } from "@/server/game";
import { handle, json, requireAdmin } from "@/server/http";
import { getStore } from "@/server/store";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Uploads a (client-resized) question image to local storage or Supabase Storage. */
export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const form = await req.formData();
    const categoryId = String(form.get("categoryId") ?? "custom").replace(/[^a-z0-9-]/g, "") || "custom";
    const urls: Record<string, string> = {};
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    for (const field of ["image", "thumb"]) {
      const file = form.get(field);
      if (!(file instanceof Blob)) continue;
      const ext = TYPES[file.type];
      if (!ext) throw new HttpError(400, "Upload a JPEG, PNG, or WebP image.");
      if (file.size > 6_000_000) throw new HttpError(413, "That image is over 6 MB.");
      const data = Buffer.from(await file.arrayBuffer());
      urls[field] = await getStore().putFile("questions", `${categoryId}/${stamp}${field === "thumb" ? "-thumb" : ""}.${ext}`, data, file.type);
    }
    if (!urls.image) throw new HttpError(400, "Missing image.");
    return json({ imageUrl: urls.image, thumbUrl: urls.thumb ?? urls.image });
  });
}
