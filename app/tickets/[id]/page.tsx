"use client";
import Link from "next/link";
import { use } from "react";
import { useTicket } from "@/lib/hooks/use-tickets";
import { useMe } from "@/lib/hooks/use-users";
import { isStaff as isStaffRole } from "@/lib/constants";
import { CategoryBadge, PriorityBadge, StatusBadge } from "@/components/tickets/Badges";
import AiSummary from "@/components/tickets/AiSummary";
import StatusSelect from "@/components/tickets/StatusSelect";
import AssigneeSelect from "@/components/tickets/AssigneeSelect";
import CommentThread from "@/components/tickets/CommentThread";
import LiveChat from "@/components/tickets/LiveChat";
import ActivityTimeline from "@/components/tickets/ActivityTimeline";
import SlaBadge from "@/components/tickets/SlaBadge";
import LoadingState from "@/components/states/LoadingState";
import ErrorState from "@/components/states/ErrorState";
import { formatDate } from "@/lib/format";

export default function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: ticket, isPending, isError, error, refetch } = useTicket(id);
  const me = useMe();
  const isStaff = isStaffRole(me.data?.role);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={isStaff ? "/agent" : "/tickets"} className="btn btn-ghost btn-sm -ml-2">← Back</Link>

      {isPending ? (
        <LoadingState rows={1} />
      ) : isError ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : (
        <>
          <article className="card bg-base-100 shadow-sm">
            <div className="card-body gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="text-xl font-bold sm:text-2xl">{ticket.title}</h1>
                {isStaff ? <StatusSelect id={ticket.id} status={ticket.status} /> : <StatusBadge status={ticket.status} />}
              </div>

              <div className="flex flex-wrap gap-2">
                <PriorityBadge priority={ticket.priority} />
                <CategoryBadge category={ticket.category} />
                {isStaff && <SlaBadge ticket={ticket} showMet />}
              </div>

              <AiSummary ticket={ticket} />

              <div className="whitespace-pre-wrap break-words leading-relaxed">{ticket.description}</div>

              <div className="divider my-0" />
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div><dt className="opacity-60">Opened by</dt><dd>{ticket.createdBy?.name || "—"} <span className="opacity-60">{ticket.createdBy?.email}</span>{ticket.source === "email" && <span className="badge badge-ghost badge-xs ml-2">via email</span>}</dd></div>
                <div>
                  <dt className="mb-1 opacity-60">Assigned to</dt>
                  <dd>{isStaff ? <AssigneeSelect ticketId={ticket.id} assignee={ticket.assignedTo} /> : ticket.assignedTo?.name || "Unassigned"}</dd>
                </div>
                <div><dt className="opacity-60">Created</dt><dd>{formatDate(ticket.createdAt)}</dd></div>
                <div><dt className="opacity-60">Last updated</dt><dd>{formatDate(ticket.updatedAt)}</dd></div>
              </dl>
            </div>
          </article>
          {me.data && <LiveChat key={ticket.assignedTo?.id ?? "none"} ticketId={ticket.id} currentUserId={me.data.id} />}
          {me.data && (
            <CommentThread ticketId={ticket.id} isStaff={isStaff} isResolved={ticket.status === "resolved"} />
          )}
          {isStaff && <ActivityTimeline ticketId={ticket.id} />}
        </>
      )}
    </div>
  );
}
