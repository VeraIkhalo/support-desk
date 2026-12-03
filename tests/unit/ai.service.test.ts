import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();

vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create } };
  },
}));

function reply(content: string | null) {
  return { choices: [{ message: { content } }] };
}

async function loadService() {
  vi.resetModules();
  return import("@/lib/services/ai.service");
}

describe("triageTicket", () => {
  beforeEach(() => {
    create.mockReset();
    process.env.AI_API_KEY = "test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("returns the parsed triage result", async () => {
    create.mockResolvedValue(
      reply(JSON.stringify({ category: "billing", urgency: "high", summary: "Customer was double charged." })),
    );
    const { triageTicket } = await loadService();
    expect(await triageTicket("Charged twice", "Please refund")).toEqual({
      category: "billing",
      urgency: "high",
      summary: "Customer was double charged.",
    });
  });

  it("handles JSON wrapped in code fences", async () => {
    create.mockResolvedValue(reply('```json\n{"category":"technical","urgency":"low","summary":"Minor glitch."}\n```'));
    const { triageTicket } = await loadService();
    expect((await triageTicket("Glitch", "Small UI issue"))?.category).toBe("technical");
  });

  it("falls back to safe values for unknown category or urgency", async () => {
    create.mockResolvedValue(reply(JSON.stringify({ category: "shipping", urgency: "critical", summary: "Late parcel." })));
    const { triageTicket } = await loadService();
    expect(await triageTicket("Late", "Where is my parcel")).toMatchObject({ category: "general", urgency: "medium" });
  });

  it("returns null when the provider errors or times out", async () => {
    create.mockRejectedValue(new Error("Request timed out"));
    const { triageTicket } = await loadService();
    expect(await triageTicket("Title", "Description text")).toBeNull();
  });

  it("returns null for malformed output", async () => {
    create.mockResolvedValue(reply("I think this is a billing issue"));
    const { triageTicket } = await loadService();
    expect(await triageTicket("Title", "Description text")).toBeNull();
  });

  it("skips the call entirely when no API key is configured", async () => {
    delete process.env.AI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { triageTicket } = await loadService();
    expect(await triageTicket("Title", "Description text")).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("reply drafts", () => {
  const input = {
    agentName: "Alex Agent",
    customerName: "Casey",
    ticket: { title: "Refund request", description: "I was charged twice.", category: "billing", status: "open" },
    messages: [
      { author: "Casey", role: "customer" as const, internal: false, text: "Any update?" },
      { author: "Alex Agent", role: "staff" as const, internal: true, text: "Refund approved in Stripe" },
    ],
  };

  beforeEach(() => {
    create.mockReset();
    process.env.AI_API_KEY = "test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("labels internal notes so the model can use them without quoting them", async () => {
    const { buildDraftPrompt } = await loadService();
    const prompt = buildDraftPrompt(input);
    expect(prompt).toContain("[CUSTOMER] Casey: Any update?");
    expect(prompt).toContain("[INTERNAL NOTE] Alex Agent: Refund approved in Stripe");
    expect(prompt).toContain("I was charged twice.");
  });

  it("only sends the most recent messages", async () => {
    const { buildDraftPrompt } = await loadService();
    const many = Array.from({ length: 20 }, (_, i) => ({ author: "C", role: "customer" as const, internal: false, text: `msg ${i}` }));
    const prompt = buildDraftPrompt({ ...input, messages: many });
    expect(prompt).not.toContain("msg 7");
    expect(prompt).toContain("msg 8");
    expect(prompt).toContain("msg 19");
  });

  it("returns the trimmed draft", async () => {
    create.mockResolvedValue(reply("  Hi Casey, your refund is on its way. Alex  "));
    const { draftReply } = await loadService();
    expect(await draftReply(input)).toBe("Hi Casey, your refund is on its way. Alex");
  });

  it("returns null when the provider fails", async () => {
    create.mockRejectedValue(new Error("timeout"));
    const { draftReply } = await loadService();
    expect(await draftReply(input)).toBeNull();
  });
});
