import "server-only";
import { getTicket } from "./ticket.service";
import { CHAT_CHANNEL_TYPE, createChatToken, isChatConfigured, syncTicketChannel, ticketChannelId } from "./stream";
import type { SessionPayload } from "../auth/jwt";
import type { ChatSessionDTO } from "../types";

export async function getChatSession(user: SessionPayload, ticketId: string): Promise<ChatSessionDTO> {
  const ticket = await getTicket(user, ticketId);
  if (!isChatConfigured()) return { status: "disabled" };
  if (!ticket.assignedTo) return { status: "waiting" };

  const isOwner = ticket.createdBy?.id === user.sub;
  const isAssignee = ticket.assignedTo.id === user.sub;
  const isAdmin = user.role === "admin";
  if (!isOwner && !isAssignee && !isAdmin) {
    return { status: "not_member", assignee: ticket.assignedTo.name };
  }

  const extra = isAdmin && !isOwner && !isAssignee ? [{ id: user.sub, name: user.name }] : [];
  await syncTicketChannel(ticket, extra);

  return {
    status: "ready",
    apiKey: process.env.STREAM_API_KEY!,
    token: createChatToken(user.sub),
    user: { id: user.sub, name: user.name },
    channel: { type: CHAT_CHANNEL_TYPE, id: ticketChannelId(ticket.id) },
  };
}
