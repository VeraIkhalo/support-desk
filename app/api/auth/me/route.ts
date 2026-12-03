import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";

export const GET = handler(async () => {
  const s = await requireSession();
  return json({ user: { id: s.sub, name: s.name, email: s.email, role: s.role } });
});
