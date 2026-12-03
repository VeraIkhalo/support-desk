import { z } from "zod";

function parseAddress(raw: string): { address: string; name: string | null } {
  const match = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (match) return { address: match[2].trim().toLowerCase(), name: match[1].trim() || null };
  return { address: raw.trim().toLowerCase(), name: null };
}

export const emailTicketSchema = z.object({
  from: z
    .string()
    .trim()
    .min(3)
    .max(320)
    .transform((raw, ctx) => {
      const parsed = parseAddress(raw);
      if (!z.email().safeParse(parsed.address).success) {
        ctx.addIssue({ code: "custom", message: "A valid sender email is required" });
        return z.NEVER;
      }
      return parsed;
    }),
  name: z.string().trim().max(80).optional(),
  subject: z.string().trim().max(500).default(""),
  body: z.string().trim().min(1, "Email body is empty").max(100_000),
  messageId: z.string().trim().min(1).max(300).optional(),
});
export type EmailTicketInput = z.infer<typeof emailTicketSchema>;
