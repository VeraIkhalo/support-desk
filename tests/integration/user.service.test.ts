import { describe, expect, it } from "vitest";
import { setupTestDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { listAssignableStaff, listUsers, updateUserRole } from "@/lib/services/user.service";

setupTestDb();

describe("user management", () => {
  it("lets admins list and search users", async () => {
    const { session: admin } = await createUser("admin");
    await createUser("customer", { email: "jane@shop.com" });
    await createUser("agent", { email: "sam@support.com" });

    expect(await listUsers(admin)).toHaveLength(3);
    expect((await listUsers(admin, { q: "JANE" })).map((u) => u.email)).toEqual(["jane@shop.com"]);
    expect((await listUsers(admin, { role: "agent" })).map((u) => u.email)).toEqual(["sam@support.com"]);
  });

  it("treats search text literally", async () => {
    const { session: admin } = await createUser("admin");
    await createUser("customer", { email: "plain@test.com" });
    expect(await listUsers(admin, { q: ".*" })).toHaveLength(0);
  });

  it("blocks agents and customers from managing users", async () => {
    const { session: agent } = await createUser("agent");
    const { session: customer, user } = await createUser("customer");
    await expect(listUsers(agent)).rejects.toMatchObject({ status: 403 });
    await expect(updateUserRole(customer, String(user._id), { role: "admin" })).rejects.toMatchObject({ status: 403 });
  });

  it("lets admins promote and demote users", async () => {
    const { session: admin } = await createUser("admin");
    const { user } = await createUser("customer");

    expect((await updateUserRole(admin, String(user._id), { role: "agent" })).role).toBe("agent");
    expect((await updateUserRole(admin, String(user._id), { role: "customer" })).role).toBe("customer");
  });

  it("stops admins changing their own role", async () => {
    const { session: admin } = await createUser("admin");
    await expect(updateUserRole(admin, admin.sub, { role: "agent" })).rejects.toMatchObject({ status: 400 });
  });

  it("never removes the last admin, even from a stale admin session", async () => {
    const { session: first } = await createUser("admin");
    const second = await createUser("admin");

    await updateUserRole(first, second.session.sub, { role: "agent" });
    await expect(updateUserRole(second.session, first.sub, { role: "agent" })).rejects.toMatchObject({
      status: 400,
      message: "There must be at least one admin",
    });
  });

  it("lists only agents and admins as assignable", async () => {
    const { session: agent } = await createUser("agent");
    await createUser("admin");
    await createUser("customer");

    const staff = await listAssignableStaff(agent);
    expect(staff).toHaveLength(2);
    const { session: customer } = await createUser("customer");
    await expect(listAssignableStaff(customer)).rejects.toMatchObject({ status: 403 });
  });
});
