"use client";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api-client";
import type { ManagedUserDTO, UserDTO, UserRef } from "../types";
import type { Role } from "../constants";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ user: UserDTO }>("/api/auth/me").then((r) => r.user),
    staleTime: 60_000,
  });
}

export function useAssignableStaff(enabled = true) {
  return useQuery({
    queryKey: ["users", "assignable"],
    queryFn: () => api<{ users: UserRef[] }>("/api/users/assignable").then((r) => r.users),
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useUsers(filters: { role?: Role | ""; q?: string }) {
  const qs = new URLSearchParams();
  if (filters.role) qs.set("role", filters.role);
  if (filters.q) qs.set("q", filters.q);
  return useQuery({
    queryKey: ["users", "list", filters],
    queryFn: () => api<{ users: ManagedUserDTO[] }>(`/api/users?${qs}`).then((r) => r.users),
    placeholderData: keepPreviousData,
  });
}

export function useUpdateUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      api<{ user: ManagedUserDTO }>(`/api/users/${id}`, { method: "PATCH", json: { role } }).then((r) => r.user),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
}
