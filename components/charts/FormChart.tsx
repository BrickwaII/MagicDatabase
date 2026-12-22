import type { RunningElo } from "@/lib/ratings";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const month = (d: string) => (d ? `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : "");

/**
 * Running Elo over the games, one line per player: you in gold, everyone else faint
 * (hover a line for its name). The x axis is games played by the group, so lines line up in time.
 */
export function FormChart({ elo, ids, me, name }: { elo: RunningElo; ids: string[]; me: string; name: (id: string) => string }) {
  const lines = ids.map((id) => ({ id, pts: elo.lines.get(id) ?? [] })).filter((l) => l.pts.length > 1);
  if (lines.length === 0 || elo.games < 2) return null;
  const all = lines.flatMap((l) => l.pts.map((p) => p.rating));
  const lo = Math.min(1500, ...all) - 10;
  const hi = Math.max(1500, ...all) + 10;
  const W = 600;
  const H = 200;
  const x = (i: number) => (i / (elo.games - 1)) * W;
  const y = (r: number) => H - ((r - lo) / (hi - lo)) * H;
  const yPct = (r: number) => `${((r - lo) / (hi - lo)) * 100}%`;
  const path = (pts: { index: number; rating: number }[]) =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.index).toFixed(1)},${y(p.rating).toFixed(1)}`).join("");
  // Me last, so it draws on top.
  const ordered = [...lines.filter((l) => l.id !== me), ...lines.filter((l) => l.id === me)];
  const now = lines.map((l) => ({ id: l.id, r: l.pts[l.pts.length - 1].rating })).sort((a, b) => b.r - a.r);
  const mine = now.find((n) => n.id === me);
  const leader = now[0];
  return (
    <figure className="form-chart">
      <div className="fc-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Running rating over the games">
          <line className="fc-avg" x1={0} x2={W} y1={y(1500)} y2={y(1500)} />
          {ordered.map((l) => (
            <path key={l.id} className={l.id === me ? "fc-line me" : "fc-line"} d={path(l.pts)}>
              <title>{`${name(l.id)}: ${Math.round(l.pts[l.pts.length - 1].rating)} now`}</title>
            </path>
          ))}
        </svg>
        <span className="fc-y" style={{ bottom: yPct(1500) }}>
          1500
        </span>
        <span className="fc-y" style={{ bottom: "100%" }}>
          {Math.round(hi)}
        </span>
        <span className="fc-y" style={{ bottom: 0 }}>
          {Math.round(lo)}
        </span>
        {mine && (
          <span className="fc-end" style={{ bottom: yPct(mine.r) }}>
            {Math.round(mine.r)}
          </span>
        )}
      </div>
      <div className="tl-dates small muted fc-dates">
        <span>{month(elo.from)}</span>
        <span>{month(elo.to)}</span>
      </div>
      <figcaption className="small muted">
        {mine && (
          <>
            You now: <b style={{ color: "var(--accent)" }}>{Math.round(mine.r)}</b>
            {leader.id !== me ? " · " : ", the highest. "}
          </>
        )}
        {leader.id !== me && (
          <>
            highest now: <b>{name(leader.id)}</b> {Math.round(leader.r)}.{" "}
          </>
        )}
        Grey lines are the other players shown above (hover for names).
      </figcaption>
    </figure>
  );
}
