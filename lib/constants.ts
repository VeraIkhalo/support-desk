export const ROLES = ["customer", "agent", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = ["agent", "admin"] as const satisfies readonly Role[];

export function isStaff(role: Role | undefined | null): boolean {
  return role === "agent" || role === "admin";
}

export function homePathFor(role: Role): string {
  if (role === "admin") return "/admin";
  return isStaff(role) ? "/agent" : "/tickets";
}

export const TICKET_STATUSES = ["open", "in_progress", "resolved"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ["low", "medium", "high"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_CATEGORIES = [
  "billing",
  "technical",
  "account",
  "feature_request",
  "general",
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const AI_STATUSES = ["pending", "completed", "failed"] as const;
export type AiStatus = (typeof AI_STATUSES)[number];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
};

export const CATEGORY_LABELS: Record<TicketCategory, string> = {
  billing: "Billing",
  technical: "Technical",
  account: "Account",
  feature_request: "Feature request",
  general: "General",
};

export const ROLE_LABELS: Record<Role, string> = {
  customer: "Customer",
  agent: "Agent",
  admin: "Admin",
};

export const TICKET_EVENT_TYPES = [
  "created",
  "assigned",
  "unassigned",
  "status_changed",
  "note_added",
] as const;
export type TicketEventType = (typeof TICKET_EVENT_TYPES)[number];

export const NOTIFICATION_TYPES = ["assigned", "status_changed", "comment", "chat_message"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const TICKET_SOURCES = ["web", "email"] as const;
export type TicketSource = (typeof TICKET_SOURCES)[number];
