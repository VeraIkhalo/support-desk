import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { listNotifications } from "@/lib/services/notification.service";

export const GET = handler(async () => {
  const session = await requireSession();
  return json(await listNotifications(session));
});
