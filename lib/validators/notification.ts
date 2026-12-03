import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const markNotificationsReadSchema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ ids: z.array(objectId).min(1).max(100) }),
]);
export type MarkNotificationsReadInput = z.infer<typeof markNotificationsReadSchema>;
