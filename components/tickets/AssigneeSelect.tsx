"use client";
import { useAssignableStaff, useMe } from "@/lib/hooks/use-users";
import { useUpdateTicket } from "@/lib/hooks/use-tickets";
import type { UserRef } from "@/lib/types";

const UNASSIGNED = "";

export default function AssigneeSelect({ ticketId, assignee }: { ticketId: string; assignee: UserRef | null }) {
  const staff = useAssignableStaff();
  const me = useMe();
  const update = useUpdateTicket();

  const current = update.isPending && update.variables?.assignedTo !== undefined
    ? update.variables.assignedTo ?? UNASSIGNED
    : assignee?.id ?? UNASSIGNED;
  const isMine = Boolean(me.data && assignee?.id === me.data.id);

  function assign(userId: string) {
    update.mutate({ id: ticketId, assignedTo: userId === UNASSIGNED ? null : userId });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Assign ticket"
        className="select select-sm w-48"
        value={current}
        disabled={update.isPending || staff.isPending}
        onChange={(e) => assign(e.target.value)}
      >
        <option value={UNASSIGNED}>Unassigned</option>
        {staff.data?.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
            {me.data?.id === u.id ? " (you)" : ""}
          </option>
        ))}
      </select>
      {!isMine && me.data && (
        <button type="button" className="btn btn-ghost btn-xs" disabled={update.isPending} onClick={() => assign(me.data.id)}>
          Assign to me
        </button>
      )}
      {update.isPending && <span className="loading loading-spinner loading-xs" />}
      {(update.isError || staff.isError) && (
        <span className="text-xs text-error">{update.error?.message ?? "Couldn't load agents"}</span>
      )}
    </div>
  );
}
