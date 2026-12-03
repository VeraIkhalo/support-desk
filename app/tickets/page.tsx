"use client";
import { useState } from "react";
import { useTickets } from "@/lib/hooks/use-tickets";
import NewTicketForm from "@/components/tickets/NewTicketForm";
import TicketCard from "@/components/tickets/TicketCard";
import LoadingState from "@/components/states/LoadingState";
import EmptyState from "@/components/states/EmptyState";
import ErrorState from "@/components/states/ErrorState";
import Pagination from "@/components/tickets/Pagination";

export default function MyTicketsPage() {
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const { data, isPending, isError, error, refetch, isFetching } = useTickets({ page });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section className="order-2 space-y-4 lg:order-1">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">My tickets</h1>
            <p className="text-sm opacity-70">
              {data ? `${data.total} ticket${data.total === 1 ? "" : "s"}` : " "}
              {isFetching && !isPending && <span className="loading loading-dots loading-xs ml-2 align-middle" />}
            </p>
          </div>
          <button className="btn btn-primary btn-sm lg:hidden" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "Close" : "New ticket"}
          </button>
        </div>

        {isPending ? (
          <LoadingState />
        ) : isError ? (
          <ErrorState message={error.message} onRetry={() => refetch()} />
        ) : data.tickets.length === 0 ? (
          <EmptyState title="No tickets yet" message="When you open a ticket, it will show up here with its status and an AI summary." />
        ) : (
          <>
            <div className="grid gap-3">
              {data.tickets.map((t) => (
                <TicketCard key={t.id} ticket={t} />
              ))}
            </div>
            <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        )}
      </section>

      <aside className={`order-1 lg:order-2 lg:block ${showForm ? "block" : "hidden"}`}>
        <div className="lg:sticky lg:top-6">
          <NewTicketForm onCreated={() => { setPage(1); setShowForm(false); }} />
        </div>
      </aside>
    </div>
  );
}
