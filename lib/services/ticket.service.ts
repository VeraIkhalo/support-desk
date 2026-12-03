import "server-only";
import { Types, type QueryFilter } from "mongoose";
import { connectDB } from "../db";
import { Ticket, type TicketFields } from "../models/Ticket";
import "../models/User";
import { AppError } from "../http";
import { triageTicket } from "./ai.service";
import type { SessionPayload } from "../auth/jwt";
import type { CreateTicketInput, ListTicketsQuery, UpdateTicketInput } from "../validators/ticket";
import type { TicketDTO, TicketListResponse, UserRef } from "../types";
import type { AiStatus, TicketCategory, TicketPriority, TicketStatus } from "../constants";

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

export async function updateTicketStatus(
  user: SessionPayload,
  id: string,
  input: UpdateTicketInput,
): Promise<TicketDTO> {
  if (user.role !== "agent") throw new AppError(403, "Only agents can update tickets");
  assertObjectId(id);
  await connectDB();

  const ticket = await Ticket.findById(id);
  if (!ticket) throw new AppError(404, "Ticket not found");

  ticket.status = input.status;
  if (input.status === "in_progress" && !ticket.assignedTo) {
    ticket.assignedTo = new Types.ObjectId(user.sub);
  }
  await ticket.save();

  return toTicketDTO((await findPopulated(id))!);
}
