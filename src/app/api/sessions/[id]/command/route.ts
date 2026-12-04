import type { Command } from "@/engine/commands";
import { PUBLIC_COMMANDS } from "@/engine/commands";
import { toPublicState } from "@/engine/sanitize";
import { runCommand } from "@/server/game";
import { body, handle, hostToken, json } from "@/server/http";

export async function POST(req: Request, ctx: RouteContext<"/api/sessions/[id]/command">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { command, commandId } = await body<{ command: Command; commandId?: string }>(req);
    const state = await runCommand(id, command, { hostToken: hostToken(req), commandId });
    const isPublic = PUBLIC_COMMANDS.has(command.type);
    return json({ state: isPublic ? toPublicState(state) : state, serverNow: Date.now() });
  });
}
