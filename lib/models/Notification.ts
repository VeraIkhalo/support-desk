import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { NOTIFICATION_TYPES } from "../constants";

const NINETY_DAYS_S = 90 * 24 * 60 * 60;

const NotificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    message: { type: String, required: true, maxlength: 300 },
    count: { type: Number, default: 1 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
);

NotificationSchema.index({ user: 1, createdAt: -1 });
NotificationSchema.index({ user: 1, readAt: 1 });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NINETY_DAYS_S });

export type NotificationFields = InferSchemaType<typeof NotificationSchema>;

export const Notification: Model<NotificationFields> =
  (models.Notification as Model<NotificationFields>) || model("Notification", NotificationSchema);
