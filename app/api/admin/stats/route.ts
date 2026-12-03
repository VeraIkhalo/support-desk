import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { getDashboardStats } from "@/lib/services/analytics.service";

export const GET = handler(async () => {
  const session = await requireSession(["admin"]);
  return json({ stats: await getDashboardStats(session) });
});
