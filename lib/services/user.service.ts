import "server-only";
import { Types } from "mongoose";
import { connectDB } from "../db";
import { User } from "../models/User";
import { AppError } from "../http";
import { STAFF_ROLES, isStaff, type Role } from "../constants";
import type { SessionPayload } from "../auth/jwt";
import type { ListUsersQuery, UpdateUserRoleInput } from "../validators/user";
import type { ManagedUserDTO, UserRef } from "../types";

type LeanUser = { _id: Types.ObjectId; name: string; email: string; role: string; createdAt: Date };

function toManagedUser(u: LeanUser): ManagedUserDTO {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role as Role,
    createdAt: new Date(u.createdAt).toISOString(),
  };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function requireAdmin(actor: SessionPayload) {
  if (actor.role !== "admin") throw new AppError(403, "Only admins can manage users");
}

export async function listUsers(actor: SessionPayload, query: ListUsersQuery = {}): Promise<ManagedUserDTO[]> {
  requireAdmin(actor);
  await connectDB();

  const filter: Record<string, unknown> = {};
  if (query.role) filter.role = query.role;
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const users = await User.find(filter).sort({ createdAt: -1 }).limit(200).lean<LeanUser[]>();
  return users.map(toManagedUser);
}

export async function updateUserRole(
  actor: SessionPayload,
  userId: string,
  input: UpdateUserRoleInput,
): Promise<ManagedUserDTO> {
  requireAdmin(actor);
  if (!Types.ObjectId.isValid(userId)) throw new AppError(404, "User not found");
  if (userId === actor.sub) throw new AppError(400, "You can't change your own role");
  await connectDB();

  const user = await User.findById(userId);
  if (!user) throw new AppError(404, "User not found");

  if (user.role === "admin" && input.role !== "admin") {
    const admins = await User.countDocuments({ role: "admin" });
    if (admins <= 1) throw new AppError(400, "There must be at least one admin");
  }

  user.role = input.role;
  await user.save();
  return toManagedUser(user.toObject() as unknown as LeanUser);
}

export async function listAssignableStaff(actor: SessionPayload): Promise<UserRef[]> {
  if (!isStaff(actor.role)) throw new AppError(403, "Forbidden");
  await connectDB();
  const staff = await User.find({ role: { $in: STAFF_ROLES } })
    .sort({ name: 1 })
    .select("name email")
    .lean<LeanUser[]>();
  return staff.map((u) => ({ id: String(u._id), name: u.name, email: u.email }));
}

export async function findStaffMember(userId: string): Promise<{ id: string; name: string } | null> {
  if (!Types.ObjectId.isValid(userId)) return null;
  const user = await User.findOne({ _id: userId, role: { $in: STAFF_ROLES } }).select("name").lean();
  return user ? { id: String(user._id), name: user.name } : null;
}
