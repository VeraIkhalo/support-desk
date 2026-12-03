import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const ChatMessageSchema = new Schema(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

ChatMessageSchema.index({ ticket: 1, createdAt: 1 });

export type ChatMessageFields = InferSchemaType<typeof ChatMessageSchema>;

export const ChatMessage: Model<ChatMessageFields> =
  (models.ChatMessage as Model<ChatMessageFields>) || model("ChatMessage", ChatMessageSchema);
