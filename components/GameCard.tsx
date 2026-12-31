import Link from "next/link";
import { GUEST_PLAYER_ID, type Deck, type GameWithSeats, type Lookup, type Player } from "@/lib/schema";
import { splitDeckCell } from "@/lib/migrate";
import { DeckArt } from "./DeckArt";
import { GuestDeck } from "./GameTiles";
import { Pips } from "./Pips";
import { deckSymbol } from "@/lib/symbols";
import { idStripe } from "@/lib/idStripe";

export interface Names {
  players: Map<string, Player>;
  decks: Map<string, Deck>;
  winConditions: Map<string, Lookup>;
  rules: Map<string, Lookup>;
  /** deck_id → commander image URLs (both halves for partners). */
  images?: Map<string, string[]>;
}

/** "Sat, Dec 19" this year, "Sat, Dec 19, 2025" for other years. */
export function formatDate(iso: string, today = new Date()) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const year = d.getFullYear() !== today.getFullYear();
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
}

/** "Jeff won with Yarok", "Draw", "Unfinished". */
export function resultLine(game: GameWithSeats, names: Names) {
  if (game.result === "draw") return "Draw";
  if (game.result === "unfinished") return "Unfinished";
  const w = game.seats.find((s) => s.is_winner);
  if (!w) return "";
  const deck = w.deck_id ? names.decks.get(w.deck_id)?.name : w.guest_deck;
  return `${playerName(names, w.player_id)} won${deck ? ` with ${deck}` : ""}`;
}

export function playerName(names: Names, id: string) {
  return id === GUEST_PLAYER_ID ? "Guest" : (names.players.get(id)?.display_name ?? id);
}

/**
 * One game. With `images` (deck_id → commander card images) the seats are
 * shown as commander pictures; without, as a compact list (the queue).
 */
export function GameCard({
  game,
  names,
  showStatus = true,
  images,
  canEdit = false,
  header = true,
}: {
  game: GameWithSeats;
  names: Names;
  showStatus?: boolean;
  images?: Map<string, string[]>;
  /** Show an Edit link next to the notes. */
  canEdit?: boolean;
  /** The date line (off on the game's own page, which has it as its title). */
  header?: boolean;
}) {
  const resultLabel = game.result === "draw" ? "Draw" : game.result === "unfinished" ? "Unfinished" : null;
  return (
    <div className="card game" id={game.game_id}>
      {header && (
      <div className="spread">
        <Link href={`/games/${game.game_id}`}>
          <strong>{formatDate(game.date)}</strong> · Game {game.day_game_no}
        </Link>
        <span className="row">
          {resultLabel && <span className="badge">{resultLabel}</span>}
          {showStatus && <span className={`badge ${game.status}`}>{game.status}</span>}
        </span>
      </div>
      )}
      {images ? (
        <SeatCards game={game} names={names} images={images} />
      ) : (
      <div className="seats">
        {game.seats.map((s) => {
          const deck = s.deck_id ? names.decks.get(s.deck_id) : undefined;
          return (
            <div key={s.seat} className={`seat${s.is_winner ? " win" : ""}`}>
              <span className="n">{s.seat}</span>
              <span>
                {playerName(names, s.player_id)}
                {deck && (
                  <span className="muted">
                    {" "}
                    · <Link href={`/decks/${s.deck_id}`} className="deck-link">
                      <Pips colors={deck.colors} symbol={deckSymbol(deck)} /> {deck.name}
                    </Link>
                  </span>
                )}
                {!deck && s.guest_deck && (
                  <span className="muted">
                    {" "}
                    · <GuestDeck text={s.guest_deck} />
                  </span>
                )}
                {s.is_winner && <span className="crown"> ♛</span>}
              </span>
            </div>
          );
        })}
      </div>
      )}
      {images ? (
        <>
        {(game.brackets.length > 0 || game.win_conditions.length > 0 || game.additional_rules.length > 0 || game.notes) && (
        <dl className="game-details">
          {game.brackets.length > 0 && (
            <>
              <dt>Brackets</dt>
              <dd>{game.brackets.join(", ")}</dd>
            </>
          )}
          {game.result === "won" && game.win_conditions.length > 0 && (
            <>
              <dt>Win condition</dt>
              <dd>{game.win_conditions.map((w) => names.winConditions.get(w)?.name ?? w).join(", ")}</dd>
            </>
          )}
          {game.additional_rules.length > 0 && (
            <>
              <dt>Additional rules</dt>
              <dd>{game.additional_rules.map((r) => names.rules.get(r)?.name ?? r).join(", ")}</dd>
            </>
          )}
          {game.notes && (
            <>
              <dt>Notes</dt>
              <dd style={{ whiteSpace: "pre-wrap" }}>
                {game.notes}
                {canEdit && (
                  <>
                    {" "}
                    <Link href={`/games/${game.game_id}?edit=1#notes`} className="small">
                      Edit
                    </Link>
                  </>
                )}
              </dd>
            </>
          )}
        </dl>
        )}
        {canEdit && (!game.brackets.length || (game.result === "won" && !game.win_conditions.length) || !game.notes) && (
          <Link href={`/games/${game.game_id}?edit=1`} className="small">
            + Add details
            {[
              !game.brackets.length && "brackets",
              game.result === "won" && !game.win_conditions.length && "win condition",
              !game.additional_rules.length && "rules",
              !game.notes && "notes",
            ]
              .filter(Boolean)
              .join(", ")
              .replace(/^/, " (")
              .replace(/$/, ")")}
          </Link>
        )}
        </>
      ) : (
      <>
      <div className="small muted">
        {[
          game.brackets.length ? `Bracket ${game.brackets.join(", ")}` : "",
          game.win_conditions.map((w) => names.winConditions.get(w)?.name ?? w).join(", "),
          game.additional_rules.map((r) => names.rules.get(r)?.name ?? r).join(", "),
        ]
          .filter(Boolean)
          .join(" · ")}
      </div>
      {game.notes && <div className="small">{game.notes}</div>}
      </>
      )}
      {game.status === "rejected" && game.reject_reason && (
        <div className="small error">Rejected: {game.reject_reason}</div>
      )}
    </div>
  );
}

/** The game page's seats: each commander's card, with the deck and the player as links. */
function SeatCards({ game, names, images }: { game: GameWithSeats; names: Names; images: Map<string, string[]> }) {
  return (
    <div className="seat-cards">
      {game.seats.map((s) => {
        const deck = s.deck_id ? names.decks.get(s.deck_id) : undefined;
        const guest = s.player_id === GUEST_PLAYER_ID;
        const pics = deck ? (images.get(deck.deck_id) ?? []) : [];
        const owner = deck && deck.owner_player_id !== s.player_id ? names.players.get(deck.owner_player_id)?.display_name : undefined;
        return (
          <div
            key={s.seat}
            className={`seat-card${s.is_winner ? " win" : ""}`}
            style={{ "--id": idStripe(deck?.colors ?? (s.guest_deck ? splitDeckCell(s.guest_deck).colors : "")) } as React.CSSProperties}
          >
            <div className="seat-card-head small">
              <span className="seat-no">{s.seat}</span>
              {s.is_winner && <span className="crown">♛ Winner</span>}
            </div>
            {deck ? (
              <Link href={`/decks/${deck.deck_id}`} className="seat-card-art" title={`${deck.name}: deck page`}>
                <DeckArt images={pics} colors={deck.colors} symbol={deckSymbol(deck)} name={deck.name} size="art_crop" />
              </Link>
            ) : (
              <div className="seat-card-art">
                <DeckArt images={[]} colors={s.guest_deck ? splitDeckCell(s.guest_deck).colors : ""} name="" size="art_crop" />
              </div>
            )}
            <div className="seat-card-body">
              {deck ? (
                <Link href={`/decks/${deck.deck_id}`} className="seat-card-deck">
                  <Pips colors={deck.colors} symbol={deckSymbol(deck)} /> <strong>{deck.name}</strong>
                </Link>
              ) : s.guest_deck ? (
                <GuestDeck text={s.guest_deck} />
              ) : (
                <span className="muted">No deck</span>
              )}
              {owner && <div className="small muted">{owner}&apos;s deck</div>}
              <div>
                {guest ? (
                  <span className="muted">Guest</span>
                ) : (
                  <Link href={`/players/${s.player_id}`}>{playerName(names, s.player_id)}</Link>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
