import { z } from "zod";

export const sendChatMessageSchema = z.object({
  body: z.string().trim().min(1, "Message can't be empty").max(2000, "Messages are limited to 2000 characters"),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;

export const realtimeAuthSchema = z.object({
  socketId: z.string().regex(/^\d+\.\d+$/, "Invalid socket id"),
  channelName: z.string().regex(/^private-ticket-[a-f\d]{24}$/i, "Unknown channel"),
});
export type RealtimeAuthInput = z.infer<typeof realtimeAuthSchema>;
