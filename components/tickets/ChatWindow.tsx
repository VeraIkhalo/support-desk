"use client";
import "stream-chat-react/dist/css/index.css";
import { useEffect, useRef, useState } from "react";
import type { Channel as StreamChannel } from "stream-chat";
import { Channel, Chat, MessageComposer, MessageList, useCreateChatClient } from "stream-chat-react";
import { api } from "@/lib/api-client";
import type { ChatSessionDTO } from "@/lib/types";

type ReadySession = Extract<ChatSessionDTO, { status: "ready" }>;

export default function ChatWindow({ ticketId, session }: { ticketId: string; session: ReadySession }) {
  const initialToken = useRef<string | null>(session.token);
  const [tokenProvider] = useState(() => async () => {
    if (initialToken.current) {
      const token = initialToken.current;
      initialToken.current = null;
      return token;
    }
    const { chat } = await api<{ chat: ChatSessionDTO }>(`/api/tickets/${ticketId}/chat`, { method: "POST" });
    if (chat.status !== "ready") throw new Error("You no longer have access to this chat");
    return chat.token;
  });

  const client = useCreateChatClient({
    apiKey: session.apiKey,
    tokenOrProvider: tokenProvider,
    userData: { id: session.user.id, name: session.user.name },
  });

  const [channel, setChannel] = useState<StreamChannel | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    const ch = client.channel(session.channel.type, session.channel.id);
    ch.watch()
      .then(() => {
        if (!cancelled) setChannel(ch);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open the chat");
      });
    return () => {
      cancelled = true;
    };
  }, [client, session.channel.id, session.channel.type]);

  if (error) {
    return (
      <div role="alert" className="alert alert-error alert-soft text-sm">
        {error}
      </div>
    );
  }

  if (!client || !channel) {
    return (
      <div className="flex h-96 items-center justify-center gap-2 text-sm opacity-70" aria-busy="true">
        <span className="loading loading-spinner loading-sm" /> Connecting to chat…
      </div>
    );
  }

  return (
    <div className="h-[28rem] overflow-hidden rounded-box border border-base-300">
      <Chat client={client} theme="messaging light">
        <Channel channel={channel}>
          <div className="flex h-full flex-col">
            <div className="min-h-0 flex-1">
              <MessageList />
            </div>
            <MessageComposer />
          </div>
        </Channel>
      </Chat>
    </div>
  );
}
