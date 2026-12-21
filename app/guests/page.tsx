import { HowItWorks } from "@/components/HowItWorks";
import Link from "next/link";
import { assignGuestAction, assignGuestPersonAction } from "@/app/actions";
import { formatDate } from "@/components/GameCard";
import { Pips } from "@/components/Pips";
import { requirePlayer } from "@/lib/auth";
import { listGames, listPlayers } from "@/lib/data";
import { groupGuestDecks, groupGuestPeople, weekday, WEEKDAYS, type GuestPerson } from "@/lib/guests";
import { isAdmin } from "@/lib/permissions";
import type { Player } from "@/lib/schema";
import { GUEST_PLAYER_ID } from "@/lib/schema";

export default async function Guests({ searchParams }: { searchParams: Promise<{ done?: string; error?: string }> }) {
  const me = await requirePlayer();
  const admin = isAdmin(me);
  const sp = await searchParams;
  const [allGames, players] = await Promise.all([listGames(), listPlayers()]);
  // Admins see every game; a player sees the games they sat in (they'll know who the guests were).
  const games = admin ? allGames : allGames.filter((g) => g.seats.some((s) => s.player_id === me.player_id));
  const people = groupGuestPeople(games);
  const groups = groupGuestDecks(games);
  const name = (id: string) => players.find((p) => p.player_id === id)?.display_name ?? id;
  const unnamed = games.reduce((n, g) => n + g.seats.filter((s) => s.player_id === GUEST_PLAYER_ID && !s.guest_deck.trim()).length, 0);

  return (
    <div className="stack">
      <h1>Guests</h1>
      <p className="muted lede">Know who a guest was? Pick them and assign their games.{!admin && " You see the games you played in."}</p>
      <HowItWorks>
        The ticked games move onto that player&apos;s record and their decks are added to their list. Nothing moves until you press Assign,
        and you can untick any game that was someone else. Guests named with their deck are written like &ldquo;Kefka - David&rdquo;; games
        with the same deck but no name are added unticked under &ldquo;probably also them&rdquo;. Two people can share a first name, so check
        the decks and days before assigning.
      </HowItWorks>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}

      <h2>Guests named with their deck</h2>
      {people.length === 0 ? (
        <p className="muted small">No named guests left.</p>
      ) : (
        <div className="stack">
          {people.map((p) => (
            <PersonGroup key={p.key} p={p} players={players} name={name} />
          ))}
        </div>
      )}

      <h2>Guest decks</h2>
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
                <PlayerChooser players={players} />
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

function PlayerChooser({ players, suggest }: { players: Player[]; suggest?: string }) {
  const match = suggest ? players.find((p) => p.display_name.toLowerCase() === suggest.toLowerCase()) : undefined;
  return (
    <div className="row">
      <label>
        <span className="lbl">Who was it?</span>
        <select name="player_id" required defaultValue={match ? match.player_id : suggest ? "__new__" : ""}>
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
        <input name="new_name" placeholder="Only for a new player" defaultValue={match ? "" : (suggest ?? "")} />
      </label>
      <button className="primary" type="submit" style={{ alignSelf: "flex-end" }}>
        Assign ticked games
      </button>
    </div>
  );
}

function PersonGroup({ p, players, name }: { p: GuestPerson; players: Player[]; name: (id: string) => string }) {
  const named = p.seats.filter((s) => s.named);
  const guessed = p.seats.filter((s) => !s.named);
  const days = p.byWeekday
    .map((n, i) => ({ n, d: WEEKDAYS[i] }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map((x) => `${x.d} ${x.n}`)
    .join(", ");
  const withWho = p.companions
    .slice(0, 3)
    .map((c) => `${name(c.player_id)} ${c.games}`)
    .join(", ");
  const existing = players.find((x) => x.display_name.toLowerCase() === p.name.toLowerCase());
  const row = (s: GuestPerson["seats"][number], ticked: boolean) => (
    <label key={`${s.game.game_id}:${s.seat}`} className="guest-game">
      <input type="checkbox" name="seat" value={`${s.game.game_id}:${s.seat}`} defaultChecked={ticked} />
      <span>
        <Link href={`/games/${s.game.game_id}`}>
          {WEEKDAYS[weekday(s.game.date)]} {formatDate(s.game.date).replace(/^\w+, /, "")}
        </Link>{" "}
        · {s.colors && <Pips colors={s.colors} />} {s.deck}
        {s.won && <span className="crown"> ♛</span>}
        <span className="small muted">
          {" "}
          with{" "}
          {s.game.seats
            .filter((x) => x.player_id !== GUEST_PLAYER_ID)
            .map((x) => name(x.player_id))
            .join(", ") || "only guests"}
        </span>
      </span>
    </label>
  );
  return (
    <details className="card guest-group">
      <summary>
        <span className="guest-title">
          <strong>{p.name}</strong>
          {existing && <span className="badge">a player called {existing.display_name} exists</span>}
        </span>
        <span className="small muted">
          {named.length} named game{named.length === 1 ? "" : "s"}
          {guessed.length > 0 && <> + {guessed.length} probably</>} · {p.decks.map((d) => `${d.deck} (${d.games})`).join(", ")}
          {days && <> · {days}</>}
          {withWho && <> · with {withWho}</>}
        </span>
      </summary>
      <form action={assignGuestPersonAction} className="stack" style={{ marginTop: 10 }}>
        <input type="hidden" name="person" value={p.name} />
        <div className="guest-games">{named.map((s) => row(s, true))}</div>
        {guessed.length > 0 && (
          <>
            <div className="small muted">Probably also {p.name}: same deck, no name written (unticked; tick the ones you&apos;re sure of)</div>
            <div className="guest-games">{guessed.map((s) => row(s, false))}</div>
          </>
        )}
        <PlayerChooser players={players} suggest={p.name} />
      </form>
    </details>
  );
}
