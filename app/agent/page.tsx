"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTickets, type TicketFilters } from "@/lib/hooks/use-tickets";
import { STATUS_LABELS, TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority, type TicketStatus } from "@/lib/constants";
import { CategoryBadge, PriorityBadge } from "@/components/tickets/Badges";
import StatusSelect from "@/components/tickets/StatusSelect";
import SlaBadge from "@/components/tickets/SlaBadge";
import LoadingState from "@/components/states/LoadingState";
import EmptyState from "@/components/states/EmptyState";
import ErrorState from "@/components/states/ErrorState";
import Pagination from "@/components/tickets/Pagination";
import { timeAgo } from "@/lib/format";

export default function AgentDashboardPage() {
  return (
    <Suspense fallback={<LoadingState rows={4} />}>
      <AgentDashboard />
    </Suspense>
  );
}

function initialStatus(value: string | null): TicketStatus | "" {
  return TICKET_STATUSES.includes(value as TicketStatus) ? (value as TicketStatus) : "";
}

function AgentDashboard() {
  const params = useSearchParams();
  const [filters, setFilters] = useState<TicketFilters>(() => ({
    status: initialStatus(params.get("status")),
    priority: "",
    assignee: "",
    sla: params.get("sla") === "breached" ? "breached" : params.get("sla") === "at_risk" ? "at_risk" : "",
    page: 1,
  }));
  const { data, isPending, isError, error, refetch, isFetching } = useTickets(filters);
  const hasFilters = Boolean(filters.status || filters.priority || filters.assignee || filters.sla);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">All tickets</h1>
          <p className="text-sm opacity-70">
            {data ? `${data.total} ticket${data.total === 1 ? "" : "s"}${hasFilters ? " matching filters" : ""}` : " "}
            {isFetching && !isPending && <span className="loading loading-dots loading-xs ml-2 align-middle" />}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by status"
            className="select select-sm w-40"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as TicketStatus | "", page: 1 }))}
          >
            <option value="">All statuses</option>
            {TICKET_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
          <select
            aria-label="Filter by priority"
            className="select select-sm w-40"
            value={filters.priority}
            onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value as TicketPriority | "", page: 1 }))}
          >
            <option value="">All priorities</option>
            {TICKET_PRIORITIES.map((p) => <option key={p} value={p} className="capitalize">{p}</option>)}
          </select>
          <select
            aria-label="Filter by assignee"
            className="select select-sm w-40"
            value={filters.assignee}
            onChange={(e) => setFilters((f) => ({ ...f, assignee: e.target.value as TicketFilters["assignee"], page: 1 }))}
          >
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
          </select>
          <select
            aria-label="Filter by SLA"
            className="select select-sm w-40"
            value={filters.sla}
            onChange={(e) => setFilters((f) => ({ ...f, sla: e.target.value as TicketFilters["sla"], page: 1 }))}
          >
            <option value="">Any SLA</option>
            <option value="at_risk">SLA at risk</option>
            <option value="breached">SLA breached</option>
          </select>
          {hasFilters && (
            <button className="btn btn-ghost btn-sm" onClick={() => setFilters({ status: "", priority: "", assignee: "", sla: "", page: 1 })}>Clear</button>
          )}
        </div>
      </div>

      {isPending ? (
        <LoadingState rows={4} />
      ) : isError ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : data.tickets.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No tickets match these filters" : "No tickets yet"}
          message={hasFilters ? "Try different filters." : "New customer tickets will appear here."}
        />
      ) : (
        <>
          <div className="hidden overflow-x-auto rounded-box bg-base-100 shadow-sm md:block">
            <table className="table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Customer</th>
                  <th>Assignee</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th className="text-right">Created</th>
                </tr>
              </thead>
              <tbody>
                {data.tickets.map((t) => (
                  <tr key={t.id} className="hover:bg-base-200/50">
                    <td className="max-w-md">
                      <Link href={`/tickets/${t.id}`} className="link-hover font-medium">{t.title}</Link>
                      {t.aiSummary && <div className="line-clamp-1 text-xs opacity-60">{t.aiSummary}</div>}
                      <div className="mt-1"><CategoryBadge category={t.category} /></div>
                    </td>
                    <td className="text-sm">
                      <div>{t.createdBy?.name}</div>
                      <div className="text-xs opacity-60">{t.createdBy?.email}</div>
                    </td>
                    <td className="text-sm">{t.assignedTo?.name ?? <span className="opacity-50">Unassigned</span>}</td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <PriorityBadge priority={t.priority} />
                        {t.status !== "resolved" && <SlaBadge ticket={t} />}
                      </div>
                    </td>
                    <td><StatusSelect id={t.id} status={t.status} size="xs" /></td>
                    <td className="whitespace-nowrap text-right text-xs opacity-70">{timeAgo(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:hidden">
            {data.tickets.map((t) => (
              <div key={t.id} className="card bg-base-100 shadow-sm">
                <div className="card-body gap-2 p-4">
                  <Link href={`/tickets/${t.id}`} className="font-semibold">{t.title}</Link>
                  {t.aiSummary && <p className="text-sm opacity-70">{t.aiSummary}</p>}
                  <div className="flex flex-wrap gap-2">
                    <PriorityBadge priority={t.priority} />
                    <CategoryBadge category={t.category} />
                    {t.status !== "resolved" && <SlaBadge ticket={t} />}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs opacity-80">
                    <span>{t.createdBy?.name} · {timeAgo(t.createdAt)} · {t.assignedTo?.name ?? "Unassigned"}</span>
                    <StatusSelect id={t.id} status={t.status} size="xs" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onChange={(p) => setFilters((f) => ({ ...f, page: p }))}
          />
        </>
      )}
    </div>
  );
}
