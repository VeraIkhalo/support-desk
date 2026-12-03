import { Schema, model, models, type InferSchemaType, type Model } from "mongoose";
import { ROLES } from "../constants";

const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: "customer", required: true },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof UserSchema> & { _id: Schema.Types.ObjectId };

export const User: Model<InferSchemaType<typeof UserSchema>> =
  (models.User as Model<InferSchemaType<typeof UserSchema>>) || model("User", UserSchema);
