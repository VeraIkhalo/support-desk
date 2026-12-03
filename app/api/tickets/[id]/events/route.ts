import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { STAFF_ROLES } from "@/lib/constants";
import { getTicket } from "@/lib/services/ticket.service";
import { listTicketEvents } from "@/lib/services/ticket-event.service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireSession(STAFF_ROLES);
  const { id } = await ctx.params;
  await getTicket(session, id);
  return json({ events: await listTicketEvents(session, id) });
});
