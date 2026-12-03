export default function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="card bg-base-100 p-5 shadow-sm">
          <div className="skeleton mb-3 h-5 w-2/3" />
          <div className="skeleton mb-2 h-4 w-full" />
          <div className="skeleton h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}
