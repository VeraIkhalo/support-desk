import Link from "next/link";
import type { SessionPayload } from "@/lib/auth/jwt";
import LogoutButton from "./LogoutButton";

export default function Navbar({ session }: { session: SessionPayload | null }) {
  const home = session?.role === "agent" ? "/agent" : session ? "/tickets" : "/login";
  return (
    <header className="navbar bg-base-100 border-b border-base-300 px-4 sm:px-6">
      <div className="flex-1">
        <Link href={home} className="flex items-center gap-2 text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-content">SD</span>
          <span className="hidden sm:inline">SupportDesk <span className="font-normal opacity-60">Lite</span></span>
        </Link>
      </div>
      {session ? (
        <div className="flex items-center gap-3">
          <div className="hidden text-right leading-tight sm:block">
            <div className="text-sm font-medium">{session.name}</div>
            <div className="text-xs opacity-60">{session.email}</div>
          </div>
          <span className={`badge ${session.role === "agent" ? "badge-secondary" : "badge-ghost"}`}>
            {session.role}
          </span>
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
