import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { updateUserRoleSchema } from "@/lib/validators/user";
import { updateUserRole } from "@/lib/services/user.service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireSession(["admin"]);
  const { id } = await ctx.params;
  const input = updateUserRoleSchema.parse(await readJson(req));
  return json({ user: await updateUserRole(session, id, input) });
});
