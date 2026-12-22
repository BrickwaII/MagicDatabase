/** A strip of big numbers with small labels, as at the top of "2026 in Review". */
export interface BigNumber {
  value: React.ReactNode;
  label: React.ReactNode;
  /** Optional small line under the label. */
  sub?: React.ReactNode;
  /** Gold, for "you". */
  highlight?: boolean;
}

export function BigNumbers({ items }: { items: BigNumber[] }) {
  return (
    <div className="big-numbers">
      {items.map((it, i) => (
        <div key={i} className={it.highlight ? "hl" : undefined}>
          <b>{it.value}</b>
          <span>{it.label}</span>
          {it.sub && <small>{it.sub}</small>}
        </div>
      ))}
    </div>
  );
}
