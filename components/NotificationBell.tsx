"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useMarkNotificationsRead, useNotifications } from "@/lib/hooks/use-notifications";
import { timeAgo } from "@/lib/format";
import type { NotificationDTO } from "@/lib/types";

const typeIcon: Record<NotificationDTO["type"], string> = {
  assigned: "👤",
  status_changed: "↻",
  comment: "💬",
  chat_message: "⚡",
};

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const qc = useQueryClient();
  const { data, isPending, isError } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const unread = data?.unread ?? 0;
  const lastUnread = useRef(unread);

  useEffect(() => {
    if (unread > lastUnread.current) qc.invalidateQueries({ queryKey: ["tickets"] });
    lastUnread.current = unread;
  }, [unread, qc]);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function openNotification(n: NotificationDTO) {
    if (!n.read) markRead.mutate({ ids: [n.id] });
    setOpen(false);
    router.push(`/tickets/${n.ticketId}`);
  }

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-circle relative"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unread > 0 && (
          <span className="badge badge-error badge-xs absolute -right-1 -top-1 min-w-4 px-1 text-[10px]">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 shadow-lg">
          <div className="flex items-center justify-between border-b border-base-300 px-4 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => markRead.mutate({ all: true })}>
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {isPending ? (
              <div className="space-y-2 p-4" aria-busy="true">
                <div className="skeleton h-4 w-full" />
                <div className="skeleton h-4 w-2/3" />
              </div>
            ) : isError ? (
              <p className="p-4 text-sm text-error">Couldn't load notifications.</p>
            ) : data.notifications.length === 0 ? (
              <p className="p-4 text-sm opacity-70">You're all caught up.</p>
            ) : (
              <ul>
                {data.notifications.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openNotification(n)}
                      className={`flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-base-200 ${n.read ? "opacity-60" : ""}`}
                    >
                      <span aria-hidden="true" className="mt-0.5 w-4 shrink-0 text-center">{typeIcon[n.type]}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words">{n.message}</span>
                        <span className="text-xs opacity-60">
                          {timeAgo(n.createdAt)}
                          {n.count > 1 && ` · ${n.count} messages`}
                        </span>
                      </span>
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="unread" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
