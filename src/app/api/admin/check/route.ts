import { handle, json, requireAdmin } from "@/server/http";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    return json({ ok: true });
  });
}
