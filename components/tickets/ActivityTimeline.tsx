"use client";
import { useTicketEvents } from "@/lib/hooks/use-tickets";
import { formatDate } from "@/lib/format";
import ErrorState from "@/components/states/ErrorState";
import type { TicketEventDTO } from "@/lib/types";

const dotClass: Record<TicketEventDTO["type"], string> = {
  created: "bg-info",
  assigned: "bg-secondary",
  unassigned: "bg-base-300",
  status_changed: "bg-warning",
  note_added: "bg-accent",
};

function describe(event: TicketEventDTO): React.ReactNode {
  const actor = <span className="font-medium">{event.actor?.name ?? "System"}</span>;
  switch (event.type) {
    case "created":
      return <>{actor} opened the ticket</>;
    case "assigned":
      if (event.actor && event.actor.name === event.to) {
        return (
          <>
            {actor} picked up the ticket
            {event.from && <span className="opacity-60"> (was {event.from})</span>}
          </>
        );
      }
      return (
        <>
          {actor} assigned it to <span className="font-medium">{event.to}</span>
          {event.from && <span className="opacity-60"> (was {event.from})</span>}
        </>
      );
    case "unassigned":
      return (
        <>
          {actor} unassigned <span className="font-medium">{event.from ?? "the ticket"}</span>
        </>
      );
    case "status_changed":
      return (
        <>
          {actor} changed status from <span className="font-medium">{event.from}</span> to{" "}
          <span className="font-medium">{event.to}</span>
        </>
      );
    case "note_added":
      return <>{actor} added an internal note</>;
  }
}

export default function ActivityTimeline({ ticketId }: { ticketId: string }) {
  const { data: events, isPending, isError, error, refetch } = useTicketEvents(ticketId);

  return (
    <section className="card bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <h2 className="card-title text-lg">
          Activity
          <span className="badge badge-ghost badge-sm">staff only</span>
        </h2>
        {isPending ? (
          <div className="space-y-2" aria-busy="true">
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-5 w-1/2" />
          </div>
        ) : isError ? (
          <ErrorState message={error.message} onRetry={() => refetch()} />
        ) : events.length === 0 ? (
          <p className="text-sm opacity-70">No activity recorded yet.</p>
        ) : (
          <ol className="relative space-y-4 border-l border-base-300 pl-5">
            {events.map((event) => (
              <li key={event.id} className="relative">
                <span className={`absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full ${dotClass[event.type]}`} />
                <p className="text-sm">{describe(event)}</p>
                <time className="text-xs opacity-60" dateTime={event.createdAt}>
                  {formatDate(event.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
