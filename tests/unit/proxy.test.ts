import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { SESSION_COOKIE, signSession } from "@/lib/auth/jwt";
import type { Role } from "@/lib/constants";

async function request(path: string, role?: Role) {
  const headers = new Headers();
  if (role) {
    const token = await signSession({ sub: "u1", role, name: "Test", email: "t@test.com" });
    headers.set("cookie", `${SESSION_COOKIE}=${token}`);
  }
  return proxy(new NextRequest(new URL(path, "http://localhost:3000"), { headers }));
}

function location(res: Response) {
  const value = res.headers.get("location");
  return value ? new URL(value).pathname + new URL(value).search : null;
}

describe("proxy route protection", () => {
  it("sends signed-out visitors to login, remembering where they were going", async () => {
    const res = await request("/agent");
    expect(res.status).toBe(307);
    expect(location(res)).toBe("/login?next=%2Fagent");
  });

  it("returns 401 JSON for signed-out API calls", async () => {
    const res = await request("/api/tickets");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Not authenticated" });
  });

  it("keeps customers out of the agent dashboard", async () => {
    expect(location(await request("/agent", "customer"))).toBe("/tickets");
  });

  it("sends agents from the customer list to their dashboard", async () => {
    expect(location(await request("/tickets", "agent"))).toBe("/agent");
  });

  it("lets agents open individual tickets", async () => {
    const res = await request("/tickets/abc123", "agent");
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects signed-in users away from the login page", async () => {
    expect(location(await request("/login", "agent"))).toBe("/agent");
    expect(location(await request("/login", "customer"))).toBe("/tickets");
  });
});

describe("admin routes", () => {
  it("lets admins into the admin area and the agent dashboard", async () => {
    expect((await request("/admin/users", "admin")).headers.get("location")).toBeNull();
    expect((await request("/agent", "admin")).headers.get("location")).toBeNull();
  });

  it("keeps agents and customers out of the admin area", async () => {
    expect(location(await request("/admin/users", "agent"))).toBe("/agent");
    expect(location(await request("/admin/users", "customer"))).toBe("/tickets");
  });

  it("sends admins to the ticket dashboard after login", async () => {
    expect(location(await request("/login", "admin"))).toBe("/agent");
  });
});
