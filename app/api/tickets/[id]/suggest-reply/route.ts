import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { STAFF_ROLES } from "@/lib/constants";
import { suggestReply } from "@/lib/services/reply-suggestion.service";

export const maxDuration = 30;

type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession(STAFF_ROLES);
  const { id } = await ctx.params;
  return json(await suggestReply(session, id));
});
