import "server-only";
import { Types, type QueryFilter } from "mongoose";
import { connectDB } from "../db";
import { Ticket, type TicketFields } from "../models/Ticket";
import "../models/User";
import { AppError } from "../http";
import { triageTicket } from "./ai.service";
import { recordTicketEvent } from "./ticket-event.service";
import { findStaffMember } from "./user.service";
import { syncTicketChannelSafely } from "./stream";
import type { SessionPayload } from "../auth/jwt";
import type { CreateTicketInput, ListTicketsQuery, UpdateTicketInput } from "../validators/ticket";
import type { TicketDTO, TicketListResponse, UserRef } from "../types";
import { STATUS_LABELS, isStaff, type AiStatus, type TicketCategory, type TicketPriority, type TicketStatus } from "../constants";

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
  await connectDB();

  const ticket = await Ticket.create({
    title: input.title,
    description: input.description,
    createdBy: new Types.ObjectId(user.sub),
  });
  await recordTicketEvent({ ticketId: ticket._id, actorId: user.sub, type: "created" });

  const triage = await triageTicket(input.title, input.description);
  await Ticket.updateOne(
    { _id: ticket._id },
    triage
      ? { category: triage.category, priority: triage.urgency, aiSummary: triage.summary, aiStatus: "completed" }
      : { aiStatus: "failed" },
  );

  const saved = await findPopulated(String(ticket._id));
  return toTicketDTO(saved!);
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
  if (nextAssignee?.id !== previousAssignee?.id) await syncTicketChannelSafely(updated);
  return updated;
}
