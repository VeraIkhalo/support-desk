import type { TicketDTO } from "@/lib/types";

export default function AiSummary({ ticket, compact = false }: { ticket: TicketDTO; compact?: boolean }) {
  if (ticket.aiStatus === "completed" && ticket.aiSummary) {
    return (
      <p className={`flex items-start gap-2 ${compact ? "text-sm" : "rounded-box bg-primary/5 p-3 text-sm"}`}>
        <span className="badge badge-primary badge-xs mt-0.5 shrink-0">AI</span>
        <span className="opacity-80">{ticket.aiSummary}</span>
      </p>
    );
  }
  if (compact) return null;
  return (
    <p className="rounded-box bg-base-200 p-3 text-sm opacity-70">
      {ticket.aiStatus === "pending" ? "AI triage in progress…" : "AI triage unavailable for this ticket."}
    </p>
  );
}
