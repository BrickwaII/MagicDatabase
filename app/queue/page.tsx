import { deckSymbol } from "@/lib/symbols";
import { approveGameAction, deleteGameAction, keepBothGamesAction, rejectGameAction } from "@/app/actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { findDoubles } from "@/lib/doubles";
import { GameCard } from "@/components/GameCard";
import { BulkLink } from "@/components/BulkLink";
import { requireAdmin } from "@/lib/auth";
import { listDeckCommanders, listDecks, listGames } from "@/lib/data";
import { loadNames } from "@/lib/names";

export default async function Queue({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const { error } = await searchParams;
  const [games, decks, names, cmds] = await Promise.all([listGames(), listDecks(), loadNames(), listDeckCommanders()]);
  const pending = games.filter((g) => g.status === "pending");
  const doubles = findDoubles(games);
  const who = (id: string) => names.players.get(id)?.display_name ?? id;
  const unresolved = decks.filter((d) => d.commander_status === "unresolved");
  // Oldest first, so the queue is worked in order.
  pending.reverse();
  return (
    <div className="stack">
      <h1>Approval queue</h1>
      {error && <div className="error">{error}</div>}
      {pending.length === 0 ? (
        <p className="muted">Nothing waiting. 🎉</p>
      ) : (
        pending.map((g) => (
          <div key={g.game_id} className="stack">
            <GameCard game={g} names={names} />
            <div className="row">
              <span className="small muted">
                from {names.players.get(g.submitted_by)?.display_name ?? g.submitted_by}
                {g.rev > 1 && " · edited"}
              </span>
              <form action={approveGameAction}>
                <input type="hidden" name="id" value={g.game_id} />
                <button className="primary">Approve</button>
              </form>
              <form action={rejectGameAction} className="row" style={{ flex: 1 }}>
                <input type="hidden" name="id" value={g.game_id} />
                <input name="reason" placeholder="Reason" required style={{ flex: 1, minWidth: 140 }} />
                <button className="danger">Reject</button>
              </form>
            </div>
          </div>
        ))
      )}

      <h2>Possible double entries</h2>
      {doubles.length === 0 ? (
        <p className="muted">No games look logged twice.</p>
      ) : (
        <>
          <p className="small muted">These count in stats until you delete one.</p>
          {doubles.map((d) => (
            <div key={d.game.game_id} className={`card stack double${d.differentPeople ? " two-people" : ""}`}>
              <div>
                <strong>{d.differentPeople ? `Logged by both ${who(d.like.submitted_by)} and ${who(d.game.submitted_by)}` : `Logged twice by ${who(d.game.submitted_by)}`}</strong>
                <div className="small muted">Same players, decks, turn order and winner.</div>
              </div>
              <div className="double-pair">
                {[d.like, d.game].map((g) => (
                  <div key={g.game_id} className="stack">
                    <GameCard game={g} names={names} />
                    <form action={deleteGameAction}>
                      <input type="hidden" name="id" value={g.game_id} />
                      <input type="hidden" name="back" value="queue" />
                      <ConfirmButton className="danger" message={`Delete game ${g.day_game_no}, logged by ${who(g.submitted_by)}? This can't be undone.`}>
                        Delete game {g.day_game_no}
                      </ConfirmButton>
                    </form>
                  </div>
                ))}
              </div>
              <form action={keepBothGamesAction}>
                <input type="hidden" name="id" value={d.game.game_id} />
                <input type="hidden" name="other" value={d.like.game_id} />
                <button>Both were played, keep them</button>
              </form>
            </div>
          ))}
        </>
      )}

      <h2>Decks to link to a real commander</h2>
      {unresolved.length === 0 ? (
        <p className="muted">All decks are linked to Scryfall cards.</p>
      ) : (
        <BulkLink
          decks={unresolved.map((d) => ({
            deck_id: d.deck_id,
            name: d.name,
            colors: d.colors,
            symbol: deckSymbol(d),
            owner: names.players.get(d.owner_player_id)?.display_name ?? d.owner_player_id,
            slots: cmds
              .filter((c) => c.deck_id === d.deck_id && c.role !== "companion" && !c.scryfall_oracle_id)
              .map((c) => ({ slot: c.slot, typed: c.typed_name || d.name })),
          }))}
        />
      )}
    </div>
  );
}
