import Link from "next/link";
import { notFound } from "next/navigation";
import { findDoubles } from "@/lib/doubles";
import { approveGameAction, deleteGameAction, rejectGameAction } from "@/app/actions";
import { Comments } from "@/components/Comments";
import { GameCard, formatDate, resultLine } from "@/components/GameCard";
import { GameForm } from "@/components/GameForm";
import { deckImages } from "@/lib/deckView";
import { commanderNames } from "@/lib/names";
import { requirePlayer } from "@/lib/auth";
import { getGame, listComments, listDeckCommanders, listDecks, listGames, listPlayers, listRules, listWinConditions } from "@/lib/data";
import { loadNames } from "@/lib/names";
import { canEditGame, isAdmin } from "@/lib/permissions";

export default async function GamePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; cerror?: string }>;
}) {
  const me = await requirePlayer();
  const { id } = await params;
  const { edit, cerror } = await searchParams;
  const game = await getGame(id);
  if (!game) notFound();
  const [names, allCmds, comments] = await Promise.all([loadNames(), listDeckCommanders(), listComments("game", id)]);
  const editable = canEditGame(me, game);
  const admin = isAdmin(me);

  if (edit && editable) {
    // Keep players/decks that have since been deactivated so old games still edit cleanly.
    const used = new Set(game.seats.flatMap((s) => [s.player_id, s.deck_id]));
    const [players, decks, winConditions, rules, cmds] = await Promise.all([
      listPlayers({ includeInactive: true }).then((ps) => ps.filter((p) => p.active || used.has(p.player_id))),
      listDecks({ includeInactive: true }).then((ds) => ds.filter((d) => d.active || used.has(d.deck_id))),
      listWinConditions(),
      listRules(),
      listDeckCommanders(),
    ]);
    return (
      <div className="stack">
        <h1>Edit game</h1>
        <GameForm
          players={players}
          decks={decks}
          commanders={commanderNames(cmds)}
          images={Object.fromEntries([...deckImages(cmds)].map(([k, v]) => [k, v[0]]))}
          winConditions={winConditions}
          rules={rules}
          meId={me.player_id}
          gameId={game.game_id}
          rev={game.rev}
          initial={game}
          saveNote={
            !admin && game.status === "rejected" ? "Saving sends this game back to Henry to look at again." : undefined
          }
        />
      </div>
    );
  }

  // Only that day's games can be the same one. Shown to everyone: the players know best whether it was played twice.
  const double = findDoubles(await listGames({ from: game.date, to: game.date })).find((d) => d.game.game_id === id || d.like.game_id === id);
  const twin = double && (double.game.game_id === id ? double.like : double.game);

  return (
    <div className="stack">
      {double && twin && (
        <div className="notice small">
          <strong>Possibly logged twice.</strong> The same players, decks, turn order and winner are in <Link href={`/games/${twin.game_id}`}>game {twin.day_game_no}</Link>, logged by{" "}
          {names.players.get(twin.submitted_by)?.display_name ?? twin.submitted_by}. {admin ? <Link href="/queue">Review it in the queue</Link> : "An admin will check it."}
        </div>
      )}
      <div className="spread">
        <div>
          <h1 style={{ marginBottom: 2 }}>
            {formatDate(game.date)} · Game {game.day_game_no}{" "}
            <span className={`badge ${game.status}`} style={{ verticalAlign: "middle" }}>
              {game.status}
            </span>
          </h1>
          {resultLine(game, names) && <div className="muted">{resultLine(game, names)}</div>}
        </div>
        {editable && (
          <a className="btn" href={`/games/${id}?edit=1`}>
            Edit
          </a>
        )}
      </div>
      <GameCard game={game} names={names} images={deckImages(allCmds)} canEdit={editable} header={false} />
      <p className="small muted">
        Submitted by {names.players.get(game.submitted_by)?.display_name ?? game.submitted_by}
        {game.approved_by && <> · approved by {names.players.get(game.approved_by)?.display_name ?? game.approved_by}</>}
      </p>
      <Comments
        type="game"
        targetId={id}
        comments={comments}
        me={me}
        players={names.players}
        moderator={admin}
        placeholder="Add a note or comment about this game…"
        error={cerror}
      />
      {admin && (
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Admin</h3>
          <div className="row">
            {game.status !== "approved" && (
              <form action={approveGameAction}>
                <input type="hidden" name="id" value={id} />
                <button className="primary">Approve</button>
              </form>
            )}
            <form action={deleteGameAction}>
              <input type="hidden" name="id" value={id} />
              <button className="danger">Delete game</button>
            </form>
          </div>
          {game.status !== "rejected" && (
            <form action={rejectGameAction} className="row">
              <input type="hidden" name="id" value={id} />
              <input name="reason" placeholder="Reason for rejecting" required style={{ flex: 1 }} />
              <button className="danger">Reject</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
