"use client";
import { useState } from "react";
import { useCreateTicket } from "@/lib/hooks/use-tickets";
import { ApiError } from "@/lib/api-client";

export default function NewTicketForm({ onCreated }: { onCreated?: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const create = useCreateTicket();
  const fieldErrors = create.error instanceof ApiError ? create.error.details ?? {} : {};

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    create.mutate(
      { title, description },
      {
        onSuccess: () => {
          setTitle("");
          setDescription("");
          onCreated?.();
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="card bg-base-100 shadow-sm" noValidate>
      <div className="card-body gap-4">
        <h2 className="card-title">New ticket</h2>
        {create.isError && (
          <div role="alert" className="alert alert-error alert-soft text-sm">
            {create.error.message}
          </div>
        )}
        <label className="w-full">
          <span className="mb-1 block text-sm font-medium">Title</span>
          <input
            className={`input w-full ${fieldErrors.title ? "input-error" : ""}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Can't reset my password"
            maxLength={120}
            required
          />
          {fieldErrors.title && <span className="mt-1 block text-xs text-error">{fieldErrors.title}</span>}
        </label>
        <label className="w-full">
          <span className="mb-1 block text-sm font-medium">Description</span>
          <textarea
            className={`textarea min-h-32 w-full ${fieldErrors.description ? "textarea-error" : ""}`}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What happened? What did you expect? Any error messages?"
            maxLength={5000}
            required
          />
          {fieldErrors.description && <span className="mt-1 block text-xs text-error">{fieldErrors.description}</span>}
        </label>
        <div className="card-actions items-center justify-end">
          {create.isPending && <span className="text-xs opacity-70">Submitting & running AI triage…</span>}
          <button type="submit" className="btn btn-primary" disabled={create.isPending}>
            {create.isPending && <span className="loading loading-spinner loading-sm" />}
            Submit ticket
          </button>
        </div>
      </div>
    </form>
  );
}
