import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { connectDB } from "../db";
import { AppError } from "../http";
import { User } from "../models/User";
import { isStaff, type Role } from "../constants";
import { findTicketByExternalId, openTicket } from "./ticket.service";
import type { EmailTicketInput } from "../validators/integration";
import type { TicketDTO } from "../types";

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 5000;

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function verifyIntegrationSecret(provided: string | null): void {
  const expected = process.env.INTEGRATION_SECRET;
  if (!expected) throw new AppError(503, "Email integration is not configured");
  if (!provided || !timingSafeEqual(digest(provided), digest(expected))) {
    throw new AppError(401, "Invalid integration secret");
  }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function ticketTitleFromEmail(subject: string, body: string, from: string): string {
  const cleaned = subject.replace(/^(\s*(re|fw|fwd|aw)\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();
  if (cleaned.length >= 3) return truncate(cleaned, TITLE_MAX);
  const firstLine = body.split("\n").map((l) => l.trim()).find((l) => l.length >= 3);
  return truncate(firstLine ?? `Email from ${from}`, TITLE_MAX);
}

async function findOrCreateCustomer(address: string, name: string): Promise<{ id: string; created: boolean }> {
  const existing = await User.findOne({ email: address }).select("role").lean<{ _id: unknown; role: Role }>();
  if (existing) {
    if (isStaff(existing.role)) throw new AppError(422, "Emails from staff accounts can't open tickets");
    return { id: String(existing._id), created: false };
  }
  try {
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("base64url"), 10);
    const user = await User.create({ name, email: address, passwordHash, role: "customer" });
    return { id: String(user._id), created: true };
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return findOrCreateCustomer(address, name);
    throw err;
  }
}

export interface EmailTicketResult {
  ticket: TicketDTO;
  created: boolean;
  customerCreated: boolean;
}

export async function createTicketFromEmail(input: EmailTicketInput): Promise<EmailTicketResult> {
  await connectDB();

  if (input.messageId) {
    const existing = await findTicketByExternalId(input.messageId);
    if (existing) return { ticket: existing, created: false, customerCreated: false };
  }

  const address = input.from.address;
  const name = truncate(input.name || input.from.name || address.split("@")[0], 80);
  const customer = await findOrCreateCustomer(address, name);

  try {
    const ticket = await openTicket(
      customer.id,
      {
        title: ticketTitleFromEmail(input.subject, input.body, address),
        description: truncate(input.body, DESCRIPTION_MAX),
      },
      { source: "email", externalId: input.messageId },
    );
    return { ticket, created: true, customerCreated: customer.created };
  } catch (err) {
    if ((err as { code?: number }).code === 11000 && input.messageId) {
      const existing = await findTicketByExternalId(input.messageId);
      if (existing) return { ticket: existing, created: false, customerCreated: false };
    }
    throw err;
  }
}
