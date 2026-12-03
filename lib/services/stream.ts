import "server-only";
import { StreamClient } from "@stream-io/node-sdk";
import { AppError } from "../http";
import type { TicketDTO } from "../types";

export const CHAT_CHANNEL_TYPE = "messaging";
const TOKEN_TTL_SECONDS = 60 * 60;

let client: StreamClient | null = null;

export function isChatConfigured(): boolean {
  return Boolean(process.env.STREAM_API_KEY && process.env.STREAM_API_SECRET);
}

export function getStreamClient(): StreamClient {
  if (!isChatConfigured()) throw new AppError(503, "Live chat is not configured");
  client ??= new StreamClient(process.env.STREAM_API_KEY!, process.env.STREAM_API_SECRET!, { timeout: 5000 });
  return client;
}

export function ticketChannelId(ticketId: string): string {
  return `ticket-${ticketId}`;
}

export function createChatToken(userId: string): string {
  return getStreamClient().generateUserToken({ user_id: userId, validity_in_seconds: TOKEN_TTL_SECONDS });
}

export async function syncTicketChannel(
  ticket: TicketDTO,
  extraMembers: { id: string; name: string }[] = [],
): Promise<void> {
  if (!ticket.createdBy) return;
  const stream = getStreamClient();
  const core = [ticket.createdBy, ticket.assignedTo].filter((u): u is NonNullable<typeof u> => Boolean(u));
  const people = [...core, ...extraMembers];

  await stream.upsertUsers(people.map((p) => ({ id: p.id, name: p.name, role: "user" })));

  const id = ticketChannelId(ticket.id);
  const state = await stream.chat.getOrCreateChannel({
    type: CHAT_CHANNEL_TYPE,
    id,
    data: {
      created_by_id: ticket.createdBy.id,
      members: core.map((p) => ({ user_id: p.id })),
      custom: { name: ticket.title, ticketId: ticket.id },
    },
  });

  const wanted = new Set(people.map((p) => p.id));
  const current = new Set(state.members.map((m) => m.user_id).filter((v): v is string => Boolean(v)));
  const coreIds = new Set(core.map((p) => p.id));
  const add = [...wanted].filter((uid) => !current.has(uid));
  const remove = extraMembers.length === 0 ? [...current].filter((uid) => !coreIds.has(uid)) : [];

  if (add.length || remove.length) {
    await stream.chat.updateChannel({
      type: CHAT_CHANNEL_TYPE,
      id,
      ...(add.length ? { add_members: add.map((uid) => ({ user_id: uid })) } : {}),
      ...(remove.length ? { remove_members: remove } : {}),
    });
  }
}

export async function syncTicketChannelSafely(ticket: TicketDTO): Promise<void> {
  if (!isChatConfigured()) return;
  try {
    await syncTicketChannel(ticket);
  } catch (err) {
    console.warn("[chat] could not sync channel members:", err instanceof Error ? err.message : err);
  }
}
