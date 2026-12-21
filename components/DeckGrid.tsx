"use client";

import { Fragment, useMemo, useState } from "react";
import { colorRank } from "@/lib/colors";
import { DeckTile, type DeckTileData } from "./DeckArt";

type Key = "games" | "last" | "winRate" | "colors" | "name";
const winRate = (d: DeckTileData) => (d.games ? d.wins / d.games : -1);
const compare: Record<Key, (a: DeckTileData, b: DeckTileData) => number> = {
  games: (a, b) => a.games - b.games,
  last: (a, b) => a.lastKey.localeCompare(b.lastKey), // "" (never played) first; same day → game number
  winRate: (a, b) => winRate(a) - winRate(b),
  colors: (a, b) => colorRank(a.colors) - colorRank(b.colors),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
};
const BUTTONS: { key: Key; label: string; descFirst: boolean }[] = [
  { key: "games", label: "# of Games", descFirst: true },
  { key: "last", label: "Last played", descFirst: true },
  { key: "winRate", label: "Win %", descFirst: true },
  { key: "colors", label: "Colors", descFirst: false },
  { key: "name", label: "Name", descFirst: false },
];

/** "with at least [5] games": decks under it are listed after the rest when sorting by win %. */
export function MinGames({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <label className="row small" style={{ gap: 4 }}>
      with at least
      <input
        type="number"
        min={1}
        max={99}
        value={value}
        onChange={(e) => onChange(Math.max(1, Math.min(99, Number(e.target.value) || 1)))}
        style={{ width: 56 }}
        aria-label="Minimum games for win %"
      />
      games
    </label>
  );
}

/** "Count borrowers' games": off = only games the deck's owner piloted. */
export function BorrowersToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="row small" style={{ gap: 4 }} title="Include games other players played with these decks">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> Count games others played with them
    </label>
  );
}

/** Swap in the owner-only numbers when borrowers' games aren't counted. */
export function withPilots<T extends { games: number; wins: number; ownerGames: number; ownerWins: number }>(rows: T[], everyone: boolean): T[] {
  return everyone ? rows : rows.map((r) => ({ ...r, games: r.ownerGames, wins: r.ownerWins }));
}

/** A player's decks as picture tiles, with sort buttons: click to sort, click again to reverse. */
export function DeckGrid({ decks: allDecks, defaultMin = 5 }: { decks: DeckTileData[]; defaultMin?: number }) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "games", desc: true });
  const [minGames, setMinGames] = useState(defaultMin);
  const [everyone, setEveryone] = useState(false);
  const anyBorrowed = allDecks.some((d) => d.games !== d.ownerGames);
  const decks = useMemo(() => withPilots(allDecks, everyone), [allDecks, everyone]);
  const byWin = sort.key === "winRate";
  // Sorting by win %: decks with fewer than minGames games go after the rest (1 win in 1 game says little).
  const enough = (d: DeckTileData) => !byWin || d.games >= minGames;
  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    return [...decks].sort(
      (a, b) => Number(enough(b)) - Number(enough(a)) || dir * compare[sort.key](a, b) || compare.colors(a, b) || compare.name(a, b),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decks, sort, minGames]);
  const active = sorted.filter((d) => d.active);
  const retired = sorted.filter((d) => !d.active);
  return (
    <>
      <div className="row small sort-phone phone-only">
        <label className="row" style={{ gap: 6 }}>
          <span className="muted">Sort</span>
          <select
            value={`${sort.key}:${sort.desc ? "d" : "a"}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":");
              setSort({ key: key as Key, desc: dir === "d" });
            }}
            aria-label="Sort decks"
          >
            <option value="games:d">Most games</option>
            <option value="games:a">Fewest games</option>
            <option value="last:d">Played most recently</option>
            <option value="last:a">Played longest ago</option>
            <option value="winRate:d">Best win %</option>
            <option value="winRate:a">Worst win %</option>
            <option value="colors:a">Colors</option>
            <option value="name:a">Name A–Z</option>
            <option value="name:d">Name Z–A</option>
          </select>
        </label>
        {byWin && <MinGames value={minGames} onChange={setMinGames} />}
        {anyBorrowed && <BorrowersToggle value={everyone} onChange={setEveryone} />}
      </div>
      <div className="row small sort-row hide-phone" role="group" aria-label="Sort decks">
        <span className="muted">Sort decks:</span>
        {BUTTONS.map((b) => {
          const on = sort.key === b.key;
          return (
            <Fragment key={b.key}>
            <button
              type="button"
              className={`sort chip${on ? " on" : ""}`}
              aria-pressed={on}
              onClick={() => setSort((s) => (s.key === b.key ? { key: b.key, desc: !s.desc } : { key: b.key, desc: b.descFirst }))}
            >
              {b.label}
              <span className="arrow">{on ? (sort.desc ? "▼" : "▲") : "↕"}</span>
            </button>
            {b.key === "winRate" && on && <MinGames value={minGames} onChange={setMinGames} />}
            </Fragment>
          );
        })}
        {anyBorrowed && <BorrowersToggle value={everyone} onChange={setEveryone} />}
      </div>
      {active.length ? (
        <div className="deck-grid">
          {active.map((d, i) => (
            <Fragment key={d.deck_id}>
              {byWin && !enough(d) && (i === 0 || enough(active[i - 1])) && (
                <div className="grid-divider small muted">Fewer than {minGames} games</div>
              )}
              <DeckTile d={d} />
            </Fragment>
          ))}
        </div>
      ) : (
        <p className="muted">No decks yet.</p>
      )}
      {retired.length > 0 && (
        <details>
          <summary className="small muted">{retired.length} retired</summary>
          <div className="deck-grid" style={{ marginTop: 10 }}>
            {retired.map((d) => (
              <DeckTile key={d.deck_id} d={d} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}
