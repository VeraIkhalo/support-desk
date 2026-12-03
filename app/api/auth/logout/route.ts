import { handler, json } from "@/lib/http";
import { clearSessionCookie } from "@/lib/auth/session";

export const POST = handler(async () => {
  await clearSessionCookie();
  return json({ ok: true });
});
