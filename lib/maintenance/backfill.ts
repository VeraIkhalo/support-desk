import { Types } from "mongoose";
import { Ticket } from "../models/Ticket";
import { Comment } from "../models/Comment";
import { TicketEvent } from "../models/TicketEvent";
import { STAFF_ROLES, STATUS_LABELS, TICKET_PRIORITIES } from "../constants";
import { SLA_AT_RISK_SHARE, SLA_TARGET_MS } from "../sla";

export interface BackfillResult {
  firstResponse: number;
  resolved: number;
  sla: number;
}

export async function backfillTicketTimings(): Promise<BackfillResult> {
  const firstReplies = await Comment.aggregate<{ _id: Types.ObjectId; at: Date }>([
    { $match: { internal: false } },
    { $lookup: { from: "users", localField: "author", foreignField: "_id", as: "author" } },
    { $match: { "author.role": { $in: [...STAFF_ROLES] } } },
    { $group: { _id: "$ticket", at: { $min: "$createdAt" } } },
  ]);
  const firstResponse = firstReplies.length
    ? (
        await Ticket.bulkWrite(
          firstReplies.map((r) => ({
            updateOne: { filter: { _id: r._id, firstResponseAt: null }, update: { $set: { firstResponseAt: r.at } }, timestamps: false },
          })),
        )
      ).modifiedCount
    : 0;

  const unresolvedTimes = await Ticket.find({ status: "resolved", resolvedAt: null }).select("_id updatedAt").lean();
  let resolved = 0;
  if (unresolvedTimes.length) {
    const events = await TicketEvent.aggregate<{ _id: Types.ObjectId; at: Date }>([
      { $match: { ticket: { $in: unresolvedTimes.map((t) => t._id) }, type: "status_changed", to: STATUS_LABELS.resolved } },
      { $group: { _id: "$ticket", at: { $max: "$createdAt" } } },
    ]);
    const fromEvents = new Map(events.map((e) => [String(e._id), e.at]));
    const result = await Ticket.bulkWrite(
      unresolvedTimes.map((t) => ({
        updateOne: {
          filter: { _id: t._id, resolvedAt: null },
          update: { $set: { resolvedAt: fromEvents.get(String(t._id)) ?? t.updatedAt } },
          timestamps: false,
        },
      })),
    );
    resolved = result.modifiedCount;
  }

  const target = {
    $switch: {
      branches: TICKET_PRIORITIES.map((p) => ({ case: { $eq: ["$priority", p] }, then: SLA_TARGET_MS[p] })),
      default: SLA_TARGET_MS.medium,
    },
  };
  const slaResult = await Ticket.collection.updateMany({ slaDueAt: null }, [
    {
      $set: {
        slaDueAt: { $add: ["$createdAt", target] },
        slaAtRiskAt: { $add: ["$createdAt", { $multiply: [target, SLA_AT_RISK_SHARE] }] },
      },
    },
  ]);

  return { firstResponse, resolved, sla: slaResult.modifiedCount };
}
