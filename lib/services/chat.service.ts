import "server-only";
import { Types } from "mongoose";
import { AppError } from "../http";
import { ChatMessage } from "../models/ChatMessage";
import { Ticket } from "../models/Ticket";
import "../models/User";
import { isStaff, type Role } from "../constants";
import { getTicket, quoteTitle } from "./ticket.service";
import { notifySafely } from "./notification.service";
import { RATE_LIMITS, enforceRateLimit } from "./rate-limit.service";
import { authorizeRealtimeChannel, publishSafely, realtimeClientConfig, ticketChannel } from "./realtime";
import type { SessionPayload } from "../auth/jwt";
import type { SendChatMessageInput, RealtimeAuthInput } from "../validators/chat";
import type { ChatMessageDTO, ChatStateDTO, TicketDTO } from "../types";

const HISTORY_LIMIT = 100;

type LeanChatMessage = {
  _id: Types.ObjectId;
  body: string;
  author: { _id: Types.ObjectId; name: string; role: string } | Types.ObjectId | null;
  createdAt: Date;
};

function toDTO(m: LeanChatMessage): ChatMessageDTO {
  const author =
    m.author && !(m.author instanceof Types.ObjectId)
      ? { id: String(m.author._id), name: m.author.name, role: m.author.role as Role }
      : null;
  return { id: String(m._id), body: m.body, author, createdAt: new Date(m.createdAt).toISOString() };
}

type Access = { status: "waiting" } | { status: "not_member"; assignee: string } | { status: "ok" };

function chatAccess(user: SessionPayload, ticket: TicketDTO): Access {
  if (!ticket.assignedTo) return { status: "waiting" };
  const allowed = ticket.createdBy?.id === user.sub || ticket.assignedTo.id === user.sub || user.role === "admin";
  return allowed ? { status: "ok" } : { status: "not_member", assignee: ticket.assignedTo.name };
}

async function loadTicketForChat(user: SessionPayload, ticketId: string): Promise<TicketDTO> {
  const ticket = await getTicket(user, ticketId);
  const access = chatAccess(user, ticket);
  if (access.status === "waiting") throw new AppError(409, "Chat opens once an agent is assigned");
  if (access.status === "not_member") throw new AppError(403, "Only the customer, the assigned agent and admins can use this chat");
  return ticket;
}

export async function listChatMessages(ticketId: string, limit = HISTORY_LIMIT): Promise<ChatMessageDTO[]> {
  const messages = await ChatMessage.find({ ticket: new Types.ObjectId(ticketId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate("author", "name role")
    .lean<LeanChatMessage[]>();
  return messages.reverse().map(toDTO);
}

export async function getChat(user: SessionPayload, ticketId: string): Promise<ChatStateDTO> {
  const ticket = await getTicket(user, ticketId);
  const access = chatAccess(user, ticket);
  if (access.status !== "ok") return access;

  const realtime = realtimeClientConfig();
  return {
    status: "ready",
    messages: await listChatMessages(ticket.id),
    realtime: realtime ? { ...realtime, channel: ticketChannel(ticket.id) } : null,
  };
}

export async function sendChatMessage(
  user: SessionPayload,
  ticketId: string,
  input: SendChatMessageInput,
): Promise<ChatMessageDTO> {
  const ticket = await loadTicketForChat(user, ticketId);
  await enforceRateLimit(RATE_LIMITS.chatMessage, user.sub);

  const created = await ChatMessage.create({
    ticket: new Types.ObjectId(ticket.id),
    author: new Types.ObjectId(user.sub),
    body: input.body,
  });
  const message = toDTO({
    _id: created._id,
    body: created.body,
    author: { _id: new Types.ObjectId(user.sub), name: user.name, role: user.role },
    createdAt: created.createdAt,
  });

  if (isStaff(user.role)) {
    await Ticket.updateOne({ _id: ticket.id, firstResponseAt: null }, { firstResponseAt: created.createdAt });
  }
  await Ticket.updateOne({ _id: ticket.id }, { $currentDate: { updatedAt: true } }, { timestamps: false });

  await publishSafely(ticketChannel(ticket.id), "message", message);

  const preview = input.body.replace(/\s+/g, " ").slice(0, 80);
  await notifySafely({
    recipients: [ticket.createdBy?.id, ticket.assignedTo?.id],
    actorId: user.sub,
    ticketId: ticket.id,
    type: "chat_message",
    message: `${user.name} in chat on ${quoteTitle(ticket.title)}: ${preview}`,
  });

  return message;
}

export async function authorizeChatChannel(user: SessionPayload, input: RealtimeAuthInput) {
  const ticketId = input.channelName.replace(/^private-ticket-/, "");
  await loadTicketForChat(user, ticketId);
  return authorizeRealtimeChannel(input.socketId, input.channelName);
}

