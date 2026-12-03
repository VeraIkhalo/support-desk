import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signSession, verifySession } from "@/lib/auth/jwt";

const payload = { sub: "user-1", role: "agent" as const, name: "Alex", email: "alex@test.com" };

describe("session tokens", () => {
  it("round-trips a session payload", async () => {
    const token = await signSession(payload);
    expect(await verifySession(token)).toEqual(payload);
  });

  it("rejects a tampered token", async () => {
    const token = await signSession(payload);
    const [header, , signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, sub: "someone-else" })).toString("base64url");
    expect(await verifySession(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it("rejects tokens signed with another secret", async () => {
    const token = await new SignJWT({ role: "agent" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user-1")
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("a-completely-different-secret-value-123456"));
    expect(await verifySession(token)).toBeNull();
  });

  it("rejects expired tokens and unknown roles", async () => {
    const key = new TextEncoder().encode(process.env.JWT_SECRET);
    const expired = await new SignJWT({ role: "customer" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user-1")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);
    const badRole = await new SignJWT({ role: "superuser" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user-1")
      .setExpirationTime("1h")
      .sign(key);
    expect(await verifySession(expired)).toBeNull();
    expect(await verifySession(badRole)).toBeNull();
    expect(await verifySession(undefined)).toBeNull();
  });
});
