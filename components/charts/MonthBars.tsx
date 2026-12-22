import type { MonthCount } from "@/lib/stats";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Games per month as columns ("2026 in Review" style): the column is every game,
 * the gold part the games you played; the busiest month is outlined.
 */
export function MonthBars({ months, mineLabel = "your games" }: { months: MonthCount[]; mineLabel?: string }) {
  if (months.length === 0) return null;
  const top = Math.max(1, ...months.map((m) => m.games));
  const busiest = months.reduce((a, b) => (b.games > a.games ? b : a));
  const multiYear = new Set(months.map((m) => m.month.slice(0, 4))).size > 1;
  return (
    <div className="month-bars-wrap">
      <div className="month-bars" style={{ ["--n" as string]: months.length }}>
        {months.map((m) => {
          const [y, mo] = m.month.split("-");
          const name = MONTHS[Number(mo) - 1];
          return (
            <div key={m.month} className={`mb${m === busiest ? " top" : ""}`} title={`${name} ${y}: ${m.games} games, ${m.mine} ${mineLabel}`}>
              <em>{m.games || ""}</em>
              <div className="col" style={{ height: `${(m.games / top) * 100}%` }}>
                <i style={{ height: m.games ? `${(m.mine / m.games) * 100}%` : 0 }} />
              </div>
              <span>
                {name.slice(0, 1)}
                <span className="long">{name.slice(1)}</span>
                {multiYear && mo === "01" && <span className="yr"> {y.slice(2)}</span>}
              </span>
            </div>
          );
        })}
      </div>
      <div className="small muted month-key">
        <i /> {mineLabel} · busiest: {MONTHS[Number(busiest.month.slice(5)) - 1]} {busiest.month.slice(0, 4)} ({busiest.games} games)
      </div>
    </div>
  );
}
