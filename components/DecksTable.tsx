"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Pips } from "@/components/Pips";
import { colorRank } from "@/lib/colors";
import { BorrowersToggle, withPilots } from "./DeckGrid";
import { MinGames } from "./DeckGrid";

export interface DeckRow {
  deck_id: string;
  name: string;
  colors: string;
  owner: string;
  commander: string;
  unresolved: boolean;
  bracket: string;
  games: number;
  wins: number;
  /** ISO date last played ("" = never), and how long ago in words. */
  last: string;
  lastAgo: string;
  /** Date and game number, for sorting games on the same day. */
  lastKey: string;
  /** Games and wins when the owner piloted it (games/wins include borrowers). */
  ownerGames: number;
  ownerWins: number;
  active: boolean;
  canEdit: boolean;
}

type SortKey =
  | "name"
  | "colors"
  | "owner"
  | "commander"
  | "bracket"
  | "games"
  | "winRate"
  | "last";

const winRate = (r: DeckRow) => (r.games ? r.wins / r.games : -1);
const text = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

const compare: Record<SortKey, (a: DeckRow, b: DeckRow) => number> = {
  name: (a, b) => text(a.name, b.name),
  colors: (a, b) => colorRank(a.colors) - colorRank(b.colors),
  owner: (a, b) => text(a.owner, b.owner),
  commander: (a, b) => text(a.commander || "\uffff", b.commander || "\uffff"),
  bracket: (a, b) => (Number(a.bracket) || 99) - (Number(b.bracket) || 99),
  games: (a, b) => a.games - b.games,
  winRate: (a, b) => winRate(a) - winRate(b),
  // "" (never played) sorts before every date, so the first click puts never-played, then longest-ago, on top.
  last: (a, b) => a.lastKey.localeCompare(b.lastKey),
};
// The first click on a number column shows the biggest first; on the others, A→Z / colour order.
const descFirst: SortKey[] = ["games", "winRate"];

/** The player picker and "Show retired" box apply as soon as they change. */
export function DeckFilters({
  owner,
  retired,
  view = "grid",
  players,
}: {
  owner: string;
  retired: boolean;
  view?: "grid" | "table";
  players: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (next: { owner?: string; retired?: boolean; view?: "grid" | "table" }) => {
    const q = new URLSearchParams({ owner: next.owner ?? owner });
    if (next.retired ?? retired) q.set("retired", "1");
    if ((next.view ?? view) === "table") q.set("view", "table");
    start(() => router.push(`/decks?${q.toString()}`));
  };
  return (
    <div className="row">
      <select
        value={owner}
        onChange={(e) => go({ owner: e.target.value })}
        aria-label="Whose decks"
      >
        <option value="all">Everyone</option>
        {players.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <label className="row small">
        <input
          type="checkbox"
          checked={retired}
          onChange={(e) => go({ retired: e.target.checked })}
        />{" "}
        Show retired
      </label>
      <div className="seg" role="radiogroup" aria-label="Show as">
        {(["grid", "table"] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? "on" : ""} onClick={() => go({ view: v })}>
            {v === "grid" ? "Grid" : "Table"}
          </button>
        ))}
      </div>
      {pending && <span className="small muted">Loading…</span>}
    </div>
  );
}

export function DecksTable({
  rows: allRows,
  showOwner,
  defaultMin = 5,
}: {
  rows: DeckRow[];
  showOwner: boolean;
  /** Starting "at least N games" when sorting by win %. */
  defaultMin?: number;
}) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean } | null>(
    null,
  );
  const [minGames, setMinGames] = useState(defaultMin);
  const [everyone, setEveryone] = useState(true);
  const anyBorrowed = allRows.some((d) => d.games !== d.ownerGames);
  const rows = useMemo(() => withPilots(allRows, everyone), [allRows, everyone]);
  const byWin = sort?.key === "winRate";
  // Sorting by win %: decks with fewer than minGames games go after the rest.
  const enough = (d: DeckRow) => !byWin || d.games >= minGames;
  const anyBracket = rows.some((d) => d.bracket);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const dir = sort.desc ? -1 : 1;
    // Ties fall back to colour order, then name, so the order is always stable.
    return [...rows].sort(
      (a, b) =>
        Number(enough(b)) - Number(enough(a)) ||
        dir * compare[sort.key](a, b) ||
        compare.colors(a, b) ||
        compare.name(a, b),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort, minGames]);

  const header = (key: SortKey, label: React.ReactNode, num = false, extra = "") => {
    const active = sort?.key === key;
    const click = () =>
      setSort((s) =>
        s?.key === key
          ? { key, desc: !s.desc }
          : { key, desc: descFirst.includes(key) },
      );
    return (
      <th
        className={[num ? "num" : "", extra].filter(Boolean).join(" ") || undefined}
        aria-sort={active ? (sort!.desc ? "descending" : "ascending") : "none"}
      >
        <button
          type="button"
          className={`sort${active ? " on" : ""}`}
          onClick={click}
        >
          {label}
          <span className="arrow">
            {active ? (sort!.desc ? "▼" : "▲") : "↕"}
          </span>
        </button>
        {key === "winRate" && active && (
          <div className="th-extra">
            <MinGames value={minGames} onChange={setMinGames} />
          </div>
        )}
      </th>
    );
  };

  return (
    <>
      {anyBorrowed && <BorrowersToggle value={everyone} onChange={setEveryone} />}
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              {header("name", "Deck")}
              {header("colors", "Colors")}
              {showOwner && header("owner", "Owner")}
              {header("commander", "Commander", false, "opt")}
              {anyBracket && header("bracket", "Bracket", true, "opt")}
              {header("games", <><span className="hide-phone"># of </span>Games</>, true)}
              {header("winRate", "Win %", true)}
              {header("last", "Last played", false, "opt")}
            </tr>
          </thead>
          <tbody>
            {sorted.map((d, i) => (
              <tr
                key={d.deck_id}
                className={
                  byWin && !enough(d) && (i === 0 || enough(sorted[i - 1]))
                    ? "divider-above"
                    : undefined
                }
                style={{ opacity: d.active ? 1 : 0.55 }}
              >
                <td>
                  <Link href={`/decks/${d.deck_id}`} className="deck-link">
                    <strong>{d.name}</strong>
                  </Link>
                </td>
                <td>
                  <Pips colors={d.colors} />
                </td>
                {showOwner && <td>{d.owner}</td>}
                <td className="opt">
                  {d.commander || <span className="muted">—</span>}
                  {d.unresolved && (
                    <span className="badge pending"> unlinked</span>
                  )}
                </td>
                {anyBracket && <td className="num opt">{d.bracket || "—"}</td>}
                <td className="num">{d.games}</td>
                <td className="num">
                  {d.games ? `${Math.round((d.wins / d.games) * 100)}%` : "—"}
                </td>
                <td className="small opt" title={d.last}>
                  {d.last ? d.lastAgo : <span className="muted">never</span>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="muted">
                  No decks yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
