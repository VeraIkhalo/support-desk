import "server-only";
import { Types } from "mongoose";
import { connectDB } from "../db";
import { Notification } from "../models/Notification";
import type { SessionPayload } from "../auth/jwt";
import type { NotificationType } from "../constants";
import type { MarkNotificationsReadInput } from "../validators/notification";
import type { NotificationDTO, NotificationListResponse } from "../types";

const LIST_LIMIT = 20;

export interface NotifyInput {
  recipients: (string | null | undefined)[];
  actorId: string | null;
  ticketId: string;
  type: NotificationType;
  message: string;
}

export async function notify({ recipients, actorId, ticketId, type, message }: NotifyInput): Promise<number> {
  const users = [...new Set(recipients.filter((r): r is string => Boolean(r) && r !== actorId))];
  if (users.length === 0) return 0;
  await connectDB();

  const ticket = new Types.ObjectId(ticketId);
  const actor = actorId ? new Types.ObjectId(actorId) : null;
  const text = message.slice(0, 300);

  if (type === "chat_message") {
    await Notification.bulkWrite(
      users.map((u) => ({
        updateOne: {
          filter: { user: new Types.ObjectId(u), ticket, type, readAt: null },
          update: {
            $set: { actor, message: text, createdAt: new Date() },
            $inc: { count: 1 },
          },
          upsert: true,
          timestamps: false,
        },
      })),
    );
    return users.length;
  }

  await Notification.insertMany(users.map((u) => ({ user: new Types.ObjectId(u), ticket, actor, type, message: text })));
  return users.length;
}

export async function notifySafely(input: NotifyInput): Promise<void> {
  try {
    await notify(input);
  } catch (err) {
    console.warn("[notifications] could not create notification:", err instanceof Error ? err.message : err);
  }
}

type LeanNotification = {
  _id: Types.ObjectId;
  type: NotificationType;
  message: string;
  ticket: Types.ObjectId;
  count?: number | null;
  readAt: Date | null;
  createdAt: Date;
};

function toDTO(n: LeanNotification): NotificationDTO {
  return {
    id: String(n._id),
    type: n.type,
    message: n.message,
    ticketId: String(n.ticket),
    count: n.count ?? 1,
    read: n.readAt !== null,
    createdAt: new Date(n.createdAt).toISOString(),
  };
}

export async function listNotifications(user: SessionPayload): Promise<NotificationListResponse> {
  await connectDB();
  const userId = new Types.ObjectId(user.sub);
  const [items, unread] = await Promise.all([
    Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(LIST_LIMIT).lean<LeanNotification[]>(),
    Notification.countDocuments({ user: userId, readAt: null }),
  ]);
  return { notifications: items.map(toDTO), unread };
}

export async function markNotificationsRead(user: SessionPayload, input: MarkNotificationsReadInput): Promise<{ unread: number }> {
  await connectDB();
  const userId = new Types.ObjectId(user.sub);
  const filter =
    "all" in input
      ? { user: userId, readAt: null }
      : { user: userId, readAt: null, _id: { $in: input.ids.map((id) => new Types.ObjectId(id)) } };
  await Notification.updateMany(filter, { readAt: new Date() });
  return { unread: await Notification.countDocuments({ user: userId, readAt: null }) };
}
