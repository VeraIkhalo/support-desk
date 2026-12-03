import "server-only";
import bcrypt from "bcryptjs";
import { connectDB } from "../db";
import { User } from "../models/User";
import { AppError } from "../http";
import type { LoginInput, RegisterInput } from "../validators/auth";
import type { UserDTO } from "../types";
import type { Role } from "../constants";

const BCRYPT_ROUNDS = 10;
let dummyHash: string | null = null;

function toUserDTO(u: { _id: unknown; name: string; email: string; role: string }): UserDTO {
  return { id: String(u._id), name: u.name, email: u.email, role: u.role as Role };
}

export async function registerCustomer(input: RegisterInput): Promise<UserDTO> {
  await connectDB();
  const exists = await User.exists({ email: input.email });
  if (exists) throw new AppError(409, "An account with this email already exists");

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  try {
    const user = await User.create({ name: input.name, email: input.email, passwordHash, role: "customer" });
    return toUserDTO(user);
  } catch (err: unknown) {
    if ((err as { code?: number }).code === 11000) {
      throw new AppError(409, "An account with this email already exists");
    }
    throw err;
  }
}

export async function authenticate(input: LoginInput): Promise<UserDTO> {
  await connectDB();
  const user = await User.findOne({ email: input.email }).select("+passwordHash").lean();
  const hash = user?.passwordHash ?? (dummyHash ??= bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS));
  const ok = await bcrypt.compare(input.password, hash);
  if (!user || !ok) throw new AppError(401, "Invalid email or password");
  return toUserDTO(user);
}

export async function getUserById(id: string): Promise<UserDTO | null> {
  await connectDB();
  const user = await User.findById(id).lean();
  return user ? toUserDTO(user) : null;
}
