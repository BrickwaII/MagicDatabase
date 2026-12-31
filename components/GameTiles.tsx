import { GUEST_PLAYER_ID } from "@/lib/schema";
import { cardImage } from "@/lib/cardImage";
import Link from "next/link";
import type { GameWithSeats } from "@/lib/schema";
import { formatDate, playerName, type Names } from "./GameCard";
import { splitDeckCell } from "@/lib/migrate";
import { FitDeckLink } from "./FitDeckLink";
import { Pips } from "./Pips";
import { idStripe } from "@/lib/idStripe";
import { deckSymbol } from "@/lib/symbols";

/** A small box per game: seats in turn order, the winner marked, details on the game page. */
export function GameTile({ game, names, showStatus = false, showDate = false, className }: { game: GameWithSeats; names: Names; showStatus?: boolean; showDate?: boolean; className?: string }) {
  const result = game.result === "draw" ? "Draw" : game.result === "unfinished" ? "Unfinished" : null;
  return (
    <div className={className ? `tile ${className}` : "tile"} id={game.game_id}>
      <TileArt game={game} names={names} />
      <div className="tile-head">
        {/* Covers the whole tile (see .tile-link), so anywhere but a deck name opens the game. */}
        <Link href={`/games/${game.game_id}`} className="tile-link">{showDate ? `${formatDate(game.date).replace(/^\w+, /, "")} · #${game.day_game_no}` : `Game ${game.day_game_no}`}</Link>
        <span className="row" style={{ gap: 4 }}>
          {result && <span className="badge">{result}</span>}
          {showStatus && game.status !== "approved" && <span className={`badge ${game.status}`}>{game.status}</span>}
        </span>
      </div>
      <ol className="tile-seats">
        {game.seats.map((s) => {
          const deck = s.deck_id ? names.decks.get(s.deck_id) : undefined;
          const colors = deck?.colors ?? (s.guest_deck ? splitDeckCell(s.guest_deck).colors : "");
          return (
            <li key={s.seat} className={s.is_winner ? "win" : undefined}>
              <span className="seat-sym">{colors && <Pips colors={colors} symbol={deck && deckSymbol(deck)} />}</span>
              <span className="who-name">
                {s.player_id === GUEST_PLAYER_ID ? (
                  playerName(names, s.player_id)
                ) : (
                  <Link href={`/players/${s.player_id}`} className="deck-link player-link">
                    {playerName(names, s.player_id)}
                  </Link>
                )}
                {s.is_winner && <span className="crown"> ♛</span>}
              </span>
              {deck?.short_name && <FitDeckLink href={`/decks/${s.deck_id}`} name={deck.name} short={deck.short_name} />}
              {deck && !deck.short_name && (
                <Link href={`/decks/${s.deck_id}`} className="deck deck-link" title={`${deck.name}: deck page`}>
                  {deck.name}
                </Link>
              )}
              {!deck && s.guest_deck && <GuestDeck text={s.guest_deck} pips={false} />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A guest's deck as typed: colour emoji become a symbol (unless `pips` is off), shown in italics since it isn't a tracked deck. */
export function GuestDeck({ text, pips = true }: { text: string; pips?: boolean }) {
  const { colors, name } = splitDeckCell(text);
  return (
    <span className="deck guest-deck">
      {pips && colors && <Pips colors={colors} />} {name}
    </span>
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
            {formatDate(date)} <span className="day-count">{list.length} game{list.length === 1 ? "" : "s"}</span>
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

/** Games as one wide grid of tiles, newest first, each showing its own date (for a deck's games, which are rarely two a day). */
export function GameGrid({ games, names, phoneLimit }: { games: GameWithSeats[]; names: Names; phoneLimit?: number }) {
  const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no);
  return (
    <div className="tiles">
      {sorted.map((g, i) => (
        <GameTile key={g.game_id} game={g} names={names} showDate className={phoneLimit !== undefined && i >= phoneLimit ? "hide-phone" : undefined} />
      ))}
    </div>
  );
}

/** The winner's commander art across the top of a tile; the deck colours if there's no art; plain for draws. */
function TileArt({ game, names }: { game: GameWithSeats; names: Names }) {
  const win = game.seats.find((s) => s.is_winner);
  const deck = win?.deck_id ? names.decks.get(win.deck_id) : undefined;
  const art = deck ? (names.images?.get(deck.deck_id) ?? []) : [];
  const colors = deck?.colors ?? (win?.guest_deck ? splitDeckCell(win.guest_deck).colors : "");
  return (
    <div className={`tile-art${art.length > 1 ? " pair" : ""}`} style={{ "--id": idStripe(colors), ...(deck?.art_y !== undefined ? { "--art-y": `${deck.art_y}%` } : {}) } as React.CSSProperties} aria-hidden="true">
      {art.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={cardImage(src, "art_crop")} alt="" loading="lazy" />
      ))}
    </div>
  );
}
