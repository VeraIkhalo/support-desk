import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { sendChatMessageSchema } from "@/lib/validators/chat";
import { getChat, sendChatMessage } from "@/lib/services/chat.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  return json({ chat: await getChat(session, id) });
});

export const POST = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  const input = sendChatMessageSchema.parse(await readJson(req));
  return json({ message: await sendChatMessage(session, id, input) }, 201);
});
