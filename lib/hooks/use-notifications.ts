"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api-client";
import type { NotificationListResponse } from "../types";

const KEY = ["notifications"] as const;

export function useNotifications() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => api<NotificationListResponse>("/api/notifications"),
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { all: true } | { ids: string[] }) =>
      api<{ unread: number }>("/api/notifications/read", { method: "POST", json: input }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: KEY });
      const previous = qc.getQueryData<NotificationListResponse>(KEY);
      if (previous) {
        const ids = "ids" in input ? new Set(input.ids) : null;
        const notifications = previous.notifications.map((n) => (!ids || ids.has(n.id) ? { ...n, read: true } : n));
        qc.setQueryData<NotificationListResponse>(KEY, {
          notifications,
          unread: ids ? Math.max(0, previous.unread - previous.notifications.filter((n) => ids.has(n.id) && !n.read).length) : 0,
        });
      }
      return { previous };
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(KEY, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
