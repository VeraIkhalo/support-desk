"use client";
import { STATUS_LABELS, TICKET_STATUSES, type TicketStatus } from "@/lib/constants";
import { useUpdateTicketStatus } from "@/lib/hooks/use-tickets";

export default function StatusSelect({ id, status, size = "sm" }: { id: string; status: TicketStatus; size?: "xs" | "sm" | "md" }) {
  const update = useUpdateTicketStatus();
  const sizeClass = size === "xs" ? "select-xs" : size === "sm" ? "select-sm" : "";
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Change status"
        className={`select ${sizeClass} w-36`}
        value={update.isPending ? update.variables?.status : status}
        disabled={update.isPending}
        onChange={(e) => update.mutate({ id, status: e.target.value as TicketStatus })}
        onClick={(e) => e.stopPropagation()}
      >
        {TICKET_STATUSES.map((s) => (
          <option key={s} value={s}>{STATUS_LABELS[s]}</option>
        ))}
      </select>
      {update.isPending && <span className="loading loading-spinner loading-xs" />}
      {update.isError && <span className="text-xs text-error" title={update.error.message}>Failed</span>}
    </div>
  );
}
