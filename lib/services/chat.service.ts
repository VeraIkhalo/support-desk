import "server-only";
import { z } from "zod";
import { connectDB } from "../db";
import { AppError } from "../http";
import { Ticket } from "../models/Ticket";
import { getTicket, quoteTitle } from "./ticket.service";
import { notifySafely } from "./notification.service";
import { CHAT_CHANNEL_TYPE, createChatToken, getStreamClient, isChatConfigured, syncTicketChannel, ticketChannelId } from "./stream";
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

const chatEventSchema = z.object({
  type: z.string(),
  channel_id: z.string().optional(),
  user: z.object({ id: z.string(), name: z.string().optional() }).optional(),
  message: z.object({ text: z.string().optional() }).optional(),
});

export async function handleChatWebhook(rawBody: string, signature: string | null): Promise<{ handled: boolean }> {
  if (!isChatConfigured()) throw new AppError(503, "Live chat is not configured");
  if (!signature || !getStreamClient().verifyWebhook(rawBody, signature)) {
    throw new AppError(401, "Invalid webhook signature");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "Invalid JSON body");
  }
  const event = chatEventSchema.safeParse(payload);
  if (!event.success || event.data.type !== "message.new" || !event.data.user) return { handled: false };

  const ticketId = event.data.channel_id?.match(/^ticket-([a-f\d]{24})$/i)?.[1];
  if (!ticketId) return { handled: false };

  await connectDB();
  const ticket = await Ticket.findById(ticketId).select("title createdBy assignedTo").lean();
  if (!ticket) return { handled: false };

  const sender = event.data.user.name ?? "Someone";
  const preview = (event.data.message?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  await notifySafely({
    recipients: [String(ticket.createdBy), ticket.assignedTo ? String(ticket.assignedTo) : null],
    actorId: event.data.user.id,
    ticketId,
    type: "chat_message",
    message: preview ? `${sender} in chat on ${quoteTitle(ticket.title)}: ${preview}` : `${sender} sent a chat message on ${quoteTitle(ticket.title)}`,
  });
  return { handled: true };
}
