import Link from "next/link";
import type { GameWithSeats } from "@/lib/schema";
import { formatDate, playerName, type Names } from "./GameCard";
import { Pips } from "./Pips";

/** A small box per game: seats in turn order, the winner marked, details on the game page. */
export function GameTile({ game, names, showStatus = false }: { game: GameWithSeats; names: Names; showStatus?: boolean }) {
  const result = game.result === "draw" ? "Draw" : game.result === "unfinished" ? "Unfinished" : null;
  return (
    <Link href={`/games/${game.game_id}`} className="tile" id={game.game_id}>
      <div className="tile-head">
        <span>Game {game.day_game_no}</span>
        <span className="row" style={{ gap: 4 }}>
          {result && <span className="badge">{result}</span>}
          {showStatus && game.status !== "approved" && <span className={`badge ${game.status}`}>{game.status}</span>}
        </span>
      </div>
      <ol className="tile-seats">
        {game.seats.map((s) => {
          const deck = s.deck_id ? names.decks.get(s.deck_id) : undefined;
          return (
            <li key={s.seat} className={s.is_winner ? "win" : undefined}>
              <span className="who-name">
                {playerName(names, s.player_id)}
                {s.is_winner && <span className="crown"> ♛</span>}
              </span>
              {deck && (
                <span className="deck">
                  <Pips colors={deck.colors} /> {deck.name}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Link>
  );
}

/** Games grouped under one heading per day, newest day first, in a grid of tiles. */
export function GamesByDate({ games, names, showStatus = false }: { games: GameWithSeats[]; names: Names; showStatus?: boolean }) {
  const days = new Map<string, GameWithSeats[]>();
  for (const g of games) days.set(g.date, [...(days.get(g.date) ?? []), g]);
  const ordered = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <div className="days">
      {ordered.map(([date, list]) => (
        <section key={date}>
          <h3 className="day">
            {formatDate(date)} <span className="muted small">· {list.length} game{list.length === 1 ? "" : "s"}</span>
          </h3>
          <div className="tiles">
            {[...list]
              .sort((a, b) => a.day_game_no - b.day_game_no)
              .map((g) => (
                <GameTile key={g.game_id} game={g} names={names} showStatus={showStatus} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
