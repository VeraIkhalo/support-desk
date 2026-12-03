import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { realtimeAuthSchema } from "@/lib/validators/chat";
import { authorizeChatChannel } from "@/lib/services/chat.service";

export const POST = handler(async (req: NextRequest) => {
  const session = await requireSession();
  const input = realtimeAuthSchema.parse(await readJson(req));
  return json(await authorizeChatChannel(session, input));
});
