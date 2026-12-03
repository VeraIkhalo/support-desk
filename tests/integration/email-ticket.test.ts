import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicketFromEmail, ticketTitleFromEmail } from "@/lib/services/email-ticket.service";
import { emailTicketSchema } from "@/lib/validators/integration";
import { POST } from "@/app/api/integrations/email-ticket/route";
import { User } from "@/lib/models/User";
import { Ticket } from "@/lib/models/Ticket";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

const SECRET = "test-integration-secret";

beforeEach(() => {
  process.env.INTEGRATION_SECRET = SECRET;
  vi.mocked(triageTicket).mockResolvedValue({ category: "billing", urgency: "high", summary: "Double charge" });
});

afterEach(() => {
  delete process.env.INTEGRATION_SECRET;
});

function post(body: unknown, secret: string | null = SECRET) {
  return POST(
    new NextRequest("http://localhost/api/integrations/email-ticket", {
      method: "POST",
      headers: { "content-type": "application/json", ...(secret ? { "x-integration-secret": secret } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

const email = {
  from: "Jamie Doe <Jamie@Example.com>",
  subject: "Re: Charged twice",
  body: "Hi, I was charged twice for my plan this month.\n\nThanks, Jamie",
  messageId: "<abc123@mail.example.com>",
};

describe("POST /api/integrations/email-ticket", () => {
  it("creates a customer and a triaged ticket from an email", async () => {
    const res = await post(email);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toMatchObject({
      created: true,
      customerCreated: true,
      ticket: { title: "Charged twice", priority: "high", category: "billing", status: "open" },
    });

    const user = await User.findOne({ email: "jamie@example.com" }).lean();
    expect(user).toMatchObject({ name: "Jamie Doe", role: "customer" });
    const ticket = await Ticket.findById(data.ticket.id).lean();
    expect(ticket).toMatchObject({ source: "email", externalId: email.messageId, aiStatus: "completed" });
    expect(ticket?.slaDueAt).toBeInstanceOf(Date);
    expect(triageTicket).toHaveBeenCalledWith("Charged twice", email.body);
  });

  it("reuses an existing customer", async () => {
    const existing = await createUser("customer", { email: "jamie@example.com" });
    const data = await (await post(email)).json();
    expect(data.customerCreated).toBe(false);
    const ticket = await Ticket.findById(data.ticket.id).lean();
    expect(String(ticket?.createdBy)).toBe(existing.session.sub);
  });

  it("does not create a second ticket for the same message id", async () => {
    const first = await (await post(email)).json();
    const res = await post(email);
    expect(res.status).toBe(200);
    expect((await res.json()).ticket.id).toBe(first.ticket.id);
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it("rejects a missing or wrong secret", async () => {
    expect((await post(email, null)).status).toBe(401);
    expect((await post(email, "nope")).status).toBe(401);
    expect(await Ticket.countDocuments()).toBe(0);
  });

  it("is disabled when no secret is configured", async () => {
    delete process.env.INTEGRATION_SECRET;
    expect((await post(email, "anything")).status).toBe(503);
  });

  it("validates the payload", async () => {
    const res = await post({ from: "not-an-email", body: "" });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.details).toHaveProperty("from");
    expect(data.details).toHaveProperty("body");
    expect((await post("{broken")).status).toBe(400);
  });

  it("refuses emails from staff addresses", async () => {
    await createUser("agent", { email: "agent@example.com" });
    const res = await post({ ...email, from: "agent@example.com" });
    expect(res.status).toBe(422);
  });
});

describe("email helpers", () => {
  it("builds a title from the subject, falling back to the body", () => {
    expect(ticketTitleFromEmail("Fwd: RE: Login broken", "", "a@b.co")).toBe("Login broken");
    expect(ticketTitleFromEmail("", "\n  Hi\nMy invoice is wrong\n", "a@b.co")).toBe("My invoice is wrong");
    expect(ticketTitleFromEmail("", "ok", "a@b.co")).toBe("Email from a@b.co");
    expect(ticketTitleFromEmail("x".repeat(200), "", "a@b.co")).toHaveLength(120);
  });

  it("parses plain and named sender addresses", () => {
    expect(emailTicketSchema.parse({ from: "a@b.co", body: "x" }).from).toEqual({ address: "a@b.co", name: null });
    expect(emailTicketSchema.parse({ from: '"Doe, Jane" <JANE@b.co>', body: "x" }).from).toEqual({ address: "jane@b.co", name: "Doe, Jane" });
  });

  it("keeps long emails within the description limit", async () => {
    const { ticket } = await createTicketFromEmail(emailTicketSchema.parse({ from: "long@b.co", subject: "Long", body: "a".repeat(9000) }));
    expect(ticket.description.length).toBe(5000);
  });
});
