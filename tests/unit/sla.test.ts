import { describe, expect, it } from "vitest";
import { SLA_TARGET_MS, slaDeadlines, slaRemainingMs, slaState } from "@/lib/sla";

const HOUR = 60 * 60 * 1000;
const created = new Date("2026-05-01T09:00:00Z");
const at = (hours: number) => new Date(created.getTime() + hours * HOUR);

function ticket(priority: "low" | "medium" | "high", answered: { firstResponseAt?: Date; resolvedAt?: Date } = {}) {
  return { ...slaDeadlines(created, priority), firstResponseAt: answered.firstResponseAt ?? null, resolvedAt: answered.resolvedAt ?? null };
}

describe("SLA targets", () => {
  it("uses 1h for high, 8h for medium and 24h for low", () => {
    expect(SLA_TARGET_MS).toEqual({ high: HOUR, medium: 8 * HOUR, low: 24 * HOUR });
    expect(slaDeadlines(created, "high").slaDueAt).toEqual(at(1));
    expect(slaDeadlines(created, "medium").slaDueAt).toEqual(at(8));
    expect(slaDeadlines(created, "low").slaDueAt).toEqual(at(24));
  });

  it("flags at risk once 75% of the time is used", () => {
    expect(slaDeadlines(created, "medium").slaAtRiskAt).toEqual(at(6));
  });
});

describe("slaState", () => {
  it("moves from on track to at risk to breached while nobody answers", () => {
    const t = ticket("high");
    expect(slaState(t, at(0.5))).toBe("on_track");
    expect(slaState(t, at(0.8))).toBe("at_risk");
    expect(slaState(t, at(1))).toBe("breached");
    expect(slaState(t, at(30))).toBe("breached");
  });

  it("is met when the first reply lands in time, however late it is now", () => {
    expect(slaState(ticket("medium", { firstResponseAt: at(7.9) }), at(100))).toBe("met");
  });

  it("stays breached when the first reply was late", () => {
    expect(slaState(ticket("high", { firstResponseAt: at(2) }), at(3))).toBe("breached");
  });

  it("counts resolving without a reply as answering", () => {
    expect(slaState(ticket("low", { resolvedAt: at(5) }), at(50))).toBe("met");
  });

  it("returns null for tickets without deadlines", () => {
    expect(slaState({ slaDueAt: null, slaAtRiskAt: null, firstResponseAt: null, resolvedAt: null })).toBeNull();
  });

  it("reports time remaining, negative once overdue", () => {
    expect(slaRemainingMs(ticket("high"), at(0.25))).toBe(0.75 * HOUR);
    expect(slaRemainingMs(ticket("high"), at(3))).toBe(-2 * HOUR);
  });
});
