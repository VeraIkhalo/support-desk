import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/jwt";

const AUTH_PAGES = ["/login", "/register"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const home = session?.role === "agent" ? "/agent" : "/tickets";

  if (pathname.startsWith("/api/")) {
    if (!session) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    return NextResponse.next();
  }

  if (AUTH_PAGES.includes(pathname) || pathname === "/") {
    if (session) return NextResponse.redirect(new URL(home, req.url));
    if (pathname === "/") return NextResponse.redirect(new URL("/login", req.url));
    return NextResponse.next();
  }

  if (!session) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/agent") && session.role !== "agent") {
    return NextResponse.redirect(new URL("/tickets", req.url));
  }
  if (pathname === "/tickets" && session.role === "agent") {
    return NextResponse.redirect(new URL("/agent", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/login", "/register", "/tickets/:path*", "/agent/:path*", "/api/tickets/:path*"],
};
