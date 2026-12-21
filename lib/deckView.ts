// Per-deck numbers and pictures shared by the deck page, player profiles and the Decks table.
import type { DeckCommander, GameWithSeats } from "./schema";

export interface DeckRecord {
  games: number;
  wins: number;
  /** ISO date of the latest approved game, "" if never played. */
  last: string;
  /** For sorting: date and game number of the day ("2026-12-19#08"), so a later game that day counts as more recent. */
  lastKey: string;
  /** The same, counting only games the deck's owner piloted (needs the owners map). */
  ownerGames: number;
  ownerWins: number;
}

/** "2026-12-19#08": sorts by date, then by game number within the day. */
export const gameKey = (g: { date: string; day_game_no: number }) => `${g.date}#${String(g.day_game_no).padStart(3, "0")}`;

/** Record of every deck (whoever piloted it) over approved, finished-or-not games. */
export function deckRecords(games: GameWithSeats[], ownerOf?: Map<string, string>): Map<string, DeckRecord> {
  const out = new Map<string, DeckRecord>();
  for (const g of games) {
    if (g.status !== "approved") continue;
    for (const s of g.seats) {
      if (!s.deck_id) continue;
      const r = out.get(s.deck_id) ?? { games: 0, wins: 0, last: "", lastKey: "", ownerGames: 0, ownerWins: 0 };
      r.games++;
      if (s.is_winner) r.wins++;
      if (ownerOf?.get(s.deck_id) === s.player_id) {
        r.ownerGames++;
        if (s.is_winner) r.ownerWins++;
      }
      const k = gameKey(g);
      if (k > r.lastKey) {
        r.lastKey = k;
        r.last = g.date;
      }
      out.set(s.deck_id, r);
    }
  }
  return out;
}

/** deck_id → card images of its commander and partner (no companion). */
export function deckImages(cmds: DeckCommander[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of [...cmds].sort((a, b) => a.slot - b.slot)) {
    if (c.role === "companion" || !c.image) continue;
    out.set(c.deck_id, [...(out.get(c.deck_id) ?? []), c.image]);
  }
  return out;
}

/**
 * Starting "at least N games" for ranking a player's decks by win %: about 5%
 * of their games, between 1 (every deck counts) and 5.
 */
export const defaultMinGames = (playerGames: number) => Math.max(1, Math.min(5, Math.round(playerGames * 0.05)));

/** "today", "yesterday", "12 days ago", "3 months ago". */
export function ago(iso: string, today = new Date()) {
  if (!iso) return "never";
  const days = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  if (days < 730) return `${Math.round(days / 30.4)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

/** Players who played in the last `days` days (by game date). Used to tuck away people who haven't played lately. */
export function recentPlayers(games: { date: string; seats: { player_id: string }[] }[], days = 180, today = new Date()): Set<string> {
  const cutoff = new Date(today.getTime() - days * 86400000).toISOString().slice(0, 10);
  const ids = new Set<string>();
  for (const g of games) if (g.date >= cutoff) for (const s of g.seats) ids.add(s.player_id);
  return ids;
}
