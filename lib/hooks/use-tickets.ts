"use client";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { api } from "../api-client";
import type { TicketDTO, TicketEventDTO, TicketListResponse } from "../types";
import type { TicketPriority, TicketStatus } from "../constants";

export interface TicketFilters {
  status?: TicketStatus | "";
  priority?: TicketPriority | "";
  assignee?: "me" | "unassigned" | "";
  sla?: "breached" | "at_risk" | "";
  page?: number;
}

export const ticketKeys = {
  all: ["tickets"] as const,
  list: (f: TicketFilters) => ["tickets", "list", f] as const,
  detail: (id: string) => ["tickets", "detail", id] as const,
  events: (id: string) => ["tickets", "events", id] as const,
};

export function useTickets(filters: TicketFilters = {}) {
  const qs = new URLSearchParams();
  if (filters.status) qs.set("status", filters.status);
  if (filters.priority) qs.set("priority", filters.priority);
  if (filters.assignee) qs.set("assignee", filters.assignee);
  if (filters.sla) qs.set("sla", filters.sla);
  if (filters.page) qs.set("page", String(filters.page));
  return useQuery({
    queryKey: ticketKeys.list(filters),
    queryFn: () => api<TicketListResponse>(`/api/tickets?${qs}`),
    placeholderData: keepPreviousData,
  });
}

export function useTicket(id: string) {
  return useQuery({
    queryKey: ticketKeys.detail(id),
    queryFn: () => api<{ ticket: TicketDTO }>(`/api/tickets/${id}`).then((r) => r.ticket),
  });
}

export function useCreateTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { title: string; description: string }) =>
      api<{ ticket: TicketDTO }>("/api/tickets", { method: "POST", json: input }).then((r) => r.ticket),
    onSuccess: () => qc.invalidateQueries({ queryKey: ticketKeys.all }),
  });
}

export function useTicketEvents(id: string, enabled = true) {
  return useQuery({
    queryKey: ticketKeys.events(id),
    queryFn: () => api<{ events: TicketEventDTO[] }>(`/api/tickets/${id}/events`).then((r) => r.events),
    enabled,
  });
}

export interface TicketUpdate {
  id: string;
  status?: TicketStatus;
  assignedTo?: string | null;
}

export function useUpdateTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...changes }: TicketUpdate) =>
      api<{ ticket: TicketDTO }>(`/api/tickets/${id}`, { method: "PATCH", json: changes }).then((r) => r.ticket),
    onSuccess: (ticket) => {
      qc.setQueryData(ticketKeys.detail(ticket.id), ticket);
      qc.invalidateQueries({ queryKey: ["tickets", "list"] });
      qc.invalidateQueries({ queryKey: ticketKeys.events(ticket.id) });
    },
  });
}
