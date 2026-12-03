"use client";
import { useState } from "react";
import { useAddComment, useComments, useSuggestReply } from "@/lib/hooks/use-comments";
import { ApiError } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import ErrorState from "@/components/states/ErrorState";
import type { CommentDTO } from "@/lib/types";

function CommentItem({ comment }: { comment: CommentDTO }) {
  const isStaffAuthor = comment.author?.role === "agent" || comment.author?.role === "admin";
  return (
    <li
      className={`rounded-box p-4 ${
        comment.internal ? "border border-dashed border-warning bg-warning/10" : isStaffAuthor ? "bg-primary/5" : "bg-base-200"
      }`}
    >
      <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{comment.author?.name ?? "Deleted user"}</span>
        {isStaffAuthor && comment.author && <span className="badge badge-secondary badge-xs">{comment.author.role}</span>}
        {comment.internal && <span className="badge badge-warning badge-xs">internal note</span>}
        <span className="ml-auto text-xs opacity-60">{formatDate(comment.createdAt)}</span>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{comment.body}</p>
    </li>
  );
}

export default function CommentThread({
  ticketId,
  isStaff,
  isResolved,
}: {
  ticketId: string;
  isStaff: boolean;
  isResolved: boolean;
}) {
  const { data: comments, isPending, isError, error, refetch } = useComments(ticketId);
  const add = useAddComment(ticketId);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [isDraft, setIsDraft] = useState(false);
  const suggest = useSuggestReply(ticketId);
  const fieldError = add.error instanceof ApiError ? add.error.details?.body : undefined;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    add.mutate(
      { body, internal },
      {
        onSuccess: () => {
          setBody("");
          setInternal(false);
          setIsDraft(false);
        },
      },
    );
  }

  function requestSuggestion() {
    if (body.trim() && !window.confirm("Replace what you have written with an AI suggestion?")) return;
    suggest.mutate(undefined, {
      onSuccess: (draft) => {
        setBody(draft);
        setInternal(false);
        setIsDraft(true);
      },
    });
  }

  return (
    <section className="card bg-base-100 shadow-sm">
      <div className="card-body gap-4">
        <h2 className="card-title text-lg">
          Conversation
          {comments && comments.length > 0 && <span className="badge badge-ghost badge-sm">{comments.length}</span>}
        </h2>

        {isPending ? (
          <div className="space-y-2" aria-busy="true">
            <div className="skeleton h-16 w-full" />
            <div className="skeleton h-16 w-full" />
          </div>
        ) : isError ? (
          <ErrorState message={error.message} onRetry={() => refetch()} />
        ) : comments.length === 0 ? (
          <p className="rounded-box bg-base-200 p-4 text-sm opacity-70">
            {isStaff ? "No replies yet. Reply to the customer or leave an internal note." : "No replies yet. Add more details below if you need to."}
          </p>
        ) : (
          <ul className="space-y-3">
            {comments.map((c) => (
              <CommentItem key={c.id} comment={c} />
            ))}
          </ul>
        )}

        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          {suggest.isError && (
            <div role="alert" className="alert alert-warning alert-soft text-sm">
              {suggest.error.message}
            </div>
          )}
          {add.isError && !fieldError && (
            <div role="alert" className="alert alert-error alert-soft text-sm">
              {add.error.message}
            </div>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{internal ? "Internal note" : "Reply"}</span>
            <textarea
              className={`textarea min-h-24 w-full ${internal ? "textarea-warning" : ""} ${fieldError ? "textarea-error" : ""}`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={internal ? "Only agents can see this" : "Write a message"}
              maxLength={2000}
              disabled={suggest.isPending}
            />
            {isDraft && !internal && (
              <span className="mt-1 block text-xs opacity-70">AI draft. Review and edit it before sending.</span>
            )}
            {fieldError && <span className="mt-1 block text-xs text-error">{fieldError}</span>}
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {isStaff ? (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="checkbox checkbox-warning checkbox-sm"
                  checked={internal}
                  onChange={(e) => setInternal(e.target.checked)}
                />
                Internal note (hidden from customer)
              </label>
            ) : isResolved ? (
              <span className="text-xs opacity-70">Replying will reopen this ticket.</span>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              {isStaff && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={requestSuggestion}
                  disabled={suggest.isPending || add.isPending}
                >
                  {suggest.isPending && <span className="loading loading-spinner loading-xs" />}
                  {suggest.isPending ? "Drafting…" : "Suggest reply"}
                </button>
              )}
              <button type="submit" className="btn btn-primary btn-sm" disabled={add.isPending || suggest.isPending || !body.trim()}>
                {add.isPending && <span className="loading loading-spinner loading-xs" />}
                {internal ? "Add note" : "Send reply"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
