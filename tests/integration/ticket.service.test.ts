import { beforeEach, describe, expect, it, vi } from "vitest";
import { useTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, getTicket, listTickets, updateTicketStatus } from "@/lib/services/ticket.service";
import { Ticket } from "@/lib/models/Ticket";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));
const mockedTriage = vi.mocked(triageTicket);

useTestDb();

const input = { title: "Cannot download invoice", description: "The download button does nothing on the billing page." };
const query = { page: 1, pageSize: 20 };

beforeEach(() => {
  mockedTriage.mockReset();
  mockedTriage.mockResolvedValue({ category: "billing", urgency: "high", summary: "Invoice download is broken." });
});

describe("createTicket", () => {
  it("saves the ticket and applies the AI triage", async () => {
    const { session } = await createUser("customer");
    const ticket = await createTicket(session, input);

    expect(ticket).toMatchObject({
      title: input.title,
      status: "open",
      priority: "high",
      category: "billing",
      aiSummary: "Invoice download is broken.",
      aiStatus: "completed",
    });
    expect(ticket.createdBy?.email).toBe(session.email);
  });

  it("still saves the ticket when AI triage fails", async () => {
    mockedTriage.mockResolvedValue(null);
    const { session } = await createUser("customer");
    const ticket = await createTicket(session, input);

    expect(ticket).toMatchObject({ aiStatus: "failed", priority: "medium", category: null, aiSummary: null });
    expect(await Ticket.countDocuments()).toBe(1);
  });

  it("does not let agents create tickets", async () => {
    const { session } = await createUser("agent");
    await expect(createTicket(session, input)).rejects.toMatchObject({ status: 403 });
  });
});

describe("listTickets", () => {
  it("shows customers only their own tickets", async () => {
    const alice = await createUser("customer");
    const bob = await createUser("customer");
    await createTicket(alice.session, input);
    await createTicket(bob.session, { ...input, title: "Bob's problem" });

    const result = await listTickets(alice.session, query);
    expect(result.total).toBe(1);
    expect(result.tickets[0].createdBy?.email).toBe(alice.session.email);
  });

  it("shows agents every ticket and supports status and priority filters", async () => {
    const customer = await createUser("customer");
    const agent = await createUser("agent");
    const urgent = await createTicket(customer.session, input);
    mockedTriage.mockResolvedValue({ category: "general", urgency: "low", summary: "Question." });
    await createTicket(customer.session, { ...input, title: "Quick question" });
    await updateTicketStatus(agent.session, urgent.id, { status: "resolved" });

    expect((await listTickets(agent.session, query)).total).toBe(2);
    expect((await listTickets(agent.session, { ...query, priority: "high" })).total).toBe(1);
    expect((await listTickets(agent.session, { ...query, status: "resolved" })).tickets[0].id).toBe(urgent.id);
    expect((await listTickets(agent.session, { ...query, status: "resolved", priority: "low" })).total).toBe(0);
  });

  it("paginates newest first", async () => {
    const customer = await createUser("customer");
    for (const n of [1, 2, 3]) await createTicket(customer.session, { ...input, title: `Ticket number ${n}` });

    const page1 = await listTickets(customer.session, { page: 1, pageSize: 2 });
    const page2 = await listTickets(customer.session, { page: 2, pageSize: 2 });
    expect(page1.tickets.map((t) => t.title)).toEqual(["Ticket number 3", "Ticket number 2"]);
    expect(page2.tickets.map((t) => t.title)).toEqual(["Ticket number 1"]);
    expect(page1.total).toBe(3);
  });
});

describe("getTicket", () => {
  it("hides other customers' tickets behind a 404", async () => {
    const owner = await createUser("customer");
    const stranger = await createUser("customer");
    const ticket = await createTicket(owner.session, input);

    await expect(getTicket(stranger.session, ticket.id)).rejects.toMatchObject({ status: 404 });
    expect((await getTicket(owner.session, ticket.id)).id).toBe(ticket.id);
  });

  it("returns 404 for malformed ids", async () => {
    const { session } = await createUser("agent");
    await expect(getTicket(session, "not-an-id")).rejects.toMatchObject({ status: 404 });
  });
});

describe("updateTicketStatus", () => {
  it("lets agents move a ticket through its statuses and assigns it on pickup", async () => {
    const customer = await createUser("customer");
    const agent = await createUser("agent");
    const ticket = await createTicket(customer.session, input);

    const inProgress = await updateTicketStatus(agent.session, ticket.id, { status: "in_progress" });
    expect(inProgress.status).toBe("in_progress");
    expect(inProgress.assignedTo?.email).toBe(agent.session.email);

    const resolved = await updateTicketStatus(agent.session, ticket.id, { status: "resolved" });
    expect(resolved.status).toBe("resolved");
  });

  it("keeps the original assignee when another agent updates the ticket", async () => {
    const customer = await createUser("customer");
    const first = await createUser("agent");
    const second = await createUser("agent");
    const ticket = await createTicket(customer.session, input);

    await updateTicketStatus(first.session, ticket.id, { status: "in_progress" });
    await updateTicketStatus(second.session, ticket.id, { status: "open" });
    const again = await updateTicketStatus(second.session, ticket.id, { status: "in_progress" });
    expect(again.assignedTo?.email).toBe(first.session.email);
  });

  it("does not let customers change status", async () => {
    const customer = await createUser("customer");
    const ticket = await createTicket(customer.session, input);
    await expect(updateTicketStatus(customer.session, ticket.id, { status: "resolved" })).rejects.toMatchObject({
      status: 403,
    });
  });
});
