"use client";

import { useMemo, useState } from "react";

export interface SortColumn {
  label: string;
  num?: boolean;
  /** Numbers sort biggest-first on the first click; text and colour sort ascending first. */
  descFirst?: boolean;
}

export interface SortRow {
  key: string;
  /** What each column shows. */
  cells: React.ReactNode[];
  /** What each column sorts by (number or text); null leaves that column unsortable. */
  sort: (string | number | null)[];
}

/** A table whose headers sort it; a second click on the same header reverses. */
export function SortTable({
  columns,
  rows,
  initial,
  empty = "Nothing to show.",
}: {
  columns: SortColumn[];
  rows: SortRow[];
  initial?: { col: number; desc: boolean };
  empty?: string;
}) {
  const [sort, setSort] = useState(initial ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const dir = sort.desc ? -1 : 1;
    return [...rows].sort((a, b) => {
      const x = a.sort[sort.col];
      const y = b.sort[sort.col];
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true });
      return dir * c;
    });
  }, [rows, sort]);

  return (
    <div className="card" style={{ padding: 0, overflowX: "auto" }}>
      <table>
        <thead>
          <tr>
            {columns.map((c, i) => {
              const active = sort?.col === i;
              const sortable = rows.some((r) => r.sort[i] !== null && r.sort[i] !== undefined);
              return (
                <th key={i} className={c.num ? "num" : undefined} aria-sort={active ? (sort!.desc ? "descending" : "ascending") : undefined}>
                  {sortable ? (
                    <button
                      type="button"
                      className={`sort${active ? " on" : ""}`}
                      onClick={() => setSort((s) => (s?.col === i ? { col: i, desc: !s.desc } : { col: i, desc: !!c.descFirst }))}
                    >
                      {c.label}
                      <span className="arrow">{active ? (sort!.desc ? "▼" : "▲") : "↕"}</span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.key}>
              {r.cells.map((cell, i) => (
                <td key={i} className={columns[i]?.num ? "num" : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
