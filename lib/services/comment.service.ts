import "server-only";
import { Types } from "mongoose";
import { Comment } from "../models/Comment";
import { Ticket } from "../models/Ticket";
import "../models/User";
import { getTicket, quoteTitle } from "./ticket.service";
import { notifySafely } from "./notification.service";
import { recordTicketEvent } from "./ticket-event.service";
import type { SessionPayload } from "../auth/jwt";
import type { CreateCommentInput } from "../validators/comment";
import type { CommentDTO } from "../types";
import { STATUS_LABELS, isStaff, type Role } from "../constants";

type PopulatedAuthor = { _id: Types.ObjectId; name: string; role: string };
type LeanComment = {
  _id: Types.ObjectId;
  body: string;
  internal?: boolean | null;
  author: PopulatedAuthor | Types.ObjectId | null;
  createdAt: Date;
};

function toCommentDTO(c: LeanComment): CommentDTO {
  const author =
    c.author && !(c.author instanceof Types.ObjectId)
      ? { id: String(c.author._id), name: c.author.name, role: c.author.role as Role }
      : null;
  return {
    id: String(c._id),
    body: c.body,
    internal: Boolean(c.internal),
    author,
    createdAt: new Date(c.createdAt).toISOString(),
  };
}

export async function listComments(user: SessionPayload, ticketId: string): Promise<CommentDTO[]> {
  await getTicket(user, ticketId);

  const filter: Record<string, unknown> = { ticket: new Types.ObjectId(ticketId) };
  if (user.role === "customer") filter.internal = false;

  const comments = await Comment.find(filter)
    .sort({ createdAt: 1 })
    .populate("author", "name role")
    .lean<LeanComment[]>();
  return comments.map(toCommentDTO);
}

export async function addComment(
  user: SessionPayload,
  ticketId: string,
  input: CreateCommentInput,
): Promise<CommentDTO> {
  const ticket = await getTicket(user, ticketId);

  const internal = isStaff(user.role) ? input.internal : false;
  const comment = await Comment.create({
    ticket: new Types.ObjectId(ticketId),
    author: new Types.ObjectId(user.sub),
    body: input.body,
    internal,
  });

  if (internal) {
    await recordTicketEvent({ ticketId, actorId: user.sub, type: "note_added" });
  } else if (isStaff(user.role)) {
    await Ticket.updateOne({ _id: ticketId, firstResponseAt: null }, { firstResponseAt: comment.createdAt });
  }

  if (user.role === "customer" && ticket.status === "resolved") {
    await Ticket.updateOne({ _id: ticketId }, { status: "open", resolvedAt: null });
    await recordTicketEvent({
      ticketId,
      actorId: user.sub,
      type: "status_changed",
      from: STATUS_LABELS.resolved,
      to: STATUS_LABELS.open,
    });
  } else {
    await Ticket.updateOne({ _id: ticketId }, { $currentDate: { updatedAt: true } }, { timestamps: false });
  }

  const title = quoteTitle(ticket.title);
  const base = { actorId: user.sub, ticketId, type: "comment" as const };
  if (internal) {
    await notifySafely({ ...base, recipients: [ticket.assignedTo?.id], message: `${user.name} left an internal note on ${title}` });
  } else if (user.role === "customer") {
    await notifySafely({ ...base, recipients: [ticket.assignedTo?.id], message: `${user.name} replied on ${title}` });
  } else {
    await notifySafely({ ...base, recipients: [ticket.createdBy?.id], message: `${user.name} replied to your ticket ${title}` });
    await notifySafely({ ...base, recipients: [ticket.assignedTo?.id], message: `${user.name} replied on ${title}` });
  }

  const saved = await Comment.findById(comment._id).populate("author", "name role").lean<LeanComment>();
  return toCommentDTO(saved!);
}
