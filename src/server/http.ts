import "server-only";
import { config, supabaseEnabled } from "./config";
import { HttpError } from "./game";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: err instanceof Error ? err.message : "Server error" }, 500);
  }
}

export function hostToken(req: Request): string | null {
  return req.headers.get("x-host-token");
}

export async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "Expected a JSON body.");
  }
}

/** Admin (question library) access: ADMIN_PASSWORD when set; open in local mode otherwise. */
export function requireAdmin(req: Request) {
  if (config.adminPassword) {
    if (req.headers.get("x-admin-password") !== config.adminPassword) throw new HttpError(401, "Wrong password.");
    return;
  }
  if (supabaseEnabled()) throw new HttpError(403, "Set ADMIN_PASSWORD to edit the question library on a deployed server.");
}
