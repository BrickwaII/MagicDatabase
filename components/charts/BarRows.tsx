/** Horizontal bars: label · track · number (the "2026 in Review" row chart). */
export interface BarRow {
  key: string;
  label: React.ReactNode;
  value: number;
  /** What to print at the end; defaults to the value. */
  display?: React.ReactNode;
  /** Small line under the label. */
  note?: React.ReactNode;
  highlight?: boolean;
}

export function BarRows({ rows, max }: { rows: BarRow[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="bar-rows">
      {rows.map((r) => (
        <div key={r.key} className={`bar-row2${r.highlight ? " hl" : ""}`}>
          <span className="l">
            {r.label}
            {r.note && <small>{r.note}</small>}
          </span>
          <span className="t">
            <i style={{ width: `${Math.max(0, Math.min(1, r.value / top)) * 100}%` }} />
          </span>
          <span className="n">{r.display ?? r.value}</span>
        </div>
      ))}
    </div>
  );
}
