import Link from "next/link";
import { assignGuestAction } from "@/app/actions";
import { formatDate } from "@/components/GameCard";
import { Pips } from "@/components/Pips";
import { requireAdmin } from "@/lib/auth";
import { listGames, listPlayers } from "@/lib/data";
import { groupGuestDecks, weekday, WEEKDAYS } from "@/lib/guests";
import { GUEST_PLAYER_ID } from "@/lib/schema";

export default async function Guests({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [games, players] = await Promise.all([listGames(), listPlayers()]);
  const groups = groupGuestDecks(games);
  const name = (id: string) => players.find((p) => p.player_id === id)?.display_name ?? id;
  const unnamed = games.reduce((n, g) => n + g.seats.filter((s) => s.player_id === GUEST_PLAYER_ID && !s.guest_deck.trim()).length, 0);

  return (
    <div className="stack">
      <h1>Guest decks</h1>
      <p className="muted">
        Decks that untracked guests played. If you know who played one, assign it to them (or add them as a new player): the ticked
        games move onto their record, and the deck is added to their list. Untick games that were someone else.
      </p>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}
      {groups.length === 0 && <p className="muted">No guest decks left to identify.</p>}

      <div className="stack">
        {groups.map((g) => {
          const days = g.byWeekday
            .map((n, i) => ({ n, d: WEEKDAYS[i] }))
            .filter((x) => x.n > 0)
            .sort((a, b) => b.n - a.n)
            .slice(0, 3)
            .map((x) => `${x.d} ${x.n}`)
            .join(", ");
          const withWho = g.companions
            .slice(0, 3)
            .map((c) => `${name(c.player_id)} ${c.games}`)
            .join(", ");
          return (
            <details key={g.key} className="card guest-group">
              <summary>
                <span className="guest-title">
                  {g.colors && <Pips colors={g.colors} />} <strong>{g.name}</strong>
                </span>
                <span className="small muted">
                  {g.games.length} game{g.games.length === 1 ? "" : "s"} · {g.wins} won · {g.first === g.last ? g.first : `${g.first} → ${g.last}`}
                  {days && <> · {days}</>}
                  {withWho && <> · with {withWho}</>}
                </span>
              </summary>
              {g.sameDays.length > 0 && (
                <p className="small" style={{ margin: "8px 0 0" }}>
                  <strong>Maybe the same person:</strong>{" "}
                  {g.sameDays.slice(0, 5).map((o, i) => (
                    <span key={o.key}>
                      {i > 0 && ", "}
                      {o.name} <span className="muted">({o.days} shared days, never at the same table)</span>
                    </span>
                  ))}
                </p>
              )}
              <form action={assignGuestAction} className="stack" style={{ marginTop: 10 }}>
                <input type="hidden" name="guest_deck" value={g.name} />
                <div className="guest-games">
                  {g.games.map(({ game, won }) => (
                    <label key={game.game_id} className="guest-game">
                      <input type="checkbox" name="game_id" value={game.game_id} defaultChecked />
                      <span>
                        <Link href={`/games/${game.game_id}`}>
                          {WEEKDAYS[weekday(game.date)]} {formatDate(game.date).replace(/^\w+, /, "")} · game {game.day_game_no}
                        </Link>
                        {won && <span className="crown"> ♛</span>}
                        <span className="small muted">
                          {" "}
                          with{" "}
                          {game.seats
                            .filter((s) => s.player_id !== GUEST_PLAYER_ID)
                            .map((s) => name(s.player_id))
                            .join(", ") || "only guests"}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="row">
                  <label>
                    <span className="lbl">Who played it?</span>
                    <select name="player_id" required defaultValue="">
                      <option value="" disabled>
                        Pick a player…
                      </option>
                      {players.map((p) => (
                        <option key={p.player_id} value={p.player_id}>
                          {p.display_name}
                        </option>
                      ))}
                      <option value="__new__">+ New player (type below)</option>
                    </select>
                  </label>
                  <label>
                    <span className="lbl">New player&apos;s name</span>
                    <input name="new_name" placeholder="Only for a new player" />
                  </label>
                  <button className="primary" type="submit" style={{ alignSelf: "flex-end" }}>
                    Assign ticked games
                  </button>
                </div>
              </form>
            </details>
          );
        })}
      </div>
      {unnamed > 0 && (
        <p className="small muted">
          {unnamed} more guest seat{unnamed === 1 ? " has" : "s have"} no deck name, so there&apos;s nothing to trace them by.
        </p>
      )}
    </div>
  );
}
