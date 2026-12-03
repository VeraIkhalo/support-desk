import "server-only";
import type { PipelineStage } from "mongoose";
import { connectDB } from "../db";
import { Ticket } from "../models/Ticket";
import { AppError } from "../http";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "../constants";
import type { SessionPayload } from "../auth/jwt";
import type { CountByKey, DashboardStatsDTO } from "../types";

const DAY_MS = 24 * 60 * 60 * 1000;
export const TREND_DAYS = 30;

type FacetResult = {
  status: { _id: string; count: number }[];
  firstResponse: { avg: number; count: number }[];
  resolution: { avg: number; count: number }[];
  category: { _id: string | null; count: number }[];
  priority: { _id: string; count: number }[];
  perDay: { _id: string; count: number }[];
};

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function trendStart(now: Date): Date {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return new Date(today.getTime() - (TREND_DAYS - 1) * DAY_MS);
}

export function fillDays(rows: { _id: string; count: number }[], now: Date): { date: string; count: number }[] {
  const counts = new Map(rows.map((r) => [r._id, r.count]));
  const start = trendStart(now).getTime();
  return Array.from({ length: TREND_DAYS }, (_, i) => {
    const date = utcDay(new Date(start + i * DAY_MS));
    return { date, count: counts.get(date) ?? 0 };
  });
}

function withAllKeys(rows: { _id: string | null; count: number }[], keys: readonly string[], fallback?: string): CountByKey[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = r._id ?? fallback ?? "unknown";
    counts.set(key, (counts.get(key) ?? 0) + r.count);
  }
  const ordered = keys.map((key) => ({ key, count: counts.get(key) ?? 0 }));
  const extra = [...counts.entries()].filter(([k]) => !keys.includes(k)).map(([key, count]) => ({ key, count }));
  return [...ordered, ...extra];
}

export function buildStatsPipeline(now: Date): PipelineStage[] {
  return [
    {
      $facet: {
        status: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        firstResponse: [
          { $match: { firstResponseAt: { $ne: null } } },
          { $group: { _id: null, avg: { $avg: { $subtract: ["$firstResponseAt", "$createdAt"] } }, count: { $sum: 1 } } },
        ],
        resolution: [
          { $match: { status: "resolved", resolvedAt: { $ne: null } } },
          { $group: { _id: null, avg: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } }, count: { $sum: 1 } } },
        ],
        category: [{ $group: { _id: "$category", count: { $sum: 1 } } }],
        priority: [{ $group: { _id: "$priority", count: { $sum: 1 } } }],
        perDay: [
          { $match: { createdAt: { $gte: trendStart(now) } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } }, count: { $sum: 1 } } },
        ],
      },
    },
  ];
}

export async function getDashboardStats(user: SessionPayload, now = new Date()): Promise<DashboardStatsDTO> {
  if (user.role !== "admin") throw new AppError(403, "Only admins can view the dashboard");
  await connectDB();

  const [facets] = await Ticket.aggregate<FacetResult>(buildStatsPipeline(now));
  const byStatus = new Map(facets.status.map((s) => [s._id, s.count]));
  const open = byStatus.get("open") ?? 0;
  const inProgress = byStatus.get("in_progress") ?? 0;
  const resolved = byStatus.get("resolved") ?? 0;

  return {
    totals: { total: open + inProgress + resolved, open, in_progress: inProgress, resolved },
    avgFirstResponseMs: facets.firstResponse[0] ? Math.round(facets.firstResponse[0].avg) : null,
    avgResolutionMs: facets.resolution[0] ? Math.round(facets.resolution[0].avg) : null,
    respondedCount: facets.firstResponse[0]?.count ?? 0,
    resolvedCount: facets.resolution[0]?.count ?? 0,
    byCategory: withAllKeys(facets.category, TICKET_CATEGORIES, "uncategorized"),
    byPriority: withAllKeys(facets.priority, TICKET_PRIORITIES),
    perDay: fillDays(facets.perDay, now),
  };
}
