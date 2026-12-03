import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { STAFF_ROLES } from "@/lib/constants";
import { updateTicketSchema } from "@/lib/validators/ticket";
import { getTicket, updateTicket } from "@/lib/services/ticket.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  return json({ ticket: await getTicket(session, id) });
});

export const PATCH = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireSession(STAFF_ROLES);
  const { id } = await ctx.params;
  const input = updateTicketSchema.parse(await readJson(req));
  return json({ ticket: await updateTicket(session, id, input) });
});
