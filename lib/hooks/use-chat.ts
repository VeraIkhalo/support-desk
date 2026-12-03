"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api-client";
import type { ChatMessageDTO, ChatStateDTO } from "../types";

const POLL_MS = 4000;

export const chatKey = (ticketId: string) => ["tickets", "chat", ticketId] as const;

function withMessage(state: ChatStateDTO | undefined, message: ChatMessageDTO): ChatStateDTO | undefined {
  if (state?.status !== "ready" || state.messages.some((m) => m.id === message.id)) return state;
  return { ...state, messages: [...state.messages, message] };
}

export function useChat(ticketId: string) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);

  const query = useQuery({
    queryKey: chatKey(ticketId),
    queryFn: () => api<{ chat: ChatStateDTO }>(`/api/tickets/${ticketId}/chat`).then((r) => r.chat),
    refetchInterval: (q) => {
      const state = q.state.data;
      if (state?.status === "ready" && live) return false;
      return POLL_MS;
    },
    refetchIntervalInBackground: false,
  });

  const realtime = query.data?.status === "ready" ? query.data.realtime : null;
  const key = realtime?.key;
  const cluster = realtime?.cluster;
  const channelName = realtime?.channel;

  useEffect(() => {
    if (!key || !cluster || !channelName) return;
    let disposed = false;
    let cleanup = () => {};

    import("pusher-js").then(({ default: Pusher }) => {
      if (disposed) return;
      const pusher = new Pusher(key, {
        cluster,
        channelAuthorization: {
          customHandler: ({ socketId, channelName: name }, callback) => {
            api<{ auth: string }>("/api/realtime/auth", { method: "POST", json: { socketId, channelName: name } })
              .then((data) => callback(null, data))
              .catch((err: Error) => callback(err, null));
          },
        },
      });
      const channel = pusher.subscribe(channelName);
      channel.bind("pusher:subscription_succeeded", () => setLive(true));
      channel.bind("pusher:subscription_error", () => setLive(false));
      channel.bind("message", (message: ChatMessageDTO) => {
        qc.setQueryData<ChatStateDTO>(chatKey(ticketId), (state) => withMessage(state, message));
      });
      channel.bind("access-changed", () => {
        qc.invalidateQueries({ queryKey: ["tickets"] });
      });
      pusher.connection.bind("state_change", ({ current }: { current: string }) => {
        if (current !== "connected") setLive(false);
      });
      cleanup = () => {
        setLive(false);
        pusher.unsubscribe(channelName);
        pusher.disconnect();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [key, cluster, channelName, ticketId, qc]);

  return { ...query, live };
}

export function useSendChatMessage(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      api<{ message: ChatMessageDTO }>(`/api/tickets/${ticketId}/chat`, { method: "POST", json: { body } }).then((r) => r.message),
    onSuccess: (message) => {
      qc.setQueryData<ChatStateDTO>(chatKey(ticketId), (state) => withMessage(state, message));
    },
  });
}
