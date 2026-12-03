import { CATEGORY_LABELS, STATUS_LABELS, type TicketCategory, type TicketPriority, type TicketStatus } from "@/lib/constants";

const statusClass: Record<TicketStatus, string> = {
  open: "badge-info",
  in_progress: "badge-warning",
  resolved: "badge-success",
};
const priorityClass: Record<TicketPriority, string> = {
  low: "badge-ghost",
  medium: "badge-accent badge-outline",
  high: "badge-error",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`badge badge-sm ${statusClass[status]}`}>{STATUS_LABELS[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <span className={`badge badge-sm ${priorityClass[priority]}`}>{priority} priority</span>;
}

export function CategoryBadge({ category }: { category: TicketCategory | null }) {
  if (!category) return null;
  return <span className="badge badge-sm badge-neutral badge-outline">{CATEGORY_LABELS[category]}</span>;
}
