import "server-only";
import { Types, type QueryFilter } from "mongoose";
import { connectDB } from "../db";
import { Ticket, type TicketFields } from "../models/Ticket";
import "../models/User";
import { AppError } from "../http";
import { triageTicket } from "./ai.service";
import { recordTicketEvent } from "./ticket-event.service";
import { findStaffMember } from "./user.service";
import { publishSafely, ticketChannel } from "./realtime";
import { slaDeadlines } from "../sla";
import { notifySafely } from "./notification.service";
import type { SessionPayload } from "../auth/jwt";
import type { CreateTicketInput, ListTicketsQuery, UpdateTicketInput } from "../validators/ticket";
import type { TicketDTO, TicketListResponse, UserRef } from "../types";
import { STATUS_LABELS, isStaff, type TicketSource, type AiStatus, type TicketCategory, type TicketPriority, type TicketStatus } from "../constants";

const USER_FIELDS = "name email";

type PopulatedUser = { _id: Types.ObjectId; name: string; email: string };
type LeanTicket = Omit<TicketFields, "createdBy" | "assignedTo"> & {
  _id: Types.ObjectId;
  createdBy: Types.ObjectId | PopulatedUser | null;
  assignedTo: Types.ObjectId | PopulatedUser | null;
  createdAt: Date;
  updatedAt: Date;
};

function toUserRef(u: LeanTicket["createdBy"]): UserRef | null {
  if (!u) return null;
  if (u instanceof Types.ObjectId) return { id: String(u), name: "", email: "" };
  return { id: String(u._id), name: u.name, email: u.email };
}

function toTicketDTO(t: LeanTicket): TicketDTO {
  return {
    id: String(t._id),
    title: t.title,
    description: t.description,
    status: t.status as TicketStatus,
    priority: t.priority as TicketPriority,
    category: (t.category ?? null) as TicketCategory | null,
    aiSummary: t.aiSummary ?? null,
    aiStatus: (t.aiStatus ?? "pending") as AiStatus,
    createdBy: toUserRef(t.createdBy),
    assignedTo: toUserRef(t.assignedTo),
    firstResponseAt: t.firstResponseAt ? new Date(t.firstResponseAt).toISOString() : null,
    resolvedAt: t.resolvedAt ? new Date(t.resolvedAt).toISOString() : null,
    slaDueAt: t.slaDueAt ? new Date(t.slaDueAt).toISOString() : null,
    slaAtRiskAt: t.slaAtRiskAt ? new Date(t.slaAtRiskAt).toISOString() : null,
    source: (t.source ?? "web") as TicketSource,
    createdAt: new Date(t.createdAt).toISOString(),
    updatedAt: new Date(t.updatedAt).toISOString(),
  };
}

function assertObjectId(id: string) {
  if (!Types.ObjectId.isValid(id)) throw new AppError(404, "Ticket not found");
}

async function findPopulated(id: string): Promise<LeanTicket | null> {
  return Ticket.findById(id)
    .populate("createdBy", USER_FIELDS)
    .populate("assignedTo", USER_FIELDS)
    .lean<LeanTicket>();
}

export async function createTicket(user: SessionPayload, input: CreateTicketInput): Promise<TicketDTO> {
  if (user.role !== "customer") throw new AppError(403, "Only customers can create tickets");
  return openTicket(user.sub, input);
}

export async function findTicketByExternalId(externalId: string): Promise<TicketDTO | null> {
  await connectDB();
  const existing = await Ticket.findOne({ externalId }).select("_id").lean();
  if (!existing) return null;
  return toTicketDTO((await findPopulated(String(existing._id)))!);
}

export async function openTicket(
  customerId: string,
  input: CreateTicketInput,
  origin: { source: TicketSource; externalId?: string } = { source: "web" },
): Promise<TicketDTO> {
  await connectDB();

  const ticket = await Ticket.create({
    title: input.title,
    description: input.description,
    createdBy: new Types.ObjectId(customerId),
    source: origin.source,
    ...(origin.externalId ? { externalId: origin.externalId } : {}),
  });
  await recordTicketEvent({ ticketId: ticket._id, actorId: customerId, type: "created" });

  const triage = await triageTicket(input.title, input.description);
  const priority = (triage?.urgency ?? ticket.priority) as TicketPriority;
  await Ticket.updateOne(
    { _id: ticket._id },
    {
      ...(triage
        ? { category: triage.category, priority, aiSummary: triage.summary, aiStatus: "completed" }
        : { aiStatus: "failed" }),
      ...slaDeadlines(ticket.createdAt, priority),
    },
  );

  const saved = await findPopulated(String(ticket._id));
  return toTicketDTO(saved!);
}

export function quoteTitle(title: string): string {
  return `"${title.length > 80 ? `${title.slice(0, 77)}...` : title}"`;
}

export function slaFilter(sla: "breached" | "at_risk", now: Date): QueryFilter<TicketFields> {
  if (sla === "at_risk") {
    return { firstResponseAt: null, resolvedAt: null, slaAtRiskAt: { $lte: now }, slaDueAt: { $gt: now } };
  }
  return {
    slaDueAt: { $ne: null },
    $or: [
      { firstResponseAt: null, resolvedAt: null, slaDueAt: { $lte: now } },
      { $expr: { $gt: [{ $ifNull: ["$firstResponseAt", "$resolvedAt"] }, "$slaDueAt"] } },
    ],
  };
}

export async function listTickets(user: SessionPayload, query: ListTicketsQuery): Promise<TicketListResponse> {
  await connectDB();

  const filter: QueryFilter<TicketFields> = {};
  if (user.role === "customer") filter.createdBy = new Types.ObjectId(user.sub);
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (query.assignee === "me") filter.assignedTo = new Types.ObjectId(user.sub);
  else if (query.assignee === "unassigned") filter.assignedTo = null;
  else if (query.assignee && isStaff(user.role)) filter.assignedTo = new Types.ObjectId(query.assignee);
  if (query.sla && isStaff(user.role)) Object.assign(filter, slaFilter(query.sla, new Date()));

  const skip = (query.page - 1) * query.pageSize;
  const [docs, total] = await Promise.all([
    Ticket.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .populate("createdBy", USER_FIELDS)
      .populate("assignedTo", USER_FIELDS)
      .lean<LeanTicket[]>(),
    Ticket.countDocuments(filter),
  ]);

  return { tickets: docs.map(toTicketDTO), total, page: query.page, pageSize: query.pageSize };
}

export async function getTicket(user: SessionPayload, id: string): Promise<TicketDTO> {
  assertObjectId(id);
  await connectDB();
  const ticket = await findPopulated(id);
  if (!ticket) throw new AppError(404, "Ticket not found");

  const ownerId = ticket.createdBy && "_id" in ticket.createdBy ? String(ticket.createdBy._id) : String(ticket.createdBy);
  if (user.role === "customer" && ownerId !== user.sub) throw new AppError(404, "Ticket not found");

  return toTicketDTO(ticket);
}

export async function updateTicket(user: SessionPayload, id: string, input: UpdateTicketInput): Promise<TicketDTO> {
  if (!isStaff(user.role)) throw new AppError(403, "Only agents and admins can update tickets");
  assertObjectId(id);
  await connectDB();

  const ticket = await Ticket.findById(id).populate<{ assignedTo: PopulatedUser | null }>("assignedTo", USER_FIELDS);
  if (!ticket) throw new AppError(404, "Ticket not found");

  const previousStatus = ticket.status as TicketStatus;
  const previousAssignee = ticket.assignedTo ? { id: String(ticket.assignedTo._id), name: ticket.assignedTo.name } : null;

  let nextAssignee = previousAssignee;
  if (input.assignedTo !== undefined) {
    if (input.assignedTo === null) {
      nextAssignee = null;
    } else {
      const staff = await findStaffMember(input.assignedTo);
      if (!staff) throw new AppError(400, "Tickets can only be assigned to agents or admins");
      nextAssignee = staff;
    }
  }
  if (input.status === "in_progress" && !nextAssignee && input.assignedTo === undefined) {
    nextAssignee = { id: user.sub, name: user.name };
  }

  const nextStatus = input.status ?? previousStatus;
  const changes: Record<string, unknown> = {
    status: nextStatus,
    assignedTo: nextAssignee ? new Types.ObjectId(nextAssignee.id) : null,
  };
  if (nextStatus === "resolved" && previousStatus !== "resolved") changes.resolvedAt = new Date();
  if (nextStatus !== "resolved" && previousStatus === "resolved") changes.resolvedAt = null;
  await Ticket.updateOne({ _id: id }, changes);

  if (nextStatus !== previousStatus) {
    await recordTicketEvent({
      ticketId: id,
      actorId: user.sub,
      type: "status_changed",
      from: STATUS_LABELS[previousStatus],
      to: STATUS_LABELS[nextStatus],
    });
  }
  if (nextAssignee?.id !== previousAssignee?.id) {
    await recordTicketEvent(
      nextAssignee
        ? { ticketId: id, actorId: user.sub, type: "assigned", from: previousAssignee?.name, to: nextAssignee.name }
        : { ticketId: id, actorId: user.sub, type: "unassigned", from: previousAssignee?.name },
    );
  }

  const updated = toTicketDTO((await findPopulated(id))!);
  if (nextAssignee?.id !== previousAssignee?.id) await publishSafely(ticketChannel(id), "access-changed", {});

  const title = quoteTitle(updated.title);
  if (nextAssignee && nextAssignee.id !== previousAssignee?.id) {
    await notifySafely({
      recipients: [nextAssignee.id],
      actorId: user.sub,
      ticketId: id,
      type: "assigned",
      message: `${user.name} assigned you ${title}`,
    });
  }
  if (nextStatus !== previousStatus) {
    const label = STATUS_LABELS[nextStatus].toLowerCase();
    await notifySafely({
      recipients: [updated.createdBy?.id],
      actorId: user.sub,
      ticketId: id,
      type: "status_changed",
      message: `Your ticket ${title} is now ${label}`,
    });
    await notifySafely({
      recipients: [nextAssignee?.id],
      actorId: user.sub,
      ticketId: id,
      type: "status_changed",
      message: `${user.name} marked ${title} as ${label}`,
    });
  }
  return updated;
}
