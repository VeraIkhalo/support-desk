import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { getChatSession } from "@/lib/services/chat.service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  return json({ chat: await getChatSession(session, id) });
});
