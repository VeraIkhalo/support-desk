import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { SESSION_COOKIE, signSession, type SessionPayload } from "@/lib/auth/jwt";
import { triageTicket } from "@/lib/services/ai.service";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
vi.mock("@/lib/services/ai.service", () => ({
  triageTicket: vi.fn(),
  draftReply: vi.fn(),
  isAiConfigured: () => false,
}));

const login = await import("@/app/api/auth/login/route");
const register = await import("@/app/api/auth/register/route");
const logout = await import("@/app/api/auth/logout/route");
const me = await import("@/app/api/auth/me/route");
const tickets = await import("@/app/api/tickets/route");
const ticket = await import("@/app/api/tickets/[id]/route");
const comments = await import("@/app/api/tickets/[id]/comments/route");
const events = await import("@/app/api/tickets/[id]/events/route");
const suggest = await import("@/app/api/tickets/[id]/suggest-reply/route");
const chat = await import("@/app/api/tickets/[id]/chat/route");
const users = await import("@/app/api/users/route");
const userById = await import("@/app/api/users/[id]/route");
const stats = await import("@/app/api/admin/stats/route");
const notifications = await import("@/app/api/notifications/route");
const notificationsRead = await import("@/app/api/notifications/read/route");

setupTestDb();

let ipCounter = 0;

beforeEach(() => {
  jar.clear();
  vi.mocked(triageTicket).mockResolvedValue({ category: "technical", urgency: "medium", summary: "Summary" });
});

type Handler = (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

async function call(
  fn: unknown,
  { method = "GET", path = "/api/test", body, id }: { method?: string; path?: string; body?: unknown; id?: string } = {},
) {
  ipCounter += 1;
  const req = new NextRequest(`http://localhost${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${ipCounter}` },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await (fn as Handler)(req, { params: Promise.resolve({ id: id ?? "" }) });
  const data = await res.json();
  return { status: res.status, data };
}

async function as(session: SessionPayload | null) {
  jar.clear();
  if (session) jar.set(SESSION_COOKIE, await signSession(session));
}

async function people() {
  const customer = await createUser("customer");
  const other = await createUser("customer");
  const agent = await createUser("agent");
  const admin = await createUser("admin");
  return { customer: customer.session, other: other.session, agent: agent.session, admin: admin.session };
}

async function openTicket(customer: SessionPayload) {
  await as(customer);
  const res = await call(tickets.POST, { method: "POST", body: { title: "Printer on fire", description: "It started smoking this morning." } });
  expect(res.status).toBe(201);
  return res.data.ticket.id as string;
}

describe("auth routes", () => {
  it("registers, reads the session, logs out", async () => {
    const res = await call(register.POST, { method: "POST", body: { name: "Robin", email: " Robin@Test.com ", password: "password123" } });
    expect(res.status).toBe(201);
    expect(res.data.user).toMatchObject({ email: "robin@test.com", role: "customer" });
    expect(jar.has(SESSION_COOKIE)).toBe(true);

    expect((await call(me.GET)).data.user.email).toBe("robin@test.com");

    expect((await call(logout.POST, { method: "POST" })).status).toBe(200);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect((await call(me.GET)).status).toBe(401);
  });

  it("logs in with the right password only", async () => {
    await createUser("agent", { email: "sam@test.com", password: "correct-horse" });
    expect((await call(login.POST, { method: "POST", body: { email: "sam@test.com", password: "wrong-pass" } })).status).toBe(401);
    const ok = await call(login.POST, { method: "POST", body: { email: "sam@test.com", password: "correct-horse" } });
    expect(ok.status).toBe(200);
    expect(ok.data.user.role).toBe("agent");
  });

  it("returns field errors in a consistent shape", async () => {
    const res = await call(register.POST, { method: "POST", body: { name: "", email: "nope", password: "1" } });
    expect(res.status).toBe(400);
    expect(res.data).toEqual({ error: expect.any(String), details: expect.objectContaining({ email: expect.any(String), password: expect.any(String) }) });
    expect((await call(login.POST, { method: "POST", body: "{not json" })).data).toEqual({ error: "Request body must be valid JSON" });
  });
});

describe("ticket routes", () => {
  it("requires a session", async () => {
    await as(null);
    expect((await call(tickets.GET)).status).toBe(401);
    expect((await call(tickets.POST, { method: "POST", body: {} })).status).toBe(401);
  });

  it("only lets customers create tickets and validates the body", async () => {
    const { customer, agent } = await people();
    await as(agent);
    expect((await call(tickets.POST, { method: "POST", body: { title: "Hello", description: "Long enough text" } })).status).toBe(403);
    await as(customer);
    const bad = await call(tickets.POST, { method: "POST", body: { title: "x", description: "short" } });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.data.details).sort()).toEqual(["description", "title"]);
  });

  it("scopes lists and lookups to the owner", async () => {
    const { customer, other, agent } = await people();
    const id = await openTicket(customer);

    await as(other);
    expect((await call(tickets.GET)).data.total).toBe(0);
    expect((await call(ticket.GET, { id })).status).toBe(404);

    await as(agent);
    expect((await call(tickets.GET, { path: "/api/tickets?status=open" })).data.total).toBe(1);
    expect((await call(tickets.GET, { path: "/api/tickets?status=bogus" })).status).toBe(400);
    expect((await call(ticket.GET, { id: "not-an-id" })).status).toBe(404);
  });

  it("only lets staff update tickets", async () => {
    const { customer, agent } = await people();
    const id = await openTicket(customer);

    expect((await call(ticket.PATCH, { method: "PATCH", id, body: { status: "resolved" } })).status).toBe(403);
    await as(agent);
    expect((await call(ticket.PATCH, { method: "PATCH", id, body: {} })).status).toBe(400);
    const res = await call(ticket.PATCH, { method: "PATCH", id, body: { status: "in_progress" } });
    expect(res.status).toBe(200);
    expect(res.data.ticket).toMatchObject({ status: "in_progress", assignedTo: { id: agent.sub } });
  });

  it("keeps internal notes and the activity log away from customers", async () => {
    const { customer, agent } = await people();
    const id = await openTicket(customer);

    await as(agent);
    expect((await call(comments.POST, { method: "POST", id, body: { body: "Secret note", internal: true } })).status).toBe(201);
    expect((await call(events.GET, { id })).data.events.length).toBeGreaterThan(0);

    await as(customer);
    expect((await call(comments.GET, { id })).data.comments).toEqual([]);
    expect((await call(events.GET, { id })).status).toBe(403);
    expect((await call(comments.POST, { method: "POST", id, body: { body: "" } })).status).toBe(400);
  });

  it("guards staff-only AI and chat endpoints", async () => {
    const { customer, agent } = await people();
    const id = await openTicket(customer);

    expect((await call(suggest.POST, { method: "POST", id })).status).toBe(403);
    await as(agent);
    expect((await call(suggest.POST, { method: "POST", id })).status).toBe(503);
    expect((await call(chat.GET, { id })).data).toEqual({ chat: { status: "waiting" } });
    expect((await call(chat.POST, { method: "POST", id, body: { body: "" } })).status).toBe(400);
  });
});

describe("admin and notification routes", () => {
  it("limits user management and stats to admins", async () => {
    const { customer, agent, admin } = await people();

    await as(agent);
    expect((await call(users.GET)).status).toBe(403);
    expect((await call(stats.GET)).status).toBe(403);
    expect((await call(userById.PATCH, { method: "PATCH", id: customer.sub, body: { role: "agent" } })).status).toBe(403);

    await as(admin);
    expect((await call(users.GET, { path: "/api/users?role=agent" })).data.users).toHaveLength(1);
    expect((await call(stats.GET)).data.stats.totals.total).toBe(0);
    expect((await call(userById.PATCH, { method: "PATCH", id: customer.sub, body: { role: "wizard" } })).status).toBe(400);
    const promoted = await call(userById.PATCH, { method: "PATCH", id: customer.sub, body: { role: "agent" } });
    expect(promoted.data.user.role).toBe("agent");
  });

  it("lists and clears the signed-in user's notifications", async () => {
    const { customer, agent } = await people();
    const id = await openTicket(customer);
    await as(agent);
    await call(comments.POST, { method: "POST", id, body: { body: "Hello from support" } });

    await as(customer);
    const list = await call(notifications.GET);
    expect(list.data.unread).toBe(1);
    expect((await call(notificationsRead.POST, { method: "POST", body: { ids: ["bad"] } })).status).toBe(400);
    expect((await call(notificationsRead.POST, { method: "POST", body: { all: true } })).data).toEqual({ unread: 0 });
  });
});
