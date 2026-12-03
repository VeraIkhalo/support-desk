import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { listUsersQuerySchema } from "@/lib/validators/user";
import { listUsers } from "@/lib/services/user.service";

export const GET = handler(async (req: NextRequest) => {
  const session = await requireSession(["admin"]);
  const query = listUsersQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json({ users: await listUsers(session, query) });
});
