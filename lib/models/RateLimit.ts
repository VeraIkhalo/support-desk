import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";

const RateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, required: true, default: 0 },
  resetAt: { type: Date, required: true },
});

RateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export type RateLimitFields = InferSchemaType<typeof RateLimitSchema>;

export const RateLimit: Model<RateLimitFields> =
  (models.RateLimit as Model<RateLimitFields>) || model("RateLimit", RateLimitSchema);
