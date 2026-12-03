import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { triageTicket } from "@/lib/services/ai.service";
import { createTicket, getTicket, updateTicket } from "@/lib/services/ticket.service";
import { authorizeChatChannel, getChat, sendChatMessage } from "@/lib/services/chat.service";
import { listNotifications } from "@/lib/services/notification.service";
import { RATE_LIMITS } from "@/lib/services/rate-limit.service";

const pusher = vi.hoisted(() => ({
  trigger: vi.fn(),
  authorizeChannel: vi.fn(),
}));

vi.mock("pusher", () => ({
  default: class {
    trigger = pusher.trigger;
    authorizeChannel = pusher.authorizeChannel;
  },
}));
vi.mock("@/lib/services/ai.service", () => ({ triageTicket: vi.fn() }));

setupTestDb();

function configurePusher() {
  process.env.PUSHER_APP_ID = "1";
  process.env.PUSHER_KEY = "test-key";
  process.env.PUSHER_SECRET = "test-secret";
  process.env.PUSHER_CLUSTER = "eu";
}

beforeEach(() => {
  vi.mocked(triageTicket).mockResolvedValue(null);
  pusher.trigger.mockResolvedValue({});
  pusher.authorizeChannel.mockImplementation((socketId: string, channel: string) => ({ auth: `key:${socketId}:${channel}` }));
});

afterEach(() => {
  for (const k of ["PUSHER_APP_ID", "PUSHER_KEY", "PUSHER_SECRET", "PUSHER_CLUSTER"]) delete process.env[k];
  vi.clearAllMocks();
});

async function setup({ assign = true } = {}) {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const ticket = await createTicket(customer.session, {
    title: "Card declined at checkout",
    description: "My card is declined but the bank says it is fine.",
  });
  if (assign) await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
  return { customer, agent, ticket };
}

describe("chat access", () => {
  it("waits until an agent is assigned", async () => {
    const { customer, ticket } = await setup({ assign: false });
    expect(await getChat(customer.session, ticket.id)).toEqual({ status: "waiting" });
    await expect(sendChatMessage(customer.session, ticket.id, { body: "Hello?" })).rejects.toMatchObject({ status: 409 });
  });

  it("is open to the customer, the assigned agent and admins", async () => {
    const { customer, agent, ticket } = await setup();
    const admin = await createUser("admin");
    for (const user of [customer, agent, admin]) {
      expect((await getChat(user.session, ticket.id)).status).toBe("ready");
    }
  });

  it("keeps other agents out and hides other customers' tickets", async () => {
    const { agent, ticket } = await setup();
    const otherAgent = await createUser("agent");
    const stranger = await createUser("customer");

    expect(await getChat(otherAgent.session, ticket.id)).toEqual({ status: "not_member", assignee: agent.session.name });
    await expect(sendChatMessage(otherAgent.session, ticket.id, { body: "Hi" })).rejects.toMatchObject({ status: 403 });
    await expect(getChat(stranger.session, ticket.id)).rejects.toMatchObject({ status: 404 });
  });

  it("moves access to the new agent when the ticket is reassigned", async () => {
    const { agent, ticket } = await setup();
    const second = await createUser("agent");
    await updateTicket(agent.session, ticket.id, { assignedTo: second.session.sub });

    expect((await getChat(second.session, ticket.id)).status).toBe("ready");
    expect((await getChat(agent.session, ticket.id)).status).toBe("not_member");
  });
});

describe("chat messages", () => {
  it("stores messages in order and returns them to both sides", async () => {
    const { customer, agent, ticket } = await setup();
    await sendChatMessage(customer.session, ticket.id, { body: "Is it fixed?" });
    await sendChatMessage(agent.session, ticket.id, { body: "Yes, try again now." });

    const chat = await getChat(customer.session, ticket.id);
    expect(chat.status === "ready" && chat.messages.map((m) => [m.author?.name, m.body])).toEqual([
      [customer.session.name, "Is it fixed?"],
      [agent.session.name, "Yes, try again now."],
    ]);
  });

  it("counts the agent's first chat message as the first response", async () => {
    const { customer, agent, ticket } = await setup();
    await sendChatMessage(customer.session, ticket.id, { body: "Hello" });
    expect((await getTicket(agent.session, ticket.id)).firstResponseAt).toBeNull();
    await sendChatMessage(agent.session, ticket.id, { body: "Hi there" });
    expect((await getTicket(agent.session, ticket.id)).firstResponseAt).not.toBeNull();
  });

  it("notifies the other side, grouping unread chat messages", async () => {
    const { customer, agent, ticket } = await setup();
    await sendChatMessage(agent.session, ticket.id, { body: "First" });
    await sendChatMessage(agent.session, ticket.id, { body: "Second" });

    const inbox = await listNotifications(customer.session);
    const chatNote = inbox.notifications.filter((n) => n.type === "chat_message");
    expect(chatNote).toHaveLength(1);
    expect(chatNote[0]).toMatchObject({ count: 2, message: `${agent.session.name} in chat on "Card declined at checkout": Second` });
    expect((await listNotifications(agent.session)).notifications.some((n) => n.type === "chat_message")).toBe(false);
  });

  it("limits how fast one person can send", async () => {
    const { customer, ticket } = await setup();
    for (let i = 0; i < RATE_LIMITS.chatMessage.limit; i++) await sendChatMessage(customer.session, ticket.id, { body: `m${i}` });
    await expect(sendChatMessage(customer.session, ticket.id, { body: "one more" })).rejects.toMatchObject({ status: 429 });
  });
});

describe("real-time delivery", () => {
  it("works without Pusher, telling the browser to fall back to refreshing", async () => {
    const { customer, ticket } = await setup();
    const chat = await getChat(customer.session, ticket.id);
    expect(chat.status === "ready" && chat.realtime).toBeNull();
    await sendChatMessage(customer.session, ticket.id, { body: "Hello" });
    expect(pusher.trigger).not.toHaveBeenCalled();
  });

  it("publishes new messages and reassignments to the ticket's private channel", async () => {
    configurePusher();
    const { customer, agent, ticket } = await setup();
    const chat = await getChat(customer.session, ticket.id);
    expect(chat.status === "ready" && chat.realtime).toEqual({ key: "test-key", cluster: "eu", channel: `private-ticket-${ticket.id}` });

    const sent = await sendChatMessage(customer.session, ticket.id, { body: "Hello" });
    expect(pusher.trigger).toHaveBeenCalledWith(`private-ticket-${ticket.id}`, "message", sent);

    const second = await createUser("agent");
    await updateTicket(agent.session, ticket.id, { assignedTo: second.session.sub });
    expect(pusher.trigger).toHaveBeenCalledWith(`private-ticket-${ticket.id}`, "access-changed", {});
  });

  it("still saves the message if Pusher is down", async () => {
    configurePusher();
    pusher.trigger.mockRejectedValue(new Error("Pusher unavailable"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { customer, ticket } = await setup();

    await sendChatMessage(customer.session, ticket.id, { body: "Still there?" });
    const chat = await getChat(customer.session, ticket.id);
    expect(chat.status === "ready" && chat.messages).toHaveLength(1);
  });

  it("only authorizes subscriptions for people allowed in the chat", async () => {
    configurePusher();
    const { customer, ticket } = await setup();
    const otherAgent = await createUser("agent");
    const channelName = `private-ticket-${ticket.id}`;

    expect(await authorizeChatChannel(customer.session, { socketId: "123.456", channelName })).toEqual({
      auth: `key:123.456:${channelName}`,
    });
    await expect(authorizeChatChannel(otherAgent.session, { socketId: "123.456", channelName })).rejects.toMatchObject({ status: 403 });
  });
});
