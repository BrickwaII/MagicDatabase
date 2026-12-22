"use client";

import { useMemo, useState } from "react";

export interface SortColumn {
  label: string;
  num?: boolean;
  /** Numbers sort biggest-first on the first click; text and colour sort ascending first. */
  descFirst?: boolean;
  /** Draw a bar beside the number: "ratio" for 0–1 values (win %), "max" scaled to the biggest value in the column. */
  bar?: "ratio" | "max";
  /** Leave this column out on phones, so the table fits without scrolling sideways. */
  hidePhone?: boolean;
}

export interface SortRow {
  key: string;
  /** What each column shows. */
  cells: React.ReactNode[];
  /** What each column sorts by (number or text); null leaves that column unsortable. */
  sort: (string | number | null)[];
  /** A likely range (0–1) drawn as a whisker on one "ratio" bar column. */
  range?: { col: number; lo: number; hi: number };
}

/** A table whose headers sort it; a second click on the same header reverses. */
export function SortTable({
  columns,
  rows,
  initial,
  empty = "Nothing to show.",
  sortChips = false,
}: {
  columns: SortColumn[];
  rows: SortRow[];
  initial?: { col: number; desc: boolean };
  empty?: string;
  /** Also offer the sort as a row of chips (handy on phones, where some columns are hidden). */
  sortChips?: boolean;
}) {
  const [sort, setSort] = useState(initial ?? null);
  const maxOf = useMemo(
    () => columns.map((c, i) => (c.bar === "max" ? Math.max(1, ...rows.map((r) => (typeof r.sort[i] === "number" ? (r.sort[i] as number) : 0))) : 1)),
    [columns, rows],
  );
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
      {sortChips && (
        <div className="sort-chips small" role="group" aria-label="Sort by">
          <span className="muted">Sort:</span>
          {columns.map((c, i) =>
            rows.some((r) => r.sort[i] !== null && r.sort[i] !== undefined) ? (
              <button
                key={i}
                type="button"
                className={`chip${sort?.col === i ? " on" : ""}`}
                onClick={() => setSort((s) => (s?.col === i ? { col: i, desc: !s.desc } : { col: i, desc: !!c.descFirst }))}
              >
                {c.label}
                {sort?.col === i ? (sort.desc ? " ▼" : " ▲") : ""}
              </button>
            ) : null,
          )}
        </div>
      )}
      <table className="sort-table">
        <thead>
          <tr>
            {columns.map((c, i) => {
              const active = sort?.col === i;
              const sortable = rows.some((r) => r.sort[i] !== null && r.sort[i] !== undefined);
              return (
                <th key={i} className={[c.num && "num", c.hidePhone && "hide-phone"].filter(Boolean).join(" ") || undefined} aria-sort={active ? (sort!.desc ? "descending" : "ascending") : undefined}>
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
                <td
                  key={i}
                  className={[columns[i]?.num && "num", columns[i]?.bar && `bar-${columns[i]!.bar}`, columns[i]?.hidePhone && "hide-phone"].filter(Boolean).join(" ") || undefined}
                  title={r.range?.col === i ? `Likely range ${Math.round(r.range.lo * 100)}–${Math.round(r.range.hi * 100)}%` : undefined}
                >
                  {columns[i]?.bar && typeof r.sort[i] === "number" ? (
                    <span className="bar-cell">
                      <span className="bar-track">
                        <i style={{ width: `${Math.max(0, Math.min(1, (r.sort[i] as number) / maxOf[i])) * 100}%` }} />
                        {r.range?.col === i && (
                          <b className="bar-range" style={{ left: `${r.range.lo * 100}%`, width: `${(r.range.hi - r.range.lo) * 100}%` }} />
                        )}
                      </span>
                      <span className="bar-cell-num">{cell}</span>
                    </span>
                  ) : (
                    cell
                  )}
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
