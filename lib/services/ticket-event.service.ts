import "server-only";
import { Types } from "mongoose";
import { TicketEvent } from "../models/TicketEvent";
import "../models/User";
import { AppError } from "../http";
import { isStaff, type Role, type TicketEventType } from "../constants";
import type { SessionPayload } from "../auth/jwt";
import type { TicketEventDTO } from "../types";

export interface RecordEventInput {
  ticketId: string | Types.ObjectId;
  actorId: string | Types.ObjectId | null;
  type: TicketEventType;
  from?: string | null;
  to?: string | null;
}

export async function recordTicketEvent(input: RecordEventInput): Promise<void> {
  await TicketEvent.create({
    ticket: new Types.ObjectId(String(input.ticketId)),
    actor: input.actorId ? new Types.ObjectId(String(input.actorId)) : null,
    type: input.type,
    from: input.from ?? null,
    to: input.to ?? null,
  });
}

type LeanEvent = {
  _id: Types.ObjectId;
  type: string;
  actor: { _id: Types.ObjectId; name: string; role: string } | Types.ObjectId | null;
  from?: string | null;
  to?: string | null;
  createdAt: Date;
};

export async function listTicketEvents(user: SessionPayload, ticketId: string): Promise<TicketEventDTO[]> {
  if (!isStaff(user.role)) throw new AppError(403, "Only staff can view ticket activity");
  if (!Types.ObjectId.isValid(ticketId)) throw new AppError(404, "Ticket not found");

  const events = await TicketEvent.find({ ticket: new Types.ObjectId(ticketId) })
    .sort({ createdAt: 1, _id: 1 })
    .populate("actor", "name role")
    .lean<LeanEvent[]>();

  return events.map((e) => ({
    id: String(e._id),
    type: e.type as TicketEventType,
    actor:
      e.actor && !(e.actor instanceof Types.ObjectId)
        ? { id: String(e.actor._id), name: e.actor.name, role: e.actor.role as Role }
        : null,
    from: e.from ?? null,
    to: e.to ?? null,
    createdAt: new Date(e.createdAt).toISOString(),
  }));
}
