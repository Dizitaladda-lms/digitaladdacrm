import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const PaginationControls = ({
  page = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 15,
  onPageChange,
  itemLabel = "records",
  loading = false,
}) => {
  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.min(Math.max(1, Number(page) || 1), safeTotalPages);
  const safeTotal = Math.max(0, Number(totalItems) || 0);

  if (safeTotal === 0 && safeTotalPages <= 1) {
    return null;
  }

  const startItem = safeTotal === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endItem = Math.min(safePage * pageSize, safeTotal);

  return (
    <nav
      aria-label="Pagination"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "12px",
        padding: "14px 18px",
        borderTop: "1px solid #e2e8f0",
        background: "#f8fafc",
        borderBottomLeftRadius: "12px",
        borderBottomRightRadius: "12px",
      }}
    >
      <span style={{ fontSize: "13px", color: "#475569", fontWeight: 500 }}>
        {safeTotal > 0 ? (
          <>
            Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of{" "}
            <strong>{safeTotal}</strong> {itemLabel}
          </>
        ) : (
          <>
            Page <strong>{safePage}</strong> of <strong>{safeTotalPages}</strong>
          </>
        )}
      </span>

      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1 || loading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "7px 12px",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            background: safePage <= 1 || loading ? "#f1f5f9" : "#ffffff",
            color: safePage <= 1 || loading ? "#94a3b8" : "#1e293b",
            fontSize: "13px",
            fontWeight: 600,
            cursor: safePage <= 1 || loading ? "not-allowed" : "pointer",
          }}
        >
          <ChevronLeft size={15} />
          Prev
        </button>

        <span
          style={{
            fontSize: "13px",
            fontWeight: 700,
            color: "#334155",
            padding: "0 6px",
          }}
        >
          Page {safePage} of {safeTotalPages}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= safeTotalPages || loading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "7px 12px",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            background: safePage >= safeTotalPages || loading ? "#f1f5f9" : "#ffffff",
            color: safePage >= safeTotalPages || loading ? "#94a3b8" : "#1e293b",
            fontSize: "13px",
            fontWeight: 600,
            cursor: safePage >= safeTotalPages || loading ? "not-allowed" : "pointer",
          }}
        >
          Next
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
};

export default PaginationControls;
