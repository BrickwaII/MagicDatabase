import { deckSymbol, isFaction, symbolName } from "@/lib/symbols";
import { getYear, inYear, yearOptions } from "@/lib/year";
import { YearSwitch } from "@/components/YearSwitch";
import { OpenOnDesktop, SubTabs } from "@/components/DeckSections";
import { CardPeek } from "@/components/CardPeek";
import { cardImage } from "@/lib/cardImage";
import { idStripe } from "@/lib/idStripe";
import { isMoxfield } from "@/lib/decklist";
import { GUEST_PLAYER_ID } from "@/lib/schema";
import { colorName } from "@/lib/colors";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/Comments";
import { DeckListView } from "@/components/DeckListView";
import { formatDate } from "@/components/GameCard";
import { GameGrid } from "@/components/GameTiles";
import { addDeckNoteAction, deleteDeckChangeAction } from "@/app/actions";
import { Pips } from "@/components/Pips";
import { requirePlayer } from "@/lib/auth";
import { getDeck, getPlayer, latestDeckList, listComments, listDeckChanges, listDeckCommanders, listGames, todayIso } from "@/lib/data";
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
  const year = await getYear();
  const [owner, cmds, allGames, names, changes, comments, deckList] = await Promise.all([
    getPlayer(deck.owner_player_id),
    listDeckCommanders(id),
    listGames({ status: "approved" }),
    loadNames(),
    listDeckChanges(id),
    listComments("deck", id),
    latestDeckList(id),
  ]);
  const canEdit = canEditDeck(me, deck);
  // Records and game lists count the chosen year; the deck's history always shows every game.
  const games = inYear(allGames, year);
  const playedEver = allGames.filter((g) => g.seats.some((s) => s.deck_id === id));
  const played = games.filter((g) => g.seats.some((s) => s.deck_id === id));
  const all = deckRecords(played, new Map([[id, deck.owner_player_id]])).get(id) ?? { games: 0, wins: 0, last: "", lastKey: "", ownerGames: 0, ownerWins: 0 };
  // Whose games count: the owner's by default; "?who=all" everyone's; "?who=<player>" one pilot's ("RANDOM" = guests).
  const pilotOf = (g: (typeof played)[number]) => g.seats.find((s) => s.deck_id === id)!;
  const who = sp.who === "all" ? "all" : sp.who && played.some((g) => pilotOf(g).player_id === sp.who) ? sp.who : deck.owner_player_id;
  const shown = who === "all" ? played : played.filter((g) => pilotOf(g).player_id === who);
  const shownRec = deckRecords(shown, new Map([[id, deck.owner_player_id]])).get(id) ?? { games: 0, wins: 0, last: "", lastKey: "", ownerGames: 0, ownerWins: 0 };
  const art = deckImages(cmds).get(id) ?? [];
  const changeCount = changes.filter((c) => c.kind !== "created").length;
  // Recent games: the latest 4, or everything from the last two game days if that's more.
  const newest = [...shown].sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no);
  const lastDays = [...new Set(newest.map((g) => g.date))].slice(0, 2);
  const onLastDays = newest.filter((g) => lastDays.includes(g.date));
  // Desktop: rows of three beside the header, 2 rows (3 for partners, whose two pictures make the header taller).
  // Phones: the latest 4, or the last two game days (up to 6).
  const recent = newest.slice(0, art.length > 1 ? 9 : 6);
  const phoneCount = Math.min(6, Math.max(4, onLastDays.length));
  const rec = { ...shownRec, games: shownRec.games, wins: shownRec.wins };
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

  const symbol = deckSymbol(deck);
  const symbolTitle = isFaction(symbol) ? symbolName(symbol) : colorName(deck.colors);
  return (
    <div className="stack">
      <div className="deck-hero">
        <div className={art.length ? "deck-banner" : "deck-banner no-art"} style={{ "--id": idStripe(deck.colors), ...(deck.art_y !== undefined ? { "--art-y": `${deck.art_y}%` } : {}) } as React.CSSProperties}>
          <div className={`db-art${art.length > 1 ? " pair" : ""}`} aria-hidden="true">
            {art.map((src, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={cardImage(src, "art_crop")} alt="" />
            ))}
          </div>
          {art.length > 0 && <CardPeek images={art} name={deck.name} />}
          <div className="db-text">
            <h1>
              {deck.name} <Pips colors={deck.colors} symbol={symbol} />
              {symbolTitle && <span className="color-name">{symbolTitle}</span>}
              {deck.precon && <span className="badge" style={{ marginLeft: 8, verticalAlign: "middle" }}>Unaltered precon</span>}
            </h1>
            <div className="muted">
              <Link href={`/players/${deck.owner_player_id}`}>{owner?.display_name ?? deck.owner_player_id}</Link>&apos;s deck
              {!deck.active && " · retired"}
            </div>
          </div>
        </div>
        <div className="dh-info stack">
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
            {deck.list_url && (
              <a className="small" href={deck.list_url} target="_blank" rel="noopener noreferrer">
                Open on {isMoxfield(deck.list_url) ? "Moxfield" : "Archidekt"} ↗
              </a>
            )}
          </div>
          {borrowed.length > 0 && (
            <div className="row small" role="group" aria-label="Whose games to count">
              <Link href={`/decks/${id}`} className={who === deck.owner_player_id ? "chip on" : "chip"} scroll={false}>
                {owner?.display_name ?? "Owner"} ({all.ownerGames})
              </Link>
              {borrowed.map(([pid, r]) => (
                <Link key={pid} href={`/decks/${id}?who=${encodeURIComponent(pid)}`} className={who === pid ? "chip on" : "chip"} scroll={false}>
                  {pid === GUEST_PLAYER_ID ? "Guests" : (names.players.get(pid)?.display_name ?? pid)} ({r.games})
                </Link>
              ))}
              <Link href={`/decks/${id}?who=all`} className={who === "all" ? "chip on" : "chip"} scroll={false}>
                Everyone ({all.games})
              </Link>
            </div>
          )}
        </div>
        <div className="dh-stats stat-row">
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
            {who === deck.owner_player_id && (
              <div className="play-rate" title={`${all.ownerGames} of ${owner?.display_name ?? "the owner"}'s ${ownerTotal} games`}>
                <div className="big">{ownerTotal ? `${Math.round((all.ownerGames / ownerTotal) * 100)}%` : "—"}</div>
                <div className="small muted">play rate</div>
              </div>
            )}
            {deck.bracket && (
              <div>
                <div className="big">{deck.bracket}</div>
                <div className="small muted">bracket</div>
              </div>
            )}
          </div>
        <div className="dh-rest stack">
          <div className="small muted">
            Last played: {rec.last ? `${formatDate(rec.last)} (${ago(rec.last)})` : "never"}
          </div>
          {deck.notes && <p className="small">{deck.notes}</p>}
          {canEdit && (
            <div>
              <Link className="btn" href={`/decks/${id}/edit?back=deck`}>
                Edit or update deck
              </Link>
            </div>
          )}
        </div>
        {recent.length > 0 && (
          <section className="dh-recent">
            <h3 className="day">
              Recent games{" "}
              <span className="day-count hide-phone">{recent.length === shown.length ? "all of them" : `latest ${recent.length} of ${shown.length}`}</span>
              <span className="day-count phone-only-inline">
                {Math.min(recent.length, phoneCount) === shown.length ? "all of them" : `latest ${Math.min(recent.length, phoneCount)} of ${shown.length}`}
              </span>
            </h3>
            <GameGrid games={recent} names={names} phoneLimit={phoneCount} />
          </section>
        )}
      </div>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}
      <div className="deck-lower">
        <OpenOnDesktop
          id="decklist"
          className="history-section deck-sec-list"
          summary={
            <>
              <h2>Decklist</h2>
              <span className="small muted">{deckList ? "List and history" : "No list saved yet"}</span>
            </>
          }
        >
          <SubTabs
            optionsFor="list"
            tabs={[
              {
                key: "list",
                label: "List",
                content: (
                  <DeckListView
                    deckId={id}
                    listUrl={deck.list_url}
                    list={deckList}
                    canEdit={canEdit}
                    commanders={main.filter((c) => c.card_name).map((c) => c.card_name)}
                    companion={companion?.card_name ?? ""}
                    hideLink
                    bare
                    prints={{
                      ...deck.card_art,
                      // The commanders show the art picked for the deck.
                      ...Object.fromEntries([...main, ...(companion ? [companion] : [])].filter((c) => c.card_name && c.scryfall_id).map((c) => [c.card_name, c.scryfall_id])),
                    }}
                  />
                ),
              },
              {
                key: "history",
                label: <>History{changeCount ? ` (${changeCount})` : ""}</>,
                content: <History deckId={id} changes={changes} played={playedEver} canEdit={canEdit} />,
              },
            ]}
          />
        </OpenOnDesktop>
        {(shown.length > Math.min(recent.length, phoneCount) || (year !== "all" && playedEver.length > 0)) && (
          <details className="history-section deck-sec-games" id="all-games">
            <summary>
              <h2>All games</h2>
              <span className="small muted">
                {shown.length} game{shown.length === 1 ? "" : "s"}
                {who !== "all" && borrowed.length > 0 && <> with {who === GUEST_PLAYER_ID ? "guests" : (names.players.get(who)?.display_name ?? who)} piloting</>}
              </span>
            </summary>
            <div className="row small muted" style={{ alignItems: "center", gap: 8, margin: "4px 0 10px" }}>
              Showing
              <YearSwitch years={yearOptions(allGames, year)} value={year} />
              <span>(this also sets the year for stats on every page)</span>
            </div>
            {shown.length > 0 ? <GameGrid games={shown} names={names} /> : <p className="small muted">No games in {year}.</p>}
          </details>
        )}
      </div>
      {shown.length === 0 && <p className="muted">Not played yet.</p>}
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

type Diff = { added: { name: string; qty: number }[]; removed: { name: string; qty: number }[] };

/** A decklist change as Added / Removed lists; other changes (and older entries) as their summary. */
function ChangeText({ change }: { change: Awaited<ReturnType<typeof listDeckChanges>>[number] }) {
  let d: Diff | null = null;
  try {
    d = change.details ? (JSON.parse(change.details) as Diff) : null;
  } catch {}
  if (!d) return <>{change.summary}</>;
  const names = (xs: Diff["added"]) => xs.map((x) => (x.qty > 1 ? `${x.qty} ${x.name}` : x.name));
  const count = (xs: Diff["added"]) => xs.reduce((n, x) => n + x.qty, 0);
  // A small change (up to 8 different cards) shows the cards themselves on wider screens, 4 to a row; phones keep the list.
  const few = d.added.length + d.removed.length > 0 && d.added.length + d.removed.length <= 8;
  const pics = few && (
    <span className="diff-cards">
      {[...d.added.map((x) => ({ ...x, add: true })), ...d.removed.map((x) => ({ ...x, add: false }))].map((x) => (
        <span key={`${x.add}${x.name}`} className={`diff-card ${x.add ? "add" : "cut"}`} title={`${x.add ? "Added" : "Removed"}: ${x.qty > 1 ? `${x.qty} ` : ""}${x.name}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`https://api.scryfall.com/cards/named?exact=${encodeURIComponent(x.name)}&format=image&version=normal`} alt={x.name} loading="lazy" />
          <span className="diff-card-tag">
            {x.add ? "+" : "−"}
            {x.qty > 1 ? x.qty : ""}
          </span>
        </span>
      ))}
    </span>
  );
  return (
    <span className={`diff${few ? " has-pics" : ""}`}>
      {pics}
      {change.summary.startsWith("Switched") && <span>{change.summary.split(":")[0]}. </span>}
      {d.added.length > 0 && (
        <span className="diff-part">
          <strong className="diff-add">Added {count(d.added)}:</strong>{" "}
          {names(d.added).map((n, i) => (
            <span key={n}>
              {i > 0 && " · "}
              {n}
            </span>
          ))}
        </span>
      )}
      {d.removed.length > 0 && (
        <span className="diff-part">
          <strong className="diff-cut">Removed {count(d.removed)}:</strong>{" "}
          {names(d.removed).map((n, i) => (
            <span key={n}>
              {i > 0 && " · "}
              {n}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

const pct = (w: number, g: number) => (g ? `${Math.round((w / g) * 100)}%` : "—");

function History({
  deckId,
  changes,
  played,
  canEdit,
}: {
  deckId: string;
  changes: Awaited<ReturnType<typeof listDeckChanges>>;
  played: Awaited<ReturnType<typeof listGames>>;
  canEdit: boolean;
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
                  <span className="small muted history-date">{formatDate(c.date)}</span>{" "}
                  <span className={`badge kind-${c.kind}`}>{c.kind === "list" ? "decklist" : c.kind}</span> <ChangeText change={c} />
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
          <details>
            <summary className="small">Log a change</summary>
            <form action={addDeckNoteAction} className="row" style={{ marginTop: 8 }}>
              <input type="hidden" name="deck_id" value={deckId} />
              <input type="date" name="date" defaultValue={todayIso()} max={todayIso()} required />
              <input name="summary" placeholder="e.g. Cut the slow ramp, added three wraths" required style={{ flex: 1, minWidth: 220 }} />
              <button className="primary">Add</button>
            </form>
          </details>
        </div>
      )}
    </div>
  );
}
