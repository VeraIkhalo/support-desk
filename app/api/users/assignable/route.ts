import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { STAFF_ROLES } from "@/lib/constants";
import { listAssignableStaff } from "@/lib/services/user.service";

export const GET = handler(async () => {
  const session = await requireSession(STAFF_ROLES);
  return json({ users: await listAssignableStaff(session) });
});
