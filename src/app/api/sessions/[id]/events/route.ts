import { requireSession } from "@/server/game";
import { handle } from "@/server/http";
import { subscribe } from "@/server/realtime";

export const dynamic = "force-dynamic";

/** Server-sent events: pushes the new state version whenever the session changes (local mode). */
export async function GET(req: Request, ctx: RouteContext<"/api/sessions/[id]/events">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const state = await requireSession(id);
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream({
      start(controller) {
        const send = (event: string, data: unknown) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch {
            cleanup();
          }
        };
        send("version", state.version);
        const unsub = subscribe(id, (v) => send("version", v));
        const ping = setInterval(() => send("ping", Date.now()), 15_000);
        cleanup = () => {
          unsub();
          clearInterval(ping);
        };
        req.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {}
        });
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  });
}
