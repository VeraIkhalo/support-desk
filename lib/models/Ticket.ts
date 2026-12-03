import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { AI_STATUSES, TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SOURCES, TICKET_STATUSES } from "../constants";

const TicketSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    status: { type: String, enum: TICKET_STATUSES, default: "open", required: true },
    priority: { type: String, enum: TICKET_PRIORITIES, default: "medium", required: true },
    category: { type: String, enum: [...TICKET_CATEGORIES, null], default: null },
    aiSummary: { type: String, default: null, maxlength: 300 },
    aiStatus: { type: String, enum: AI_STATUSES, default: "pending" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    slaDueAt: { type: Date, default: null },
    slaAtRiskAt: { type: Date, default: null },
    source: { type: String, enum: TICKET_SOURCES, default: "web" },
    externalId: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);

TicketSchema.index({ status: 1 });
TicketSchema.index({ priority: 1 });
TicketSchema.index({ createdAt: -1 });
TicketSchema.index({ status: 1, priority: 1, createdAt: -1 });
TicketSchema.index({ createdBy: 1, createdAt: -1 });
TicketSchema.index({ slaDueAt: 1, firstResponseAt: 1 });
TicketSchema.index({ externalId: 1 }, { unique: true, partialFilterExpression: { externalId: { $type: "string" } } });

export type TicketFields = InferSchemaType<typeof TicketSchema>;

export const Ticket: Model<TicketFields> =
  (models.Ticket as Model<TicketFields>) || model("Ticket", TicketSchema);
