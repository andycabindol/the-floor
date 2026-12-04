import { createSession } from "@/server/game";
import { body, handle, json } from "@/server/http";

export async function POST(req: Request) {
  return handle(async () => {
    const { mode } = await body<{ mode?: "host" | "display" }>(req);
    const created = await createSession(mode === "display" ? "display" : "host");
    return json(created, 201);
  });
}
