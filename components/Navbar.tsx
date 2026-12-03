import Link from "next/link";
import type { SessionPayload } from "@/lib/auth/jwt";
import { ROLE_LABELS, homePathFor, isStaff } from "@/lib/constants";
import LogoutButton from "./LogoutButton";
import NotificationBell from "./NotificationBell";

const roleBadge = { customer: "badge-ghost", agent: "badge-secondary", admin: "badge-accent" } as const;

export default function Navbar({ session }: { session: SessionPayload | null }) {
  const home = session ? homePathFor(session.role) : "/login";
  return (
    <header className="navbar bg-base-100 border-b border-base-300 px-4 sm:px-6">
      <div className="flex flex-1 items-center gap-4">
        <Link href={home} className="flex items-center gap-2 text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-content">SD</span>
          <span className="hidden sm:inline">SupportDesk <span className="font-normal opacity-60">Lite</span></span>
        </Link>
        {session && isStaff(session.role) && (
          <nav className="flex gap-1">
            {session.role === "admin" && (
              <Link href="/admin" className="btn btn-ghost btn-sm">Dashboard</Link>
            )}
            <Link href="/agent" className="btn btn-ghost btn-sm">Tickets</Link>
            {session.role === "admin" && (
              <Link href="/admin/users" className="btn btn-ghost btn-sm">Users</Link>
            )}
          </nav>
        )}
      </div>
      {session ? (
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden text-right leading-tight sm:block">
            <div className="text-sm font-medium">{session.name}</div>
            <div className="text-xs opacity-60">{session.email}</div>
          </div>
          <span className={`badge hidden sm:inline-flex ${roleBadge[session.role]}`}>{ROLE_LABELS[session.role]}</span>
          <NotificationBell />
          <LogoutButton />
        </div>
      ) : (
        <div className="flex gap-2">
          <Link href="/login" className="btn btn-ghost btn-sm">Log in</Link>
          <Link href="/register" className="btn btn-primary btn-sm">Sign up</Link>
        </div>
      )}
    </header>
  );
}
