"use client";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import ErrorState from "@/components/states/ErrorState";
import type { ChatSessionDTO } from "@/lib/types";

const ChatWindow = dynamic(() => import("./ChatWindow"), {
  ssr: false,
  loading: () => (
    <div className="flex h-96 items-center justify-center gap-2 text-sm opacity-70" aria-busy="true">
      <span className="loading loading-spinner loading-sm" /> Loading chat…
    </div>
  ),
});

export default function LiveChat({ ticketId, assigneeId }: { ticketId: string; assigneeId: string | null }) {
  const session = useQuery({
    queryKey: ["tickets", "chat", ticketId, assigneeId],
    queryFn: () => api<{ chat: ChatSessionDTO }>(`/api/tickets/${ticketId}/chat`, { method: "POST" }).then((r) => r.chat),
    staleTime: 45 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  if (session.data?.status === "disabled") return null;

  return (
    <section className="card bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <h2 className="card-title text-lg">
          Live chat
          {session.data?.status === "ready" && <span className="badge badge-success badge-xs">live</span>}
        </h2>
        {session.isPending ? (
          <div className="skeleton h-40 w-full" aria-busy="true" />
        ) : session.isError ? (
          <ErrorState message={session.error.message} onRetry={() => session.refetch()} />
        ) : session.data.status === "waiting" ? (
          <p className="rounded-box bg-base-200 p-4 text-sm opacity-80">
            Live chat opens as soon as an agent is assigned to this ticket.
          </p>
        ) : session.data.status === "not_member" ? (
          <p className="rounded-box bg-base-200 p-4 text-sm opacity-80">
            This chat is between the customer and {session.data.assignee}. Assign the ticket to yourself to join it.
          </p>
        ) : (
          <ChatWindow key={`${ticketId}-${session.data.user.id}`} ticketId={ticketId} session={session.data} />
        )}
      </div>
    </section>
  );
}
