import type { TrendPoint } from "@/lib/stats";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const pct0 = (x: number) => `${Math.round(x * 100)}%`;

/**
 * A rolling rate as a line (plain SVG, 0 at the bottom), with an optional dashed
 * reference line (fair share, or the player's usual rate).
 * `mini` is a bare sparkline for table cells; otherwise it carries its own labels.
 */
export function TrendLine({
  points,
  reference,
  referenceLabel,
  caption,
  mini = false,
  highlight = false,
}: {
  points: TrendPoint[];
  reference?: number;
  referenceLabel?: string;
  /** Under the chart, e.g. "rolling 20 games". */
  caption?: string;
  mini?: boolean;
  /** Gold line (you, or seat 1); otherwise the text colour. */
  highlight?: boolean;
}) {
  if (points.length < 2) return mini ? <span className="muted">—</span> : null;
  const top = Math.max(reference ?? 0, ...points.map((p) => p.rate)) * 1.15 || 1;
  const W = 100;
  const H = 40;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (r: number) => H - (r / top) * H;
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(p.rate).toFixed(2)}`).join("");
  const last = points[points.length - 1];
  const svg = (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {reference !== undefined && <line className="tl-ref" x1={0} x2={W} y1={y(reference)} y2={y(reference)} />}
      <path className="tl-line" d={d} />
    </svg>
  );
  const title = `${pct0(points[0].rate)} → ${pct0(last.rate)} (${month(points[0].date)} to ${month(last.date)})`;
  if (mini) {
    return (
      <span className={`trend-mini${highlight ? " hl" : ""}`} title={title}>
        {svg}
      </span>
    );
  }
  return (
    <figure className={`trend${highlight ? " hl" : ""}`} title={title}>
      <div className="tl-plot">
        {svg}
        <span className="tl-end" style={{ bottom: `${(last.rate / top) * 100}%` }}>
          {pct0(last.rate)}
        </span>
      </div>
      <div className="tl-dates small muted">
        <span>{month(points[0].date)}</span>
        <span>{month(last.date)}</span>
      </div>
      <figcaption className="small muted">
        {caption}
        {reference !== undefined && referenceLabel && (
          <>
            {caption ? " · " : ""}
            <i className="tl-key" /> {referenceLabel} {pct0(reference)}
          </>
        )}
      </figcaption>
    </figure>
  );
}
