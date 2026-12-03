"use client";
import ErrorState from "@/components/states/ErrorState";

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return <ErrorState message={error.message || "Unexpected error"} onRetry={reset} />;
}
