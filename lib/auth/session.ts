import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession, verifySession, type SessionPayload } from "./jwt";
import type { Role } from "../constants";
import { AppError } from "../http";
import { connectDB } from "../db";
import { User } from "../models/User";

export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export async function requireSession(roles?: readonly Role[]): Promise<SessionPayload> {
  const token = await getSession();
  if (!token) throw new AppError(401, "Not authenticated");

  await connectDB();
  const user = await User.findById(token.sub).select("name email role").lean();
  if (!user) {
    await clearSessionCookie();
    throw new AppError(401, "Not authenticated");
  }

  const session: SessionPayload = { sub: token.sub, role: user.role as Role, name: user.name, email: user.email };
  if (session.role !== token.role || session.name !== token.name) await setSessionCookie(session);

  if (roles && !roles.includes(session.role)) throw new AppError(403, "Forbidden");
  return session;
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSession(payload);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
