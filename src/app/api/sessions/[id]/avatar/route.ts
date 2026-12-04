import { HttpError, requireHost } from "@/server/game";
import { handle, hostToken, json } from "@/server/http";
import { getStore } from "@/server/store";

const MAX_BYTES = 1_500_000;
const TYPES: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };

async function readImage(form: FormData, field: string) {
  const file = form.get(field);
  if (!(file instanceof Blob)) throw new HttpError(400, `Missing ${field} image.`);
  const ext = TYPES[file.type];
  if (!ext) throw new HttpError(400, "Images must be PNG, WebP, or JPEG.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "That image is too large.");
  return { data: Buffer.from(await file.arrayBuffer()), ext, type: file.type };
}

/** Stores a processed headshot (full + thumbnail) and returns URLs for the player record. */
export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/avatar">) {
  return handle(async () => {
    const { id } = await ctx.params;
    await requireHost(id, hostToken(req));
    const form = await req.formData();
    const full = await readImage(form, "full");
    const thumb = await readImage(form, "thumb");
    const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const store = getStore();
    const avatarUrl = await store.putFile("avatars", `${id}/${stamp}.${full.ext}`, full.data, full.type);
    const thumbUrl = await store.putFile("avatars", `${id}/${stamp}-thumb.${thumb.ext}`, thumb.data, thumb.type);
    return json({ avatarUrl, thumbUrl });
  });
}
