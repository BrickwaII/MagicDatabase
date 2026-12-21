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
  const named = all.filter((s) => s.why === "named");
  const same = all.filter((s) => s.why === "same");
  return (
    <div className="stack">
      <h1>Borrowed decks</h1>
      <p className="muted">
        Games where someone played another player&apos;s deck but the game was filed as the pilot&apos;s own deck. Moving them puts the
        games on the owner&apos;s deck; the pilot still gets the win or loss. Nothing moves until you press Move.
      </p>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}

      <h2>Owner written in brackets</h2>
      <p className="small muted">Like &ldquo;Sokka (Steve)&rdquo;. Ticked, since the owner was written down.</p>
      {named.length === 0 ? <p className="muted small">None left.</p> : named.map((s) => <Suggestion key={s.from.deck_id + s.owner.player_id} s={s} pilot={name(s.from.owner_player_id)} ticked />)}

      <h2>Same name and colours as someone else&apos;s deck</h2>
      <p className="small muted">
        The pilot&apos;s copy has fewer games than the other player&apos;s, so it may have been borrowed, but two people can own the same
        deck (precons especially). Unticked: tick the games you know were borrowed.
      </p>
      {same.length === 0 ? <p className="muted small">None left.</p> : same.map((s) => <Suggestion key={s.from.deck_id + s.owner.player_id} s={s} pilot={name(s.from.owner_player_id)} ticked={false} />)}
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
          <Pips colors={s.from.colors} /> <span className="muted small">({s.seats.length} game{s.seats.length === 1 ? "" : "s"})</span>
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
