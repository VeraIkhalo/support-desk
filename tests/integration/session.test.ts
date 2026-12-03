import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { SESSION_COOKIE, signSession, verifySession } from "@/lib/auth/jwt";
import { User } from "@/lib/models/User";

const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const { requireSession } = await import("@/lib/auth/session");

setupTestDb();

beforeEach(() => jar.clear());

describe("requireSession", () => {
  it("rejects requests without a session", async () => {
    await expect(requireSession()).rejects.toMatchObject({ status: 401 });
  });

  it("uses the current role from the database, not the one in the token", async () => {
    const { user, session } = await createUser("agent");
    jar.set(SESSION_COOKIE, await signSession(session));
    await User.updateOne({ _id: user._id }, { role: "customer" });

    await expect(requireSession(["agent", "admin"])).rejects.toMatchObject({ status: 403 });
    expect((await verifySession(jar.get(SESSION_COOKIE)))?.role).toBe("customer");
  });

  it("picks up a promotion straight away", async () => {
    const { user, session } = await createUser("agent");
    jar.set(SESSION_COOKIE, await signSession(session));
    await User.updateOne({ _id: user._id }, { role: "admin" });

    expect((await requireSession(["admin"])).role).toBe("admin");
  });

  it("logs out users who no longer exist", async () => {
    const { user, session } = await createUser("customer");
    jar.set(SESSION_COOKIE, await signSession(session));
    await User.deleteOne({ _id: user._id });

    await expect(requireSession()).rejects.toMatchObject({ status: 401 });
    expect(jar.has(SESSION_COOKIE)).toBe(false);
  });
});
