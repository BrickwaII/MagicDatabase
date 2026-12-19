import Link from "next/link";
import { notFound } from "next/navigation";
import { DeckArt } from "@/components/DeckArt";
import { formatDate } from "@/components/GameCard";
import { GamesByDate } from "@/components/GameTiles";
import { Pips } from "@/components/Pips";
import { requirePlayer } from "@/lib/auth";
import { getDeck, getPlayer, listDeckCommanders, listGames } from "@/lib/data";
import { ago, deckImages, deckRecords } from "@/lib/deckView";
import { loadNames } from "@/lib/names";
import { canEditDeck } from "@/lib/permissions";

export default async function DeckPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePlayer();
  const { id } = await params;
  const deck = await getDeck(id);
  if (!deck) notFound();
  const [owner, cmds, games, names] = await Promise.all([getPlayer(deck.owner_player_id), listDeckCommanders(id), listGames({ status: "approved" }), loadNames()]);
  const played = games.filter((g) => g.seats.some((s) => s.deck_id === id));
  const rec = deckRecords(played).get(id) ?? { games: 0, wins: 0, last: "" };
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
          {canEditDeck(me, deck) && (
            <div>
              <Link className="btn" href={`/decks/${id}/edit?back=deck`}>
                Edit deck
              </Link>
            </div>
          )}
        </div>
      </div>
      <h2>Games</h2>
      {played.length ? <GamesByDate games={played} names={names} /> : <p className="muted">Not played yet.</p>}
    </div>
  );
}
