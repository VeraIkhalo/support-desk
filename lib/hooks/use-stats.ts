"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type { DashboardStatsDTO } from "@/lib/types";

export function useDashboardStats() {
  return useQuery({
    queryKey: ["admin", "stats"],
    queryFn: () => api<{ stats: DashboardStatsDTO }>("/api/admin/stats").then((r) => r.stats),
    refetchInterval: 60_000,
  });
}
