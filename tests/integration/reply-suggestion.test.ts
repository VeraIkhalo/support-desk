import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { draftReply, triageTicket } from "@/lib/services/ai.service";
import { createTicket } from "@/lib/services/ticket.service";
import { addComment } from "@/lib/services/comment.service";
import { suggestReply } from "@/lib/services/reply-suggestion.service";
import { RATE_LIMITS } from "@/lib/services/rate-limit.service";

vi.mock("@/lib/services/ai.service", () => ({
  triageTicket: vi.fn(),
  draftReply: vi.fn(),
  isAiConfigured: () => process.env.AI_API_KEY !== undefined,
}));

setupTestDb();

beforeEach(() => {
  process.env.AI_API_KEY = "test";
  vi.mocked(triageTicket).mockResolvedValue(null);
  vi.mocked(draftReply).mockResolvedValue("Hi Casey, thanks for the details. Alex");
});

afterEach(() => {
  delete process.env.AI_API_KEY;
});

async function setup() {
  const customer = await createUser("customer");
  const agent = await createUser("agent");
  const ticket = await createTicket(customer.session, {
    title: "Charged twice",
    description: "I see two charges for the same order.",
  });
  return { customer, agent, ticket };
}

describe("suggested replies", () => {
  it("drafts a reply using the ticket and its conversation, including internal notes", async () => {
    const { customer, agent, ticket } = await setup();
    await addComment(customer.session, ticket.id, { body: "Order #1234", internal: false });
    await addComment(agent.session, ticket.id, { body: "Duplicate charge confirmed", internal: true });

    expect(await suggestReply(agent.session, ticket.id)).toEqual({ draft: "Hi Casey, thanks for the details. Alex" });

    const sent = vi.mocked(draftReply).mock.calls[0][0];
    expect(sent.ticket.title).toBe("Charged twice");
    expect(sent.agentName).toBe(agent.session.name);
    expect(sent.messages).toEqual([
      { author: customer.session.name, role: "customer", internal: false, text: "Order #1234" },
      { author: agent.session.name, role: "staff", internal: true, text: "Duplicate charge confirmed" },
    ]);
  });

  it("is only available to staff", async () => {
    const { customer, ticket } = await setup();
    await expect(suggestReply(customer.session, ticket.id)).rejects.toMatchObject({ status: 403 });
  });

  it("returns 503 when the AI provider fails or is not configured", async () => {
    const { agent, ticket } = await setup();
    vi.mocked(draftReply).mockResolvedValue(null);
    await expect(suggestReply(agent.session, ticket.id)).rejects.toMatchObject({ status: 503 });

    delete process.env.AI_API_KEY;
    await expect(suggestReply(agent.session, ticket.id)).rejects.toMatchObject({ status: 503 });
  });

  it("rate-limits each agent separately", async () => {
    const { agent, ticket } = await setup();
    const other = await createUser("agent");
    for (let i = 0; i < RATE_LIMITS.suggestReply.limit; i++) await suggestReply(agent.session, ticket.id);

    await expect(suggestReply(agent.session, ticket.id)).rejects.toMatchObject({ status: 429 });
    await expect(suggestReply(other.session, ticket.id)).resolves.toBeDefined();
  });
});

describe("suggested replies with chat", () => {
  it("includes recent chat messages in time order with the comments", async () => {
    const { updateTicket } = await import("@/lib/services/ticket.service");
    const { sendChatMessage } = await import("@/lib/services/chat.service");
    const { customer, agent, ticket } = await setup();
    await updateTicket(agent.session, ticket.id, { assignedTo: agent.session.sub });
    await addComment(customer.session, ticket.id, { body: "Order #1234", internal: false });
    await sendChatMessage(customer.session, ticket.id, { body: "Are you there?" });

    await suggestReply(agent.session, ticket.id);
    const sent = vi.mocked(draftReply).mock.calls.at(-1)![0];
    expect(sent.messages.map((m) => m.text)).toEqual(["Order #1234", "Are you there?"]);
  });
});
