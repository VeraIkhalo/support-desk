import Link from "next/link";
import type { TicketDTO } from "@/lib/types";
import { CategoryBadge, PriorityBadge, StatusBadge } from "./Badges";
import AiSummary from "./AiSummary";
import { timeAgo } from "@/lib/format";

export default function TicketCard({ ticket }: { ticket: TicketDTO }) {
  return (
    <Link href={`/tickets/${ticket.id}`} className="card bg-base-100 shadow-sm transition hover:shadow-md">
      <div className="card-body gap-2 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="font-semibold">{ticket.title}</h3>
          <StatusBadge status={ticket.status} />
        </div>
        <AiSummary ticket={ticket} compact />
        <div className="flex flex-wrap items-center gap-2 text-xs opacity-80">
          <PriorityBadge priority={ticket.priority} />
          <CategoryBadge category={ticket.category} />
          <span className="ml-auto opacity-70">{timeAgo(ticket.createdAt)}</span>
        </div>
      </div>
    </Link>
  );
}
