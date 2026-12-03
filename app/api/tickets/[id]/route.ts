import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { updateTicketSchema } from "@/lib/validators/ticket";
import { getTicket, updateTicketStatus } from "@/lib/services/ticket.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id } = await ctx.params;
  return json({ ticket: await getTicket(session, id) });
});

export const PATCH = handler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireSession(["agent"]);
  const { id } = await ctx.params;
  const input = updateTicketSchema.parse(await readJson(req));
  return json({ ticket: await updateTicketStatus(session, id, input) });
});
