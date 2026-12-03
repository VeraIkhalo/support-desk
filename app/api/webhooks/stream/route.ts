import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/http";
import { handleChatWebhook } from "@/lib/services/chat.service";

export const POST = handler(async (req: NextRequest) => {
  const body = await req.text();
  return json(await handleChatWebhook(body, req.headers.get("x-signature")));
});
