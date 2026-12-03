export default function EmptyState({ title, message, action }: { title: string; message?: string; action?: React.ReactNode }) {
  return (
    <div className="card bg-base-100 items-center p-10 text-center shadow-sm">
      <div className="mb-3 text-4xl" aria-hidden>📭</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-sm opacity-70">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
