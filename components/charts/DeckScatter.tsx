"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

export interface ScatterPoint {
  key: string;
  label: string;
  /** Tried when there's no room for the label. */
  short?: string;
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
  // Names: most played first, then the clearest gold. Which of them fit is settled in the
  // browser (below), where the labels' real widths are known.
  const wanted = [...new Set([...mostPlayed, ...[...above].sort((a, b) => b.lo - a.lo).slice(0, labelTop).map((p) => p.key)])];
  const prio = new Map(wanted.map((k, i) => [k, i]));
  const named = new Set(wanted);
  const plot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = plot.current;
    if (!el) return;
    const fit = () => placeNames(el);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [points]);
  // Draw named and gold dots last so they sit on top.
  const rank = (p: ScatterPoint) => Number(isHot(p)) + Number(named.has(p.key));
  const ordered = [...points].sort((a, b) => rank(a) - rank(b));
  return (
    <figure className="deck-scatter">
      <div className="ds-plot" ref={plot}>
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
              {named.has(p.key) && (
                <span className={`ds-name${right ? " left" : ""}`} data-prio={prio.get(p.key)} data-side={right ? "left" : "right"} data-full={p.label} data-short={p.short}>
                  {p.label}
                </span>
              )}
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

/**
 * Lay out the dot names without overlaps: in priority order, each name goes on its
 * preferred side, else the other side, else it tries the deck's short nickname the same
 * way, else it is hidden (its dot then looks unnamed).
 * A name may not cover one already placed or the "average" label, nor run off the plot,
 * and where it can it keeps off the other dots too.
 */
function placeNames(plot: HTMLElement) {
  const box = plot.getBoundingClientRect();
  const kept: DOMRect[] = [];
  const avg = plot.querySelector(".ds-avg em");
  if (avg) kept.push(avg.getBoundingClientRect());
  const names = [...plot.querySelectorAll<HTMLElement>(".ds-name")].sort((a, b) => Number(a.dataset.prio) - Number(b.dataset.prio));
  const PAD = 4;
  const dots = [...plot.querySelectorAll<HTMLElement>(".ds-dot")];
  const hits = (r: DOMRect, k: DOMRect) => !(r.right + PAD <= k.left || r.left >= k.right + PAD || r.bottom <= k.top || r.top >= k.bottom);
  for (const n of names) {
    const dot = n.parentElement!;
    n.style.visibility = "";
    n.textContent = n.dataset.full ?? "";
    dot.classList.remove("unnamed");
    const others = dots.filter((d) => d !== dot).map((d) => d.getBoundingClientRect());
    // strict: also keep off other dots; loose: only off other names.
    const tryside = (left: boolean, strict: boolean) => {
      n.classList.toggle("left", left);
      const r = n.getBoundingClientRect();
      const inside = r.left >= box.left - 40 && r.right <= box.right + 8;
      const clear = !kept.some((k) => hits(r, k)) && (!strict || !others.some((k) => hits(r, k)));
      return { r, ok: inside && clear };
    };
    const first = n.dataset.side === "left";
    let t = tryside(first, true);
    if (t.r.width === 0) continue; // hidden by CSS (phones show gold names only)
    const rest = [[!first, true], [first, false], [!first, false]] as const;
    for (const [side, strict] of rest) {
      if (t.ok) break;
      t = tryside(side, strict);
    }
    if (!t.ok && n.dataset.short) {
      n.textContent = n.dataset.short;
      for (const [side, strict] of [[first, true], ...rest] as const) {
        t = tryside(side, strict);
        if (t.ok) break;
      }
    }
    if (!t.ok) {
      tryside(first, false);
      n.style.visibility = "hidden";
      dot.classList.add("unnamed");
      continue;
    }
    kept.push(t.r);
  }
}
