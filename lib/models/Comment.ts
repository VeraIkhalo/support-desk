import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const CommentSchema = new Schema(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    internal: { type: Boolean, default: false },
  },
  { timestamps: true },
);

CommentSchema.index({ ticket: 1, createdAt: 1 });

export type CommentFields = InferSchemaType<typeof CommentSchema>;

export const Comment: Model<CommentFields> =
  (models.Comment as Model<CommentFields>) || model("Comment", CommentSchema);
