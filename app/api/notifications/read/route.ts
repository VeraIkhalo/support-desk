import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { markNotificationsReadSchema } from "@/lib/validators/notification";
import { markNotificationsRead } from "@/lib/services/notification.service";

export const POST = handler(async (req: NextRequest) => {
  const session = await requireSession();
  const input = markNotificationsReadSchema.parse(await readJson(req));
  return json(await markNotificationsRead(session, input));
});
