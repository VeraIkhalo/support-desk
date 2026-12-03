import bcrypt from "bcryptjs";
import { User } from "@/lib/models/User";
import type { SessionPayload } from "@/lib/auth/jwt";
import type { Role } from "@/lib/constants";

let counter = 0;

export async function createUser(role: Role, overrides: { email?: string; password?: string } = {}) {
  counter += 1;
  const email = overrides.email ?? `${role}${counter}@test.com`;
  const user = await User.create({
    name: `${role} ${counter}`,
    email,
    role,
    passwordHash: await bcrypt.hash(overrides.password ?? "password123", 4),
  });
  const session: SessionPayload = { sub: String(user._id), role, name: user.name, email: user.email };
  return { user, session };
}
