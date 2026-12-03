import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { TICKET_EVENT_TYPES } from "../constants";

const TicketEventSchema = new Schema(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    type: { type: String, enum: TICKET_EVENT_TYPES, required: true },
    from: { type: String, default: null },
    to: { type: String, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

TicketEventSchema.index({ ticket: 1, createdAt: 1 });

export type TicketEventFields = InferSchemaType<typeof TicketEventSchema>;

export const TicketEvent: Model<TicketEventFields> =
  (models.TicketEvent as Model<TicketEventFields>) || model("TicketEvent", TicketEventSchema);
