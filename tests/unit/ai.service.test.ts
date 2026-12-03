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
