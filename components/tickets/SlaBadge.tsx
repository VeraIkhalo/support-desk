"use client";
import { useEffect, useState } from "react";
import { SLA_LABELS, slaRemainingMs, slaState, type SlaState } from "@/lib/sla";
import { formatDuration } from "@/lib/format";
import type { TicketDTO } from "@/lib/types";

const style: Record<SlaState, { className: string; icon: string }> = {
  on_track: { className: "badge-success badge-soft", icon: "●" },
  at_risk: { className: "badge-warning", icon: "▲" },
  breached: { className: "badge-error", icon: "✕" },
  met: { className: "badge-ghost", icon: "✓" },
};

function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function SlaBadge({ ticket, showMet = false }: { ticket: TicketDTO; showMet?: boolean }) {
  const now = useNow();
  const state = slaState(ticket, now);
  if (!state || (state === "met" && !showMet)) return null;

  const remaining = slaRemainingMs(ticket, now) ?? 0;
  const answered = Boolean(ticket.firstResponseAt || ticket.resolvedAt);
  const detail =
    state === "on_track" || state === "at_risk"
      ? `${formatDuration(remaining)} left`
      : state === "breached" && !answered
        ? `${formatDuration(-remaining)} over`
        : state === "breached"
          ? "answered late"
          : "answered in time";

  return (
    <span
      className={`badge badge-sm gap-1 whitespace-nowrap ${style[state].className}`}
      title={`First response SLA: ${SLA_LABELS[state]} (${detail})`}
    >
      <span aria-hidden="true">{style[state].icon}</span>
      SLA {SLA_LABELS[state].toLowerCase()}
      <span className="opacity-80">· {detail}</span>
    </span>
  );
}
