import type { AiStatus, Role, TicketCategory, TicketEventType, TicketPriority, TicketStatus } from "./constants";

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface UserRef {
  id: string;
  name: string;
  email: string;
}

export interface TicketDTO {
  id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  category: TicketCategory | null;
  aiSummary: string | null;
  aiStatus: AiStatus;
  createdBy: UserRef | null;
  assignedTo: UserRef | null;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  slaDueAt: string | null;
  slaAtRiskAt: string | null;
  source: "web" | "email";
  createdAt: string;
  updatedAt: string;
}

export interface TicketListResponse {
  tickets: TicketDTO[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CommentDTO {
  id: string;
  body: string;
  internal: boolean;
  author: { id: string; name: string; role: Role } | null;
  createdAt: string;
}

export interface TicketEventDTO {
  id: string;
  type: TicketEventType;
  actor: { id: string; name: string; role: Role } | null;
  from: string | null;
  to: string | null;
  createdAt: string;
}

export interface ManagedUserDTO extends UserDTO {
  createdAt: string;
}

export interface ChatMessageDTO {
  id: string;
  body: string;
  author: { id: string; name: string; role: Role } | null;
  createdAt: string;
}

export type ChatStateDTO =
  | { status: "waiting" }
  | { status: "not_member"; assignee: string }
  | {
      status: "ready";
      messages: ChatMessageDTO[];
      realtime: { key: string; cluster: string; channel: string } | null;
    };

export interface CountByKey {
  key: string;
  count: number;
}

export interface DashboardStatsDTO {
  totals: { total: number; open: number; in_progress: number; resolved: number };
  avgFirstResponseMs: number | null;
  avgResolutionMs: number | null;
  respondedCount: number;
  resolvedCount: number;
  byCategory: CountByKey[];
  byPriority: CountByKey[];
  perDay: { date: string; count: number }[];
}

export interface NotificationDTO {
  id: string;
  type: "assigned" | "status_changed" | "comment" | "chat_message";
  message: string;
  ticketId: string;
  count: number;
  read: boolean;
  createdAt: string;
}

export interface NotificationListResponse {
  notifications: NotificationDTO[];
  unread: number;
}
