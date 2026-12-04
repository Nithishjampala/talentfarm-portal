"use client";

type TablePaginationProps = {
  page: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  pageSize?: number;
};

export const TABLE_PAGE_SIZE = 20;

export default function TablePagination({
  page,
  totalItems,
  onPageChange,
  pageSize = TABLE_PAGE_SIZE,
}: TablePaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(page, 1), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalItems);

  if (totalItems <= pageSize) {
    return (
      <div className="muted" style={{ marginTop: 12, fontSize: 13 }}>
        Showing {start}–{end} of {totalItems} records
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        marginTop: 14,
      }}
    >
      <span className="muted" style={{ fontSize: 13 }}>
        Showing {start}–{end} of {totalItems} records
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          className="btn secondary"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          Previous
        </button>
        <span className="muted" style={{ fontSize: 13 }}>
          Page {safePage} of {totalPages}
        </span>
        <button
          type="button"
          className="btn secondary"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
        >
          Next
        </button>
      </div>
    </div>
  );
}
