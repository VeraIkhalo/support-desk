"use client";
import { useState } from "react";

export interface BarDatum {
  key: string;
  label: string;
  count: number;
}

function share(count: number, total: number): string {
  return total ? `${Math.round((count / total) * 100)}%` : "0%";
}

export function HorizontalBars({ data, caption }: { data: BarDatum[]; caption: string }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const [active, setActive] = useState<string | null>(null);

  return (
    <div className="viz-root space-y-2">
      <ul className="space-y-1" aria-label={caption}>
        {data.map((d) => (
          <li
            key={d.key}
            className={`grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-3 rounded-md px-1 py-1 text-sm ${active === d.key ? "bg-base-200" : ""}`}
            onMouseEnter={() => setActive(d.key)}
            onMouseLeave={() => setActive(null)}
            title={`${d.label}: ${d.count} ${d.count === 1 ? "ticket" : "tickets"} (${share(d.count, total)})`}
          >
            <span className="truncate opacity-80">{d.label}</span>
            <span className="h-3 w-full">
              <span
                className="block h-full rounded-r-[4px]"
                style={{
                  width: d.count ? `max(${(d.count / max) * 100}%, 3px)` : "0",
                  background: "var(--viz-series-1)",
                }}
              />
            </span>
            <span className="text-right tabular-nums">
              {d.count}
              {active === d.key && <span className="ml-1 text-xs opacity-60">{share(d.count, total)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <DataTable caption={caption} headers={["", "Tickets"]} rows={data.map((d) => [d.label, String(d.count)])} />
    </div>
  );
}

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

export function DailyColumns({ data, caption }: { data: { date: string; count: number }[]; caption: string }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const [active, setActive] = useState<number | null>(null);
  const hovered = active === null ? null : data[active];
  const ticks = [0, Math.floor((data.length - 1) / 2), data.length - 1];

  return (
    <div className="viz-root space-y-2">
      <div className="flex h-5 items-baseline justify-between text-xs">
        <span className="opacity-60">Max {max} per day</span>
        {hovered && (
          <span>
            <span className="opacity-70">{shortDate(hovered.date)}: </span>
            <span className="font-semibold tabular-nums">{hovered.count}</span> {hovered.count === 1 ? "ticket" : "tickets"}
          </span>
        )}
      </div>
      <div
        className="relative flex h-40 items-end gap-[2px] border-b"
        style={{ borderColor: "var(--viz-grid)" }}
        role="img"
        aria-label={`${caption}. ${data.reduce((s, d) => s + d.count, 0)} tickets in total.`}
        onMouseLeave={() => setActive(null)}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed" style={{ borderColor: "var(--viz-grid)" }} />
        {data.map((d, i) => (
          <div
            key={d.date}
            className={`flex h-full flex-1 items-end ${active === i ? "bg-base-200" : ""}`}
            onMouseEnter={() => setActive(i)}
          >
            <div
              className="w-full rounded-t-[4px]"
              style={{
                height: d.count ? `max(${(d.count / max) * 100}%, 2px)` : "0",
                background: "var(--viz-series-1)",
                opacity: active === null || active === i ? 1 : 0.55,
              }}
            />
          </div>
        ))}
      </div>
      <div className="relative h-4 text-xs opacity-60">
        {ticks.map((i) => (
          <span
            key={i}
            className="absolute whitespace-nowrap"
            style={{
              left: `${((i + 0.5) / data.length) * 100}%`,
              transform: i === 0 ? "translateX(-25%)" : i === data.length - 1 ? "translateX(-75%)" : "translateX(-50%)",
            }}
          >
            {data[i] && shortDate(data[i].date)}
          </span>
        ))}
      </div>
      <DataTable
        caption={caption}
        headers={["Day", "Tickets"]}
        rows={data.filter((d) => d.count > 0).map((d) => [shortDate(d.date), String(d.count)])}
        emptyMessage="No tickets in this period."
      />
    </div>
  );
}

function DataTable({
  caption,
  headers,
  rows,
  emptyMessage,
}: {
  caption: string;
  headers: string[];
  rows: string[][];
  emptyMessage?: string;
}) {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer opacity-60 hover:opacity-100">Show as table</summary>
      {rows.length === 0 ? (
        <p className="mt-2 opacity-70">{emptyMessage}</p>
      ) : (
        <table className="table table-xs mt-2">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>{headers.map((h, i) => <th key={i}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                <td>{r[0]}</td>
                <td className="tabular-nums">{r[1]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
