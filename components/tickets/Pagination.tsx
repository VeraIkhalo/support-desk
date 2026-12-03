"use client";
export default function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex justify-center">
      <div className="join">
        <button className="join-item btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>«</button>
        <span className="join-item btn btn-sm pointer-events-none">Page {page} / {pages}</span>
        <button className="join-item btn btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>»</button>
      </div>
    </div>
  );
}
