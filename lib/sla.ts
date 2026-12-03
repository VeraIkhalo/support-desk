import type { TicketPriority } from "./constants";

const HOUR = 60 * 60 * 1000;

export const SLA_TARGET_MS: Record<TicketPriority, number> = {
  high: 1 * HOUR,
  medium: 8 * HOUR,
  low: 24 * HOUR,
};

export const SLA_AT_RISK_SHARE = 0.75;

export const SLA_STATES = ["on_track", "at_risk", "breached", "met"] as const;
export type SlaState = (typeof SLA_STATES)[number];

export const SLA_LABELS: Record<SlaState, string> = {
  on_track: "On track",
  at_risk: "At risk",
  breached: "Breached",
  met: "Met",
};

export interface SlaDeadlines {
  slaDueAt: Date;
  slaAtRiskAt: Date;
}

export function slaDeadlines(createdAt: Date, priority: TicketPriority): SlaDeadlines {
  const target = SLA_TARGET_MS[priority];
  return {
    slaDueAt: new Date(createdAt.getTime() + target),
    slaAtRiskAt: new Date(createdAt.getTime() + target * SLA_AT_RISK_SHARE),
  };
}

export interface SlaInput {
  slaDueAt: string | Date | null;
  slaAtRiskAt: string | Date | null;
  firstResponseAt: string | Date | null;
  resolvedAt: string | Date | null;
}

function time(value: string | Date | null): number | null {
  return value === null ? null : new Date(value).getTime();
}

export function slaState(ticket: SlaInput, now: Date = new Date()): SlaState | null {
  const due = time(ticket.slaDueAt);
  if (due === null) return null;
  const answeredAt = time(ticket.firstResponseAt) ?? time(ticket.resolvedAt);
  if (answeredAt !== null) return answeredAt <= due ? "met" : "breached";

  const current = now.getTime();
  if (current >= due) return "breached";
  const atRisk = time(ticket.slaAtRiskAt) ?? due;
  return current >= atRisk ? "at_risk" : "on_track";
}

export function slaRemainingMs(ticket: SlaInput, now: Date = new Date()): number | null {
  const due = time(ticket.slaDueAt);
  return due === null ? null : due - now.getTime();
}
