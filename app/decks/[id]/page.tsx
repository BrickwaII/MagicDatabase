import { colorName } from "@/lib/colors";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { DeckArt } from "@/components/DeckArt";
import { formatDate } from "@/components/GameCard";
import { GameGrid } from "@/components/GameTiles";
import { addDeckNoteAction, deleteDeckChangeAction, syncDeckListAction } from "@/app/actions";
import { Pips } from "@/components/Pips";
import { requirePlayer } from "@/lib/auth";
import { getDeck, getPlayer, listComments, listDeckChanges, listDeckCommanders, listGames, todayIso } from "@/lib/data";
import { archidektId, isMoxfield } from "@/lib/decklist";
import { stretches } from "@/lib/deckHistory";
import { ago, deckImages, deckRecords } from "@/lib/deckView";
import { loadNames } from "@/lib/names";
import { canEditDeck, isAdmin } from "@/lib/permissions";

export default async function DeckPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string; who?: string; cerror?: string }> }) {
  const sp = await searchParams;
  const me = await requirePlayer();
  const { id } = await params;
  const deck = await getDeck(id);
  if (!deck) notFound();
  const [owner, cmds, games, names, changes, comments] = await Promise.all([
    getPlayer(deck.owner_player_id),
    listDeckCommanders(id),
    listGames({ status: "approved" }),
    loadNames(),
    listDeckChanges(id),
    listComments("deck", id),
  ]);
  const canEdit = canEditDeck(me, deck);
  const played = games.filter((g) => g.seats.some((s) => s.deck_id === id));
  const all = deckRecords(played, new Map([[id, deck.owner_player_id]])).get(id) ?? { games: 0, wins: 0, last: "", lastKey: "", ownerGames: 0, ownerWins: 0 };
  // Owner's own games by default; "?who=all" (from a borrower's profile) counts everyone's.
  const ownerOnly = sp.who !== "all";
  const rec = ownerOnly ? { ...all, games: all.ownerGames, wins: all.ownerWins } : all;
  // Play rate: how often the owner picks this deck, out of all the games they played.
  const ownerTotal = games.filter((g) => g.seats.some((s) => s.player_id === deck.owner_player_id)).length;
  const main = cmds.filter((c) => c.role !== "companion");
  const companion = cmds.find((c) => c.role === "companion");
  // Who has piloted it, if anyone besides the owner.
  const pilots = new Map<string, { games: number; wins: number }>();
  for (const g of played)
    for (const s of g.seats)
      if (s.deck_id === id) {
        const p = pilots.get(s.player_id) ?? { games: 0, wins: 0 };
        pilots.set(s.player_id, { games: p.games + 1, wins: p.wins + (s.is_winner ? 1 : 0) });
      }
  const borrowed = [...pilots.entries()].filter(([pid]) => pid !== deck.owner_player_id);

  return (
    <div className="stack">
      <div className="deck-hero">
        <DeckArt images={deckImages(cmds).get(id) ?? []} colors={deck.colors} name={deck.name} size="normal" />
        <div className="stack" style={{ flex: 1, minWidth: 240 }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>
              {deck.name} <Pips colors={deck.colors} />
              {colorName(deck.colors) && <span className="color-name">{colorName(deck.colors)}</span>}
              {deck.precon && <span className="badge" style={{ marginLeft: 8, verticalAlign: "middle" }}>Unaltered precon</span>}
            </h1>
            <div className="muted">
              <Link href={`/players/${deck.owner_player_id}`}>{owner?.display_name ?? deck.owner_player_id}</Link>&apos;s deck
              {!deck.active && " · retired"}
            </div>
          </div>
          <div>
            {main.map((c) => (
              <div key={c.slot}>
                <span className="small muted">{c.role === "partner" ? "Partner: " : "Commander: "}</span>
                <strong>{c.card_name || c.typed_name}</strong>
                {!c.scryfall_oracle_id && <span className="badge pending"> unlinked</span>}
              </div>
            ))}
            {companion && (
              <div>
                <span className="small muted">Companion: </span>
                {companion.card_name || companion.typed_name}
              </div>
            )}
          </div>
          {borrowed.length > 0 && (
            <div className="row small" role="group" aria-label="Whose games to count">
              <Link href={`/decks/${id}`} className={ownerOnly ? "chip on" : "chip"} scroll={false}>
                {owner?.display_name ?? "Owner"} only ({all.ownerGames})
              </Link>
              <Link href={`/decks/${id}?who=all`} className={ownerOnly ? "chip" : "chip on"} scroll={false}>
                Everyone ({all.games})
              </Link>
            </div>
          )}
          <div className="stat-row">
            <div>
              <div className="big">{rec.games}</div>
              <div className="small muted">games</div>
            </div>
            <div>
              <div className="big">{rec.wins}</div>
              <div className="small muted">wins</div>
            </div>
            <div>
              <div className="big">{rec.games ? `${Math.round((rec.wins / rec.games) * 100)}%` : "—"}</div>
              <div className="small muted">win rate</div>
            </div>
            <div title={`${all.ownerGames} of ${owner?.display_name ?? "the owner"}'s ${ownerTotal} games`}>
              <div className="big">{ownerTotal ? `${Math.round((all.ownerGames / ownerTotal) * 100)}%` : "—"}</div>
              <div className="small muted">play rate</div>
            </div>
            <div>
              <div className="big">{deck.bracket || "—"}</div>
              <div className="small muted">bracket</div>
            </div>
          </div>
          <div className="small muted">
            Last played: {rec.last ? `${formatDate(rec.last)} (${ago(rec.last)})` : "never"}
          </div>
          {borrowed.length > 0 && (
            <div className="small">
              Also piloted by{" "}
              {borrowed
                .map(([pid, r]) => `${names.players.get(pid)?.display_name ?? pid} (${r.wins}/${r.games})`)
                .join(", ")}
            </div>
          )}
          {deck.notes && <p className="small">{deck.notes}</p>}
          {deck.list_url && (
            <div className="small">
              <a href={deck.list_url} target="_blank" rel="noopener noreferrer">
                {isMoxfield(deck.list_url) ? "Decklist on Moxfield ↗" : "Decklist on Archidekt ↗"}
              </a>
            </div>
          )}
          {canEdit && (
            <div>
              <Link className="btn" href={`/decks/${id}/edit?back=deck`}>
                Edit deck
              </Link>
            </div>
          )}
        </div>
      </div>
      <h2 id="history">History</h2>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}
      <History deckId={id} changes={changes} played={played} canEdit={canEdit} listUrl={deck.list_url} />
      <h2>Games</h2>
      {played.length ? <GameGrid games={played} names={names} /> : <p className="muted">Not played yet.</p>}
      <Comments
        type="deck"
        targetId={id}
        comments={comments}
        me={me}
        players={names.players}
        moderator={isAdmin(me) || me.player_id === deck.owner_player_id}
        placeholder={`Say something about ${deck.name}…`}
        error={sp.cerror}
      />
    </div>
  );
}

const pct = (w: number, g: number) => (g ? `${Math.round((w / g) * 100)}%` : "—");

function History({
  deckId,
  changes,
  played,
  canEdit,
  listUrl,
}: {
  deckId: string;
  changes: Awaited<ReturnType<typeof listDeckChanges>>;
  played: Awaited<ReturnType<typeof listGames>>;
  canEdit: boolean;
  listUrl: string;
}) {
  const firstGame = played.map((g) => g.date).sort()[0];
  const created = changes.find((c) => c.kind === "created");
  const parts = stretches(deckId, changes.filter((c) => c.kind !== "created"), played);
  const label = (from: string, to: string) =>
    from ? `${formatDate(from)}${to ? ` → ${formatDate(to)}` : " → now"}` : to ? `Before ${formatDate(to)}` : "All games";
  return (
    <div className="stack">
      <div className="small muted">
        {created ? (
          <>
            {created.after === "new" ? "Brand new deck, added" : "Added to the tracker"} {formatDate(created.date)}
          </>
        ) : (
          "Tracked since before deck history began"
        )}
        {firstGame && <> · first game {formatDate(firstGame)}</>}
      </div>
      {parts.length > 1 || parts[0]?.changes.length ? (
        <div className="history">
          {parts.map((p, i) => (
            <div key={i} className="card history-stretch">
              <div className="spread">
                <strong className="small">{label(p.from, p.to)}</strong>
                <span className="small">
                  {p.games} game{p.games === 1 ? "" : "s"} · {p.wins} won · <strong>{pct(p.wins, p.games)}</strong>
                </span>
              </div>
              {p.changes.map((c) => (
                <div key={c.change_id} className="history-change small">
                  <span className={`badge kind-${c.kind}`}>{c.kind === "list" ? "decklist" : c.kind}</span> {c.summary}
                  {canEdit && (
                    <form action={deleteDeckChangeAction} style={{ display: "inline" }}>
                      <input type="hidden" name="deck_id" value={deckId} />
                      <input type="hidden" name="change_id" value={c.change_id} />
                      <button className="link small" title="Remove from the history" aria-label="Remove from the history">
                        ×
                      </button>
                    </form>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="small muted">
          No changes logged yet. Changing the bracket or commander logs it here automatically, and the win rate is split before and after each change.
        </p>
      )}
      {canEdit && (
        <div className="history-tools">
          {archidektId(listUrl) && (
            <form action={syncDeckListAction}>
              <input type="hidden" name="deck_id" value={deckId} />
              <button>Check Archidekt for changes</button>
            </form>
          )}
          <details>
            <summary className="small">Log a change</summary>
            <form action={addDeckNoteAction} className="row" style={{ marginTop: 8 }}>
              <input type="hidden" name="deck_id" value={deckId} />
              <input type="date" name="date" defaultValue={todayIso()} max={todayIso()} required />
              <input name="summary" placeholder="e.g. Cut the slow ramp, added three wraths" required style={{ flex: 1, minWidth: 220 }} />
              <button className="primary">Add</button>
            </form>
          </details>
          <details>
            <summary className="small">Paste the current decklist to compare</summary>
            <form action={syncDeckListAction} className="stack" style={{ marginTop: 8 }}>
              <input type="hidden" name="deck_id" value={deckId} />
              <textarea name="list" rows={8} placeholder={"1 Sol Ring\n1 Command Tower\n…  (Moxfield: More → Export → Copy plain text)"} required />
              <div>
                <button className="primary">Compare and save</button>
              </div>
            </form>
          </details>
        </div>
      )}
    </div>
  );
}
