import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, listTickets, updateTicket } from "@/lib/services/ticket.service";
import { listTicketEvents } from "@/lib/services/ticket-event.service";
import { addComment } from "@/lib/services/comment.service";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue(null);
});

const input = { title: "Cannot export report", description: "Export button returns an empty file." };
const query = { page: 1, pageSize: 20 };

async function setup() {
  const customer = await createUser("customer");
  const alex = await createUser("agent");
  const jordan = await createUser("agent");
  const admin = await createUser("admin");
  const ticket = await createTicket(customer.session, input);
  return { customer, alex, jordan, admin, ticket };
}

describe("assignment", () => {
  it("lets an agent assign a ticket to another agent and unassign it", async () => {
    const { alex, jordan, ticket } = await setup();

    const assigned = await updateTicket(alex.session, ticket.id, { assignedTo: jordan.session.sub });
    expect(assigned.assignedTo?.id).toBe(jordan.session.sub);

    const unassigned = await updateTicket(alex.session, ticket.id, { assignedTo: null });
    expect(unassigned.assignedTo).toBeNull();
  });

  it("refuses to assign tickets to customers", async () => {
    const { alex, customer, ticket } = await setup();
    await expect(updateTicket(alex.session, ticket.id, { assignedTo: customer.session.sub })).rejects.toMatchObject({
      status: 400,
    });
  });

  it("lets admins update tickets and customers not", async () => {
    const { admin, customer, ticket } = await setup();
    expect((await updateTicket(admin.session, ticket.id, { status: "resolved" })).status).toBe("resolved");
    await expect(updateTicket(customer.session, ticket.id, { status: "open" })).rejects.toMatchObject({ status: 403 });
  });

  it("filters by 'assigned to me' and 'unassigned'", async () => {
    const { customer, alex, jordan, ticket } = await setup();
    const other = await createTicket(customer.session, { ...input, title: "Second ticket" });
    await createTicket(customer.session, { ...input, title: "Third ticket" });
    await updateTicket(alex.session, ticket.id, { assignedTo: alex.session.sub });
    await updateTicket(alex.session, other.id, { assignedTo: jordan.session.sub });

    expect((await listTickets(alex.session, { ...query, assignee: "me" })).tickets.map((t) => t.id)).toEqual([ticket.id]);
    expect((await listTickets(jordan.session, { ...query, assignee: "me" })).tickets.map((t) => t.id)).toEqual([other.id]);
    expect((await listTickets(alex.session, { ...query, assignee: "unassigned" })).total).toBe(1);
  });

  it("does not let customers see other customers' tickets through the assignee filter", async () => {
    const { customer, alex, ticket } = await setup();
    await updateTicket(alex.session, ticket.id, { assignedTo: alex.session.sub });
    const stranger = await createUser("customer");

    expect((await listTickets(stranger.session, { ...query, assignee: alex.session.sub })).total).toBe(0);
    expect((await listTickets(customer.session, { ...query, assignee: "unassigned" })).total).toBe(0);
  });
});

describe("activity history", () => {
  it("records creation, assignment, status changes and notes in order", async () => {
    const { alex, jordan, ticket } = await setup();
    await updateTicket(alex.session, ticket.id, { status: "in_progress" });
    await updateTicket(alex.session, ticket.id, { assignedTo: jordan.session.sub });
    await addComment(jordan.session, ticket.id, { body: "Checked the logs", internal: true });
    await addComment(jordan.session, ticket.id, { body: "Public reply", internal: false });
    await updateTicket(jordan.session, ticket.id, { status: "resolved" });

    const events = await listTicketEvents(alex.session, ticket.id);
    expect(events.map((e) => [e.type, e.from, e.to])).toEqual([
      ["created", null, null],
      ["status_changed", "Open", "In progress"],
      ["assigned", null, alex.session.name],
      ["assigned", alex.session.name, jordan.session.name],
      ["note_added", null, null],
      ["status_changed", "In progress", "Resolved"],
    ]);
    expect(events[4].actor?.name).toBe(jordan.session.name);
  });

  it("does not record an event when nothing changes", async () => {
    const { alex, ticket } = await setup();
    await updateTicket(alex.session, ticket.id, { status: "open" });
    expect(await listTicketEvents(alex.session, ticket.id)).toHaveLength(1);
  });

  it("records a reopen when the customer replies to a resolved ticket", async () => {
    const { customer, alex, ticket } = await setup();
    await updateTicket(alex.session, ticket.id, { status: "resolved" });
    await addComment(customer.session, ticket.id, { body: "Still broken", internal: false });

    const last = (await listTicketEvents(alex.session, ticket.id)).at(-1);
    expect(last).toMatchObject({ type: "status_changed", from: "Resolved", to: "Open" });
    expect(last?.actor?.id).toBe(customer.session.sub);
  });

  it("is only visible to staff", async () => {
    const { customer, admin, ticket } = await setup();
    await expect(listTicketEvents(customer.session, ticket.id)).rejects.toMatchObject({ status: 403 });
    expect(await listTicketEvents(admin.session, ticket.id)).toHaveLength(1);
  });
});
