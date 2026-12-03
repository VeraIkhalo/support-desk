import type { NextRequest } from "next/server";
import { handler, json, readJson } from "@/lib/http";
import { emailTicketSchema } from "@/lib/validators/integration";
import { createTicketFromEmail, verifyIntegrationSecret } from "@/lib/services/email-ticket.service";

export const maxDuration = 30;

export const POST = handler(async (req: NextRequest) => {
  verifyIntegrationSecret(req.headers.get("x-integration-secret"));
  const input = emailTicketSchema.parse(await readJson(req));
  const result = await createTicketFromEmail(input);
  return json(
    { ticket: { id: result.ticket.id, title: result.ticket.title, status: result.ticket.status, priority: result.ticket.priority, category: result.ticket.category }, created: result.created, customerCreated: result.customerCreated },
    result.created ? 201 : 200,
  );
});
