import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, updateTicket } from "@/lib/services/ticket.service";
import { getChatSession } from "@/lib/services/chat.service";

const stream = vi.hoisted(() => ({
  members: [] as string[],
  upsertUsers: vi.fn(),
  getOrCreateChannel: vi.fn(),
  updateChannel: vi.fn(),
  generateUserToken: vi.fn(),
}));

vi.mock("@stream-io/node-sdk", () => ({
  StreamClient: class {
    upsertUsers = stream.upsertUsers;
    generateUserToken = stream.generateUserToken;
    chat = { getOrCreateChannel: stream.getOrCreateChannel, updateChannel: stream.updateChannel };
  },
}));
vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

useTestDb();

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue(null);
  process.env.STREAM_API_KEY = "test-key";
  process.env.STREAM_API_SECRET = "test-secret";
  stream.members = [];
  stream.upsertUsers.mockResolvedValue({});
  stream.generateUserToken.mockImplementation(({ user_id }: { user_id: string }) => `token-for-${user_id}`);
  stream.getOrCreateChannel.mockImplementation(async ({ data }: { data: { members: { user_id: string }[] } }) => {
    if (stream.members.length === 0) stream.members = data.members.map((m) => m.user_id);
    return { members: stream.members.map((user_id) => ({ user_id })) };
  });
  stream.updateChannel.mockImplementation(async (req: { add_members?: { user_id: string }[]; remove_members?: string[] }) => {
    stream.members = [
      ...stream.members.filter((m) => !req.remove_members?.includes(m)),
      ...(req.add_members ?? []).map((m) => m.user_id),
    ];
    return {};
  });
});

afterEach(() => {
  delete process.env.STREAM_API_KEY;
  delete process.env.STREAM_API_SECRET;
  vi.clearAllMocks();
});

async function setup() {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const ticket = await createTicket(customer.session, {
    title: "Card declined at checkout",
    description: "My card is declined but the bank says it is fine.",
  });
  return { customer, agent, ticket };
}

describe("live chat sessions", () => {
  it("is disabled when Stream keys are not configured", async () => {
    delete process.env.STREAM_API_KEY;
    const { customer, ticket } = await setup();
    expect(await getChatSession(customer.session, ticket.id)).toEqual({ status: "disabled" });
  });

  it("waits until an agent is assigned", async () => {
    const { customer, ticket } = await setup();
    expect(await getChatSession(customer.session, ticket.id)).toEqual({ status: "waiting" });
    expect(stream.generateUserToken).not.toHaveBeenCalled();
  });

  it("gives the customer and assigned agent a token for the ticket's channel", async () => {
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });

    const session = await getChatSession(customer.session, ticket.id);
    expect(session).toMatchObject({
      status: "ready",
      apiKey: "test-key",
      token: `token-for-${customer.session.sub}`,
      channel: { type: "messaging", id: `ticket-${ticket.id}` },
    });
    expect(stream.members.sort()).toEqual([customer.session.sub, agent.session.sub].sort());
    expect((await getChatSession(agent.session, ticket.id)).status).toBe("ready");
  });

  it("keeps other agents out of the chat", async () => {
    const { agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    const other = await createUser("agent");

    expect(await getChatSession(other.session, ticket.id)).toEqual({ status: "not_member", assignee: agent.session.name });
  });

  it("lets admins join and adds them to the channel", async () => {
    const { agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    const admin = await createUser("admin");

    expect((await getChatSession(admin.session, ticket.id)).status).toBe("ready");
    expect(stream.members).toContain(admin.session.sub);
  });

  it("never issues tokens for other customers' tickets", async () => {
    const { agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    const stranger = await createUser("customer");

    await expect(getChatSession(stranger.session, ticket.id)).rejects.toMatchObject({ status: 404 });
  });

  it("swaps the old agent out of the channel when the ticket is reassigned", async () => {
    const { customer, agent, ticket } = await setup();
    const second = await createUser("agent");
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    await getChatSession(customer.session, ticket.id);

    await updateTicket(agent.session, ticket.id, { assignedTo: second.session.sub });
    expect(stream.members.sort()).toEqual([customer.session.sub, second.session.sub].sort());
  });

  it("still saves the assignment if Stream is down", async () => {
    const { agent, ticket } = await setup();
    stream.getOrCreateChannel.mockRejectedValue(new Error("Stream unavailable"));
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const updated = await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    expect(updated.assignedTo?.id).toBe(agent.session.sub);
  });
});
