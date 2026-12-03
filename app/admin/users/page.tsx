"use client";
import { useEffect, useState } from "react";
import { useMe, useUpdateUserRole, useUsers } from "@/lib/hooks/use-users";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/constants";
import LoadingState from "@/components/states/LoadingState";
import EmptyState from "@/components/states/EmptyState";
import ErrorState from "@/components/states/ErrorState";
import { formatDate } from "@/lib/format";
import type { ManagedUserDTO } from "@/lib/types";

function RoleSelect({ user, isSelf }: { user: ManagedUserDTO; isSelf: boolean }) {
  const update = useUpdateUserRole();
  const value = update.isPending ? update.variables.role : user.role;

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={`Role for ${user.email}`}
        className="select select-sm w-32"
        value={value}
        disabled={isSelf || update.isPending}
        title={isSelf ? "You can't change your own role" : undefined}
        onChange={(e) => update.mutate({ id: user.id, role: e.target.value as Role })}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
        ))}
      </select>
      {update.isPending && <span className="loading loading-spinner loading-xs" />}
      {update.isError && <span className="text-xs text-error">{update.error.message}</span>}
    </div>
  );
}

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const me = useMe();
  const { data: users, isPending, isError, error, refetch, isFetching } = useUsers({ role, q });

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Users</h1>
          <p className="text-sm opacity-70">
            Change roles to give people agent or admin access. Changes apply on their next request.
            {isFetching && !isPending && <span className="loading loading-dots loading-xs ml-2 align-middle" />}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="search"
            aria-label="Search users"
            className="input input-sm w-56"
            placeholder="Search name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Filter by role"
            className="select select-sm w-36"
            value={role}
            onChange={(e) => setRole(e.target.value as Role | "")}
          >
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>
      </div>

      {isPending ? (
        <LoadingState rows={3} />
      ) : isError ? (
        <ErrorState message={error.message} onRetry={() => refetch()} />
      ) : users.length === 0 ? (
        <EmptyState title="No users found" message="Try a different search or role." />
      ) : (
        <div className="overflow-x-auto rounded-box bg-base-100 shadow-sm">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th className="hidden sm:table-cell">Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="font-medium">
                      {u.name}
                      {me.data?.id === u.id && <span className="badge badge-ghost badge-xs ml-2">you</span>}
                    </div>
                    <div className="text-xs opacity-60">{u.email}</div>
                  </td>
                  <td><RoleSelect user={u} isSelf={me.data?.id === u.id} /></td>
                  <td className="hidden whitespace-nowrap text-sm opacity-70 sm:table-cell">{formatDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
