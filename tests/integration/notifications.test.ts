import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, listTickets, updateTicket } from "@/lib/services/ticket.service";
import { addComment } from "@/lib/services/comment.service";
import { listNotifications, markNotificationsRead, notify } from "@/lib/services/notification.service";
import { Ticket } from "@/lib/models/Ticket";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue({ category: "technical", urgency: "high", summary: "Outage" });
});

async function setup() {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const ticket = await createTicket(customer.session, { title: "Site is down", description: "Nothing loads since this morning." });
  return { customer, agent, ticket };
}

const messages = async (session: Parameters<typeof listNotifications>[0]) =>
  (await listNotifications(session)).notifications.map((n) => n.message);

describe("SLA deadlines", () => {
  it("are set from the triaged urgency when a ticket is created", async () => {
    const { ticket } = await setup();
    const created = new Date(ticket.createdAt).getTime();
    expect(new Date(ticket.slaDueAt!).getTime() - created).toBe(HOUR);
    expect(new Date(ticket.slaAtRiskAt!).getTime() - created).toBe(0.75 * HOUR);
  });

  it("fall back to the default priority when triage fails", async () => {
    vi.mocked(triageTicket).mockResolvedValue(null);
    const { ticket } = await setup();
    expect(new Date(ticket.slaDueAt!).getTime() - new Date(ticket.createdAt).getTime()).toBe(8 * HOUR);
  });

  it("can filter staff lists by breached and at-risk tickets", async () => {
    const { customer, agent } = await setup();
    const now = Date.now();
    const make = async (title: string, set: Record<string, unknown>) => {
      const t = await createTicket(customer.session, { title, description: "Details about this problem." });
      await Ticket.collection.updateOne({ _id: new Types.ObjectId(t.id) }, { $set: set });
      return t;
    };
    await make("Overdue", { slaDueAt: new Date(now - HOUR), slaAtRiskAt: new Date(now - 2 * HOUR) });
    await make("Answered late", { slaDueAt: new Date(now - 5 * HOUR), firstResponseAt: new Date(now - 4 * HOUR) });
    await make("Answered in time", { slaDueAt: new Date(now - 5 * HOUR), firstResponseAt: new Date(now - 6 * HOUR) });
    await make("Nearly due", { slaDueAt: new Date(now + 0.1 * HOUR), slaAtRiskAt: new Date(now - 0.1 * HOUR) });

    const titles = async (sla: "breached" | "at_risk") =>
      (await listTickets(agent.session, { sla, page: 1, pageSize: 20 })).tickets.map((t) => t.title).sort();
    expect(await titles("breached")).toEqual(["Answered late", "Overdue"]);
    expect(await titles("at_risk")).toEqual(["Nearly due"]);
  });

  it("ignores the SLA filter for customers", async () => {
    const { customer } = await setup();
    const res = await listTickets(customer.session, { sla: "breached", page: 1, pageSize: 20 });
    expect(res.total).toBe(1);
  });
});

describe("notifications", () => {
  it("tells an agent when they are assigned, but not when they assign themselves", async () => {
    const { agent, ticket } = await setup();
    const lead = await createUser("admin");
    await updateTicket(lead.session, ticket.id, { assignedTo: agent.session.sub });
    expect(await messages(agent.session)).toEqual([`${lead.session.name} assigned you "Site is down"`]);

    const other = await setup();
    await updateTicket(other.agent.session, other.ticket.id, { assignedTo: other.agent.session.sub });
    expect(await messages(other.agent.session)).toEqual([]);
  });

  it("tells the customer when the status changes", async () => {
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { status: "resolved" });
    expect(await messages(customer.session)).toContain('Your ticket "Site is down" is now resolved');
  });

  it("tells the other side about replies and keeps internal notes away from customers", async () => {
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });

    await addComment(customer.session, ticket.id, { body: "Any update?", internal: false });
    expect(await messages(agent.session)).toContain(`${customer.session.name} replied on "Site is down"`);

    const colleague = await createUser("agent");
    await addComment(colleague.session, ticket.id, { body: "Checked logs", internal: true });
    expect(await messages(agent.session)).toContain(`${colleague.session.name} left an internal note on "Site is down"`);
    expect((await messages(customer.session)).some((m) => m.includes("internal note"))).toBe(false);

    await addComment(agent.session, ticket.id, { body: "Fixed now", internal: false });
    expect(await messages(customer.session)).toContain(`${agent.session.name} replied to your ticket "Site is down"`);
  });

  it("counts unread and marks some or all as read, only for the owner", async () => {
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { status: "in_progress" });
    await addComment(agent.session, ticket.id, { body: "On it", internal: false });

    const list = await listNotifications(customer.session);
    expect(list.unread).toBe(2);

    expect(await markNotificationsRead(agent.session, { ids: [list.notifications[0].id] })).toEqual({ unread: 0 });
    expect((await listNotifications(customer.session)).unread).toBe(2);

    expect(await markNotificationsRead(customer.session, { ids: [list.notifications[0].id] })).toEqual({ unread: 1 });
    expect(await markNotificationsRead(customer.session, { all: true })).toEqual({ unread: 0 });
  });

  it("groups unread chat messages per ticket", async () => {
    const { customer, agent, ticket } = await setup();
    for (const text of ["one", "two", "three"]) {
      await notify({ recipients: [customer.session.sub], actorId: agent.session.sub, ticketId: ticket.id, type: "chat_message", message: text });
    }
    const list = await listNotifications(customer.session);
    expect(list.unread).toBe(1);
    expect(list.notifications[0]).toMatchObject({ message: "three", count: 3 });
  });
});
