"use client";

import { useMemo, useState } from "react";
import { colorRank } from "@/lib/colors";
import { DeckTile, type DeckTileData } from "./DeckArt";

type Key = "games" | "last" | "winRate" | "colors" | "name";
const winRate = (d: DeckTileData) => (d.games ? d.wins / d.games : -1);
const compare: Record<Key, (a: DeckTileData, b: DeckTileData) => number> = {
  games: (a, b) => a.games - b.games,
  last: (a, b) => a.last.localeCompare(b.last), // "" (never played) first
  winRate: (a, b) => winRate(a) - winRate(b),
  colors: (a, b) => colorRank(a.colors) - colorRank(b.colors),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
};
const BUTTONS: { key: Key; label: string; descFirst: boolean }[] = [
  { key: "games", label: "Games", descFirst: true },
  { key: "last", label: "Last played", descFirst: true },
  { key: "winRate", label: "Win %", descFirst: true },
  { key: "colors", label: "Colors", descFirst: false },
  { key: "name", label: "Name", descFirst: false },
];

/** A player's decks as picture tiles, with sort buttons: click to sort, click again to reverse. */
export function DeckGrid({ decks }: { decks: DeckTileData[] }) {
  const [sort, setSort] = useState<{ key: Key; desc: boolean }>({ key: "games", desc: true });
  const sorted = useMemo(() => {
    const dir = sort.desc ? -1 : 1;
    return [...decks].sort((a, b) => dir * compare[sort.key](a, b) || compare.colors(a, b) || compare.name(a, b));
  }, [decks, sort]);
  const active = sorted.filter((d) => d.active);
  const retired = sorted.filter((d) => !d.active);
  return (
    <>
      <div className="row small" role="group" aria-label="Sort decks">
        <span className="muted">Sort decks:</span>
        {BUTTONS.map((b) => {
          const on = sort.key === b.key;
          return (
            <button
              key={b.key}
              type="button"
              className={`sort chip${on ? " on" : ""}`}
              aria-pressed={on}
              onClick={() => setSort((s) => (s.key === b.key ? { key: b.key, desc: !s.desc } : { key: b.key, desc: b.descFirst }))}
            >
              {b.label}
              <span className="arrow">{on ? (sort.desc ? "▼" : "▲") : "↕"}</span>
            </button>
          );
        })}
      </div>
      {active.length ? (
        <div className="deck-grid">
          {active.map((d) => (
            <DeckTile key={d.deck_id} d={d} />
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
