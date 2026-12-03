import { z } from "zod";

export const createCommentSchema = z.object({
  body: z.string().trim().min(1, "Write a message first").max(2000, "Keep it under 2000 characters"),
  internal: z.boolean().default(false),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
