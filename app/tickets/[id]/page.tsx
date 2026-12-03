"use client";
import Link from "next/link";
import { use } from "react";
import { useTicket } from "@/lib/hooks/use-tickets";
import { CategoryBadge, PriorityBadge, StatusBadge } from "@/components/tickets/Badges";
import AiSummary from "@/components/tickets/AiSummary";
import StatusSelect from "@/components/tickets/StatusSelect";
import CommentThread from "@/components/tickets/CommentThread";
import LoadingState from "@/components/states/LoadingState";
import ErrorState from "@/components/states/ErrorState";
import { formatDate } from "@/lib/format";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { UserDTO } from "@/lib/types";

export default function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: ticket, isPending, isError, error, refetch } = useTicket(id);
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<{ user: UserDTO }>("/api/auth/me").then((r) => r.user) });
  const isAgent = me.data?.role === "agent";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={isAgent ? "/agent" : "/tickets"} className="btn btn-ghost btn-sm -ml-2">← Back</Link>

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
                {isAgent ? <StatusSelect id={ticket.id} status={ticket.status} /> : <StatusBadge status={ticket.status} />}
              </div>

              <div className="flex flex-wrap gap-2">
                <PriorityBadge priority={ticket.priority} />
                <CategoryBadge category={ticket.category} />
              </div>

              <AiSummary ticket={ticket} />

              <div className="whitespace-pre-wrap break-words leading-relaxed">{ticket.description}</div>

              <div className="divider my-0" />
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div><dt className="opacity-60">Opened by</dt><dd>{ticket.createdBy?.name || "—"} <span className="opacity-60">{ticket.createdBy?.email}</span></dd></div>
                <div><dt className="opacity-60">Assigned to</dt><dd>{ticket.assignedTo?.name || "Unassigned"}</dd></div>
                <div><dt className="opacity-60">Created</dt><dd>{formatDate(ticket.createdAt)}</dd></div>
                <div><dt className="opacity-60">Last updated</dt><dd>{formatDate(ticket.updatedAt)}</dd></div>
              </dl>
            </div>
          </article>
          {me.data && (
            <CommentThread ticketId={ticket.id} isAgent={isAgent} isResolved={ticket.status === "resolved"} />
          )}
        </>
      )}
    </div>
  );
}
