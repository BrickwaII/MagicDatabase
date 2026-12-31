import { deckSymbol } from "@/lib/symbols";
import { HowItWorks } from "@/components/HowItWorks";
import Link from "next/link";
import { moveBorrowedAction } from "@/app/actions";
import { formatDate } from "@/components/GameCard";
import { Pips } from "@/components/Pips";
import { requireAdmin } from "@/lib/auth";
import { borrowSuggestions, type BorrowSuggestion } from "@/lib/borrowed";
import { listDecks, listGames, listPlayers } from "@/lib/data";

export const metadata = { title: "Borrowed decks · Commander Tracker" };

export default async function Borrowed({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [decks, players, games] = await Promise.all([listDecks({ includeInactive: true }), listPlayers({ includeInactive: true }), listGames({ status: "approved" })]);
  const all = borrowSuggestions(decks, players, games);
  const name = (id: string) => players.find((p) => p.player_id === id)?.display_name ?? id;
  return (
    <div className="stack">
      <h1>Borrowed decks</h1>
      <p className="muted lede">Games played with someone else&apos;s deck but filed as the pilot&apos;s own. Move them onto the owner&apos;s deck.</p>
      <HowItWorks>
        The pilot still gets the win or loss. Nothing moves until you press Move. Only decks with the owner written in brackets, like
        &ldquo;Sokka (Steve)&rdquo;, are listed: lots of people own the same deck, so a matching name alone doesn&apos;t mean it was
        borrowed. For a borrowed game with no name written, edit the game and pick the owner&apos;s deck.
      </HowItWorks>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}

      {all.length === 0 ? <p className="muted small">None left.</p> : all.map((s) => <Suggestion key={s.from.deck_id + s.owner.player_id} s={s} pilot={name(s.from.owner_player_id)} ticked />)}
    </div>
  );
}

function Suggestion({ s, pilot, ticked }: { s: BorrowSuggestion; pilot: string; ticked: boolean }) {
  const target = s.into ? `${s.owner.display_name}'s ${s.into.name}` : `${s.owner.display_name} (as their deck)`;
  return (
    <form action={moveBorrowedAction} className="card stack">
      <input type="hidden" name="from" value={s.from.deck_id} />
      <input type="hidden" name="owner" value={s.owner.player_id} />
      <input type="hidden" name="owner_name" value={s.owner.display_name} />
      {s.into && <input type="hidden" name="into" value={s.into.deck_id} />}
      <div className="spread">
        <span>
          <Link href={`/decks/${s.from.deck_id}`}>
            <strong>
              {pilot}&apos;s {s.from.name}
            </strong>
          </Link>{" "}
          <Pips colors={s.from.colors} symbol={deckSymbol(s.from)} /> <span className="muted small">({s.seats.length} game{s.seats.length === 1 ? "" : "s"})</span>
          {"  →  "}
          {s.into ? (
            <Link href={`/decks/${s.into.deck_id}`}>
              <strong>{target}</strong>
            </Link>
          ) : (
            <strong>{target}</strong>
          )}
          {s.into && <span className="muted small"> ({s.ownerGames} of their own)</span>}
        </span>
      </div>
      <div className="guest-games">
        {s.seats.map((g) => (
          <label key={g.game_id} className="guest-game">
            <input type="checkbox" name="game_id" value={g.game_id} defaultChecked={ticked} />
            <span>
              <Link href={`/games/${g.game_id}`}>
                {formatDate(g.date)} · #{g.day_game_no}
              </Link>
              {g.won && <span className="crown"> ♛</span>}
            </span>
          </label>
        ))}
      </div>
      <div>
        <button type="submit" className={ticked ? "primary" : ""}>
          Move ticked games to {target}
        </button>
      </div>
    </form>
  );
}
