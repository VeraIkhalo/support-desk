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

const DRAFT_TIMEOUT_MS = 15000;
const MAX_DRAFT_CHARS = 2000;

export interface ConversationMessage {
  author: string;
  role: "customer" | "staff";
  internal: boolean;
  text: string;
}

export interface DraftReplyInput {
  agentName: string;
  ticket: { title: string; description: string; category: string | null; status: string };
  customerName: string;
  messages: ConversationMessage[];
}

const DRAFT_SYSTEM_PROMPT = `You help support agents write replies to customers.
Write the next reply from the agent to the customer, in plain text, ready to send.
- Be warm, clear and concise (under 150 words). No subject line, no markdown.
- Answer what the customer asked most recently; ask for missing details if needed.
- Never promise refunds, timelines or fixes that the conversation does not confirm.
- Messages marked INTERNAL are private staff notes: use them as context but never quote or reveal them.
- Sign off with the agent's first name.`;

export function isAiConfigured(): boolean {
  return Boolean(env.AI_API_KEY);
}

export function buildDraftPrompt(input: DraftReplyInput): string {
  const lines = input.messages.slice(-12).map((m) => {
    const label = m.internal ? "INTERNAL NOTE" : m.role === "customer" ? "CUSTOMER" : "AGENT";
    return `[${label}] ${m.author}: ${m.text.slice(0, 1000)}`;
  });
  return [
    `Agent: ${input.agentName}`,
    `Customer: ${input.customerName}`,
    `Ticket: ${input.ticket.title.slice(0, 200)}`,
    `Category: ${input.ticket.category ?? "unknown"} | Status: ${input.ticket.status}`,
    "",
    "Original request:",
    input.ticket.description.slice(0, 2000),
    "",
    "Conversation so far (oldest first):",
    lines.length ? lines.join("\n") : "(no replies yet)",
  ].join("\n");
}

export async function draftReply(input: DraftReplyInput): Promise<string | null> {
  const openai = getClient();
  if (!openai) return null;

  try {
    const completion = await openai.chat.completions.create(
      {
        model: env.AI_MODEL,
        temperature: 0.4,
        max_tokens: 400,
        messages: [
          { role: "system", content: DRAFT_SYSTEM_PROMPT },
          { role: "user", content: buildDraftPrompt(input) },
        ],
      },
      { timeout: DRAFT_TIMEOUT_MS, signal: AbortSignal.timeout(DRAFT_TIMEOUT_MS) },
    );
    const text = completion.choices[0]?.message?.content?.trim();
    return text ? text.slice(0, MAX_DRAFT_CHARS) : null;
  } catch (err) {
    console.warn("[ai] reply draft failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
