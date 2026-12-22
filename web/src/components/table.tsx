import { useState, type ReactNode } from "react";
import { useWorkspace } from "./workspace";

export type Column<T> = {
  label: string;
  right?: boolean;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  className?: string;
};

// The reference sorts only the visible page. CSV keeps the full filtered order.
export function Table<T extends { id: string }>({ rows, columns, reset }: {
  rows: T[]; columns: Column<T>[]; reset: () => void;
}) {
  const { toast } = useWorkspace();
  const [sort, setSort] = useState<{ index: number; ascending: boolean }>();
  const sorted = sort ? [...rows].sort((a, b) => {
    const { value } = columns[sort.index];
    const x = value(a), y = value(b);
    const diff = typeof x === "number" && typeof y === "number" ? x - y
      : String(x).localeCompare(String(y), "id", { numeric: true });
    return sort.ascending ? diff : -diff;
  }) : rows;
  return (
    <div className="tablewrap">
      <table className="tbl">
        <thead>
          <tr>
            {columns.map(({ label, right }, index) => {
              const sortable = rows.length > 1 && label !== "Aksi";
              function toggle() {
                if (!sortable) return;
                setSort({ index, ascending: sort?.index !== index || !sort.ascending });
                toast(`Tabel diurutkan berdasarkan ${label}`);
              }
              return (
                <th key={label} className={right ? "right" : undefined} tabIndex={sortable ? 0 : undefined}
                  aria-sort={sort?.index === index ? sort.ascending ? "ascending" : "descending" : undefined}
                  onClick={toggle} onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
                  }}>{label}</th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map(row => (
            <tr key={row.id}>
              {columns.map(c => (
                <td key={c.label} className={c.className ?? (c.right ? "right" : undefined)}>
                  {c.render ? c.render(row) : c.value(row)}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr><td colSpan={columns.length}>
              <div className="empty">
                <strong>Data tidak ditemukan</strong><span>Belum ada data untuk filter ini</span>
                <button className="btn" onClick={reset}>Reset Filter</button>
              </div>
            </td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ total, page, onPage }: { total: number; page: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / 10));
  return (
    <div className="pager">
      <span>{`Menampilkan ${total ? (page - 1) * 10 + 1 : 0}–${Math.min(page * 10, total)} dari ${total} data`}</span>
      <div className="flex">
        <button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Sebelumnya</button>
        <span>{`${page} / ${pages}`}</span>
        <button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Berikutnya</button>
      </div>
    </div>
  );
}
