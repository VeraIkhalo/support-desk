import "server-only";
import OpenAI from "openai";
import { z } from "zod";
import { env } from "../env";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "../constants";

const AI_TIMEOUT_MS = 8000;

const triageSchema = z.object({
  category: z.enum(TICKET_CATEGORIES).catch("general"),
  urgency: z.enum(TICKET_PRIORITIES).catch("medium"),
  summary: z.string().trim().min(1).max(200),
});
export type TriageResult = z.infer<typeof triageSchema>;

let client: OpenAI | null = null;
function getClient(): OpenAI | null {
  if (!env.AI_API_KEY) return null;
  client ??= new OpenAI({ apiKey: env.AI_API_KEY, baseURL: env.AI_BASE_URL, timeout: AI_TIMEOUT_MS, maxRetries: 0 });
  return client;
}

const SYSTEM_PROMPT = `You triage customer support tickets.
Return ONLY a JSON object with keys:
- "category": one of ${TICKET_CATEGORIES.map((c) => `"${c}"`).join(", ")}
- "urgency": one of "low", "medium", "high" (high = outage, data loss, security, payment blocked; low = question or cosmetic)
- "summary": a single neutral sentence (max 20 words) summarizing the issue.`;

export async function triageTicket(title: string, description: string): Promise<TriageResult | null> {
  const openai = getClient();
  if (!openai) {
    console.warn("[ai] AI_API_KEY not set; skipping triage");
    return null;
  }

  try {
    const completion = await openai.chat.completions.create(
      {
        model: env.AI_MODEL,
        response_format: { type: "json_object" },
        temperature: 0,
        max_tokens: 150,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `Title: ${title.slice(0, 200)}\n\nDescription:\n${description.slice(0, 2000)}`,
          },
        ],
      },
      { signal: AbortSignal.timeout(AI_TIMEOUT_MS) },
    );

    const raw = completion.choices[0]?.message?.content?.replace(/^```(?:json)?\s*|\s*```$/g, "");
    if (!raw) return null;
    const parsed = triageSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      console.warn("[ai] invalid triage output", parsed.error.issues);
      return null;
    }
    return parsed.data;
  } catch (err) {
    console.warn("[ai] triage failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
