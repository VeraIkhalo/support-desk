"use client";
import { useEffect, useRef, useState } from "react";
import { useChat, useSendChatMessage } from "@/lib/hooks/use-chat";
import { ApiError } from "@/lib/api-client";
import ErrorState from "@/components/states/ErrorState";
import { timeAgo } from "@/lib/format";

export default function LiveChat({ ticketId, currentUserId }: { ticketId: string; currentUserId: string }) {
  const chat = useChat(ticketId);
  const send = useSendChatMessage(ticketId);
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const messages = chat.data?.status === "ready" ? chat.data.messages : [];
  const lastId = messages.at(-1)?.id;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  function submit() {
    const body = draft.trim();
    if (!body || send.isPending) return;
    send.mutate(body, { onSuccess: () => setDraft("") });
  }

  const sendError = send.error instanceof ApiError ? (send.error.details?.body ?? send.error.message) : send.error?.message;

  return (
    <section className="card bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <h2 className="card-title text-lg">
          Live chat
          {chat.data?.status === "ready" &&
            (chat.live ? (
              <span className="badge badge-success badge-sm gap-1">● live</span>
            ) : (
              <span className="badge badge-ghost badge-sm" title="New messages are checked every few seconds">
                auto-refresh
              </span>
            ))}
        </h2>

        {chat.isPending ? (
          <div className="skeleton h-40 w-full" aria-busy="true" />
        ) : chat.isError ? (
          <ErrorState message={chat.error.message} onRetry={() => chat.refetch()} />
        ) : chat.data.status === "waiting" ? (
          <p className="rounded-box bg-base-200 p-4 text-sm opacity-80">
            Live chat opens as soon as an agent is assigned to this ticket.
          </p>
        ) : chat.data.status === "not_member" ? (
          <p className="rounded-box bg-base-200 p-4 text-sm opacity-80">
            This chat is between the customer and {chat.data.assignee}. Assign the ticket to yourself to join it.
          </p>
        ) : (
          <>
            <div
              ref={listRef}
              className="h-72 space-y-2 overflow-y-auto rounded-box border border-base-300 bg-base-100 p-3"
              role="log"
              aria-live="polite"
              aria-label="Chat history"
            >
              {messages.length === 0 ? (
                <p className="py-10 text-center text-sm opacity-60">No messages yet. Say hello.</p>
              ) : (
                messages.map((m) => {
                  const mine = m.author?.id === currentUserId;
                  return (
                    <div key={m.id} className={`chat ${mine ? "chat-end" : "chat-start"}`}>
                      <div className="chat-header text-xs opacity-70">
                        {mine ? "You" : (m.author?.name ?? "Unknown")}
                        <time className="ml-1 opacity-60" dateTime={m.createdAt}>{timeAgo(m.createdAt)}</time>
                      </div>
                      <div className={`chat-bubble whitespace-pre-wrap break-words text-sm ${mine ? "chat-bubble-primary" : ""}`}>
                        {m.body}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <label className="flex-1">
                <span className="sr-only">Chat message</span>
                <textarea
                  className={`textarea textarea-sm min-h-10 w-full ${sendError ? "textarea-error" : ""}`}
                  rows={1}
                  maxLength={2000}
                  placeholder="Type a message (Enter to send)"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                />
              </label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={send.isPending || !draft.trim()}>
                {send.isPending && <span className="loading loading-spinner loading-xs" />}
                Send
              </button>
            </form>
            {sendError && <p className="-mt-2 text-xs text-error">{sendError}</p>}
          </>
        )}
      </div>
    </section>
  );
}
