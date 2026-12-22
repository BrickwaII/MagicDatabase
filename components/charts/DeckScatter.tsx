import Link from "next/link";

export interface ScatterPoint {
  key: string;
  label: string;
  href: string;
  games: number;
  winRate: number;
  /** Likely range of the win rate (Wilson). */
  lo: number;
  hi: number;
}

const pct0 = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Decks as dots: across = games played, up = win %. The dashed line is the average.
 * Gold dots (5+ games) win clearly more than average: their likely range sits above it.
 * The top few gold decks and the most-played decks get a name.
 */
export function DeckScatter({ points, average, labelTop = 3 }: { points: ScatterPoint[]; average: number; labelTop?: number }) {
  if (points.length < 3) return null;
  const maxGames = Math.max(...points.map((p) => p.games));
  const xTop = Math.max(5, Math.ceil(maxGames / 5) * 5);
  const yTop = Math.min(1, Math.max(0.6, Math.ceil(Math.max(...points.map((p) => p.winRate)) * 10) / 10));
  // Square-root scale: most decks have under 10 games, so spread the low end out.
  const xf = (g: number) => Math.sqrt(g / xTop);
  const x = (g: number) => `${xf(g) * 100}%`;
  const ticks = [3, 5, 10, 20, 40, 80].filter((t) => t < xTop * 0.9);
  const y = (r: number) => `${(r / yTop) * 100}%`;
  const mostPlayed = new Set([...points].sort((a, b) => b.games - a.games).slice(0, labelTop).map((p) => p.key));
  // Gold: 5+ games and the likely range clear of the average, so 3 of 3 isn't enough.
  const isHot = (p: ScatterPoint) => p.games >= 5 && p.lo > average;
  const above = points.filter(isHot);
  // Names: most played first, then the clearest gold; skip one that would sit on a name already placed.
  const byKey = new Map(points.map((p) => [p.key, p]));
  const wanted = [...mostPlayed, ...[...above].sort((a, b) => b.lo - a.lo).slice(0, labelTop).map((p) => p.key)];
  const placed: ScatterPoint[] = [];
  for (const k of wanted) {
    const p = byKey.get(k)!;
    if (placed.includes(p)) continue;
    const clash = placed.some((q) => Math.abs(xf(q.games) - xf(p.games)) < 0.22 && Math.abs(q.winRate - p.winRate) / yTop < 0.08);
    if (!clash) placed.push(p);
  }
  const named = new Set(placed.map((p) => p.key));
  // Draw named and gold dots last so they sit on top.
  const rank = (p: ScatterPoint) => Number(isHot(p)) + Number(named.has(p.key));
  const ordered = [...points].sort((a, b) => rank(a) - rank(b));
  return (
    <figure className="deck-scatter">
      <div className="ds-plot">
        <span className="ds-avg" style={{ bottom: y(average) }}>
          <em>average {pct0(average)}</em>
        </span>
        {ordered.map((p) => {
          const hot = isHot(p);
          const right = xf(p.games) > 0.75;
          return (
            <Link
              key={p.key}
              href={p.href}
              className={`ds-dot${hot ? " hot" : ""}${named.has(p.key) ? " named" : ""}`}
              style={{ left: x(p.games), bottom: y(p.winRate) }}
              title={`${p.label}: ${p.games} games, ${pct0(p.winRate)} (likely ${pct0(p.lo)}–${pct0(p.hi)})`}
            >
              {named.has(p.key) && <span className={`ds-name${right ? " left" : ""}`}>{p.label}</span>}
            </Link>
          );
        })}
        <span className="ds-ytick" style={{ bottom: "100%" }}>
          {pct0(yTop)}
        </span>
        <span className="ds-ytick" style={{ bottom: 0 }}>
          0%
        </span>
      </div>
      <div className="ds-x small muted">
        {[...ticks, xTop].map((t) => (
          <span key={t} style={{ left: x(t) }}>
            {t}
          </span>
        ))}
        <em>games played</em>
      </div>
      <figcaption className="small muted">
        Up = win %, across = games. {above.length > 0 ? `${above.length} gold ${above.length === 1 ? "deck wins" : "decks win"} clearly more than average.` : "No deck wins clearly more than average yet."}{" "}
        Hover a dot for its numbers; click it to open the deck.
      </figcaption>
    </figure>
  );
}
