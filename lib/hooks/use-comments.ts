"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api-client";
import type { CommentDTO } from "../types";
import { ticketKeys } from "./use-tickets";

export const commentKeys = {
  list: (ticketId: string) => ["tickets", "comments", ticketId] as const,
};

export function useComments(ticketId: string) {
  return useQuery({
    queryKey: commentKeys.list(ticketId),
    queryFn: () => api<{ comments: CommentDTO[] }>(`/api/tickets/${ticketId}/comments`).then((r) => r.comments),
  });
}

export function useAddComment(ticketId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; internal: boolean }) =>
      api<{ comment: CommentDTO }>(`/api/tickets/${ticketId}/comments`, { method: "POST", json: input }).then(
        (r) => r.comment,
      ),
    onSuccess: (comment) => {
      qc.setQueryData<CommentDTO[]>(commentKeys.list(ticketId), (old) => [...(old ?? []), comment]);
      qc.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
      qc.invalidateQueries({ queryKey: ["tickets", "list"] });
      qc.invalidateQueries({ queryKey: ticketKeys.events(ticketId) });
    },
  });
}

export function useSuggestReply(ticketId: string) {
  return useMutation({
    mutationFn: () => api<{ draft: string }>(`/api/tickets/${ticketId}/suggest-reply`, { method: "POST" }).then((r) => r.draft),
  });
}
