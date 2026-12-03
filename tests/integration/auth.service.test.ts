import { describe, expect, it } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { authenticate, registerCustomer } from "@/lib/services/auth.service";
import { User } from "@/lib/models/User";

setupTestDb();

describe("auth service", () => {
  it("registers new users as customers with a hashed password", async () => {
    const user = await registerCustomer({ name: "Vera", email: "vera@test.com", password: "password123" });
    expect(user).toMatchObject({ email: "vera@test.com", role: "customer" });

    const stored = await User.findOne({ email: "vera@test.com" }).select("+passwordHash").lean();
    expect(stored?.passwordHash).toBeDefined();
    expect(stored?.passwordHash).not.toBe("password123");
  });

  it("rejects duplicate emails", async () => {
    await registerCustomer({ name: "Vera", email: "dup@test.com", password: "password123" });
    await expect(
      registerCustomer({ name: "Other", email: "dup@test.com", password: "password123" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("authenticates with the right password", async () => {
    await createUser("agent", { email: "agent@test.com", password: "secret-pass" });
    const user = await authenticate({ email: "agent@test.com", password: "secret-pass" });
    expect(user.role).toBe("agent");
  });

  it("gives the same error for a wrong password and an unknown email", async () => {
    await createUser("customer", { email: "c@test.com", password: "secret-pass" });
    const wrongPassword = authenticate({ email: "c@test.com", password: "nope" });
    const unknownEmail = authenticate({ email: "ghost@test.com", password: "nope" });
    await expect(wrongPassword).rejects.toMatchObject({ status: 401, message: "Invalid email or password" });
    await expect(unknownEmail).rejects.toMatchObject({ status: 401, message: "Invalid email or password" });
  });
});
