import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, getTicket, updateTicket } from "@/lib/services/ticket.service";
import { addComment } from "@/lib/services/comment.service";
import { fillDays, getDashboardStats } from "@/lib/services/analytics.service";
import { backfillTicketTimings } from "@/lib/maintenance/backfill";
import { Types } from "mongoose";
import { Ticket } from "@/lib/models/Ticket";

vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue({ category: "billing", urgency: "high", summary: "Billing issue" });
});

const HOUR = 60 * 60 * 1000;

async function setup() {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const admin = await createUser("admin");
  const ticket = await createTicket(customer.session, { title: "Refund please", description: "I was charged twice this month." });
  return { customer, agent, admin, ticket };
}

describe("response and resolution timestamps", () => {
  it("sets firstResponseAt on the first public staff reply only", async () => {
    const { customer, agent, ticket } = await setup();
    await addComment(customer.session, ticket.id, { body: "Any news?", internal: false });
    await addComment(agent.session, ticket.id, { body: "Looking into it", internal: true });
    expect((await getTicket(agent.session, ticket.id)).firstResponseAt).toBeNull();

    await addComment(agent.session, ticket.id, { body: "Refund on the way", internal: false });
    const first = (await getTicket(agent.session, ticket.id)).firstResponseAt;
    expect(first).not.toBeNull();

    await addComment(agent.session, ticket.id, { body: "Done", internal: false });
    expect((await getTicket(agent.session, ticket.id)).firstResponseAt).toBe(first);
  });

  it("sets resolvedAt on resolve and clears it when the ticket reopens", async () => {
    const { customer, agent, ticket } = await setup();
    const resolved = await updateTicket(agent.session, ticket.id, { status: "resolved" });
    expect(resolved.resolvedAt).not.toBeNull();

    await addComment(customer.session, ticket.id, { body: "Still broken", internal: false });
    const reopened = await getTicket(agent.session, ticket.id);
    expect(reopened.status).toBe("open");
    expect(reopened.resolvedAt).toBeNull();

    await updateTicket(agent.session, ticket.id, { status: "resolved" });
    await updateTicket(agent.session, ticket.id, { status: "in_progress" });
    expect((await getTicket(agent.session, ticket.id)).resolvedAt).toBeNull();
  });

  it("backfills older tickets from their comments and history", async () => {
    const { agent, ticket } = await setup();
    await addComment(agent.session, ticket.id, { body: "Hi there", internal: false });
    await updateTicket(agent.session, ticket.id, { status: "resolved" });
    await Ticket.updateOne({ _id: ticket.id }, { firstResponseAt: null, resolvedAt: null });

    expect(await backfillTicketTimings()).toMatchObject({ firstResponse: 1, resolved: 1 });
    const after = await getTicket(agent.session, ticket.id);
    expect(after.firstResponseAt).not.toBeNull();
    expect(after.resolvedAt).not.toBeNull();
    expect(await backfillTicketTimings()).toEqual({ firstResponse: 0, resolved: 0, sla: 0 });
  });
});

describe("dashboard stats", () => {
  it("is admin only", async () => {
    const { agent } = await setup();
    await expect(getDashboardStats(agent.session)).rejects.toMatchObject({ status: 403 });
  });

  it("counts tickets and averages response and resolution times", async () => {
    const { customer, agent, admin, ticket } = await setup();
    const second = await createTicket(customer.session, { title: "Login broken", description: "Cannot log in since yesterday." });
    await createTicket(customer.session, { title: "Feature idea", description: "Please add dark mode to the app." });
    await updateTicket(agent.session, second.id, { status: "in_progress" });

    const created = new Date(Date.now() - 10 * HOUR);
    await Ticket.collection.updateOne(
      { _id: new Types.ObjectId(ticket.id) },
      {
        $set: {
          createdAt: created,
          firstResponseAt: new Date(created.getTime() + 2 * HOUR),
          resolvedAt: new Date(created.getTime() + 6 * HOUR),
          status: "resolved",
        },
      },
    );
    await Ticket.collection.updateOne({ _id: new Types.ObjectId(second.id) }, { $set: { createdAt: created, firstResponseAt: new Date(created.getTime() + 4 * HOUR) } });

    const stats = await getDashboardStats(admin.session);
    expect(stats.totals).toEqual({ total: 3, open: 1, in_progress: 1, resolved: 1 });
    expect(stats.avgFirstResponseMs).toBe(3 * HOUR);
    expect(stats.avgResolutionMs).toBe(6 * HOUR);
    expect(stats.respondedCount).toBe(2);
    expect(stats.byCategory.find((c) => c.key === "billing")?.count).toBe(3);
    expect(stats.byCategory.find((c) => c.key === "technical")?.count).toBe(0);
    expect(stats.byPriority.map((p) => p.key)).toEqual(["low", "medium", "high"]);
    expect(stats.perDay).toHaveLength(30);
    expect(stats.perDay.reduce((s, d) => s + d.count, 0)).toBe(3);
  });

  it("returns empty-safe numbers with no tickets", async () => {
    const admin = await createUser("admin");
    const stats = await getDashboardStats(admin.session);
    expect(stats.totals.total).toBe(0);
    expect(stats.avgFirstResponseMs).toBeNull();
    expect(stats.avgResolutionMs).toBeNull();
  });

  it("groups uncategorized tickets and leaves out tickets older than 30 days from the trend", async () => {
    const { admin, ticket } = await setup();
    await Ticket.collection.updateOne({ _id: new Types.ObjectId(ticket.id) }, { $set: { category: null, createdAt: new Date(Date.now() - 40 * 24 * HOUR) } });
    const stats = await getDashboardStats(admin.session);
    expect(stats.byCategory.find((c) => c.key === "uncategorized")?.count).toBe(1);
    expect(stats.perDay.every((d) => d.count === 0)).toBe(true);
  });
});

describe("fillDays", () => {
  it("fills every day of the window with zeros where needed", () => {
    const now = new Date("2026-03-31T15:00:00Z");
    const days = fillDays([{ _id: "2026-03-31", count: 4 }, { _id: "2026-03-02", count: 1 }], now);
    expect(days[0]).toEqual({ date: "2026-03-02", count: 1 });
    expect(days[29]).toEqual({ date: "2026-03-31", count: 4 });
    expect(days.filter((d) => d.count === 0)).toHaveLength(28);
  });
});
