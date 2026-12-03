import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { requireSession } from "@/lib/auth/session";
import { createTicketSchema, listTicketsQuerySchema } from "@/lib/validators/ticket";
import { createTicket, listTickets } from "@/lib/services/ticket.service";

export const maxDuration = 30;

export const GET = handler(async (req: NextRequest) => {
  const session = await requireSession();
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const query = listTicketsQuerySchema.parse(params);
  return json(await listTickets(session, query));
});

export const POST = handler(async (req: NextRequest) => {
  const session = await requireSession(["customer"]);
  const input = createTicketSchema.parse(await readJson(req));
  const ticket = await createTicket(session, input);
  return json({ ticket }, 201);
});
