import "server-only";
import { AppError } from "../http";
import { isStaff } from "../constants";
import { getTicket } from "./ticket.service";
import { listComments } from "./comment.service";
import { draftReply, isAiConfigured, type ConversationMessage } from "./ai.service";
import { RATE_LIMITS, enforceRateLimit } from "./rate-limit.service";
import { CHAT_CHANNEL_TYPE, getStreamClient, isChatConfigured, ticketChannelId } from "./stream";
import type { SessionPayload } from "../auth/jwt";
import type { TicketDTO } from "../types";

type TimedMessage = ConversationMessage & { at: number };

async function recentChatMessages(ticket: TicketDTO): Promise<TimedMessage[]> {
  if (!isChatConfigured() || !ticket.assignedTo || !ticket.createdBy) return [];
  try {
    const state = await getStreamClient().chat.getOrCreateChannel({
      type: CHAT_CHANNEL_TYPE,
      id: ticketChannelId(ticket.id),
      data: { created_by_id: ticket.createdBy.id },
      messages: { limit: 12 },
    });
    return state.messages
      .filter((m) => m.type === "regular" && m.text)
      .map((m) => ({
        author: m.user?.name ?? "Unknown",
        role: m.user?.id === ticket.createdBy?.id ? ("customer" as const) : ("staff" as const),
        internal: false,
        text: m.text,
        at: new Date(m.created_at as unknown as string).getTime(),
      }));
  } catch (err) {
    console.warn("[ai] could not load chat history:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function suggestReply(user: SessionPayload, ticketId: string): Promise<{ draft: string }> {
  if (!isStaff(user.role)) throw new AppError(403, "Only agents and admins can use reply suggestions");
  if (!isAiConfigured()) throw new AppError(503, "AI suggestions are not configured on this server");

  const ticket = await getTicket(user, ticketId);
  await enforceRateLimit(RATE_LIMITS.suggestReply, user.sub);

  const comments = await listComments(user, ticketId);
  const fromComments: TimedMessage[] = comments.map((c) => ({
    author: c.author?.name ?? "Unknown",
    role: c.author?.role === "customer" ? "customer" : "staff",
    internal: c.internal,
    text: c.body,
    at: new Date(c.createdAt).getTime(),
  }));
  const messages = [...fromComments, ...(await recentChatMessages(ticket))]
    .sort((a, b) => a.at - b.at)
    .map(({ at: _at, ...m }) => m);

  const draft = await draftReply({
    agentName: user.name,
    customerName: ticket.createdBy?.name ?? "the customer",
    ticket: { title: ticket.title, description: ticket.description, category: ticket.category, status: ticket.status },
    messages,
  });
  if (!draft) throw new AppError(503, "Couldn't generate a suggestion right now. Please try again.");
  return { draft };
}
