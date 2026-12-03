"use client";
import Link from "next/link";
import { useDashboardStats } from "@/lib/hooks/use-stats";
import { CATEGORY_LABELS, type TicketCategory, type TicketPriority } from "@/lib/constants";
import { formatDuration } from "@/lib/format";
import { DailyColumns, HorizontalBars } from "@/components/admin/Charts";
import ErrorState from "@/components/states/ErrorState";

const PRIORITY_LABELS: Record<TicketPriority, string> = { high: "High", medium: "Medium", low: "Low" };

function StatCard({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const body = (
    <div className="card-body gap-1 p-4">
      <span className="text-sm opacity-70">{label}</span>
      <span className="text-2xl font-bold tabular-nums">{value}</span>
      {hint && <span className="text-xs opacity-60">{hint}</span>}
    </div>
  );
  return href ? (
    <Link href={href} className="card bg-base-100 shadow-sm transition hover:shadow-md">
      {body}
    </Link>
  ) : (
    <div className="card bg-base-100 shadow-sm">{body}</div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card bg-base-100 shadow-sm">
      <div className="card-body gap-3 p-5">
        <h2 className="font-semibold">{title}</h2>
        {children}
      </div>
    </section>
  );
}

export default function AdminDashboardPage() {
  const { data: stats, isPending, isError, error, refetch } = useDashboardStats();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-sm opacity-70">How the support queue is doing. Updates every minute.</p>
      </div>

      {isPending ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-24" />)}
          <div className="skeleton col-span-full h-64" />
        </div>
      ) : isError ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Total tickets" value={String(stats.totals.total)} href="/agent" />
            <StatCard label="Open" value={String(stats.totals.open)} href="/agent?status=open" />
            <StatCard label="In progress" value={String(stats.totals.in_progress)} href="/agent?status=in_progress" />
            <StatCard label="Resolved" value={String(stats.totals.resolved)} href="/agent?status=resolved" />
            <StatCard
              label="Avg first response"
              value={formatDuration(stats.avgFirstResponseMs)}
              hint={`across ${stats.respondedCount} answered tickets`}
            />
            <StatCard
              label="Avg resolution time"
              value={formatDuration(stats.avgResolutionMs)}
              hint={`across ${stats.resolvedCount} resolved tickets`}
            />
          </div>

          <Panel title="Tickets created per day (last 30 days)">
            <DailyColumns data={stats.perDay} caption="Tickets created per day over the last 30 days" />
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Tickets by category">
              <HorizontalBars
                caption="Tickets by category"
                data={stats.byCategory.map((c) => ({
                  key: c.key,
                  label: CATEGORY_LABELS[c.key as TicketCategory] ?? "Uncategorized",
                  count: c.count,
                }))}
              />
            </Panel>
            <Panel title="Tickets by urgency">
              <HorizontalBars
                caption="Tickets by urgency"
                data={[...stats.byPriority].reverse().map((p) => ({
                  key: p.key,
                  label: PRIORITY_LABELS[p.key as TicketPriority] ?? p.key,
                  count: p.count,
                }))}
              />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
