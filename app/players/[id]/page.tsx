import { deckSymbol } from "@/lib/symbols";
import { getYear, inYear } from "@/lib/year";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AvatarPicker } from "@/components/AvatarPicker";
import { type DeckTileData } from "@/components/DeckArt";
import { DeckGrid } from "@/components/DeckGrid";
import { GamesByDate } from "@/components/GameTiles";
import { requirePlayer } from "@/lib/auth";
import {
  getPlayer,
  listDeckCommanders,
  listDecks,
  listGames,
} from "@/lib/data";
import { ago, deckImages, deckRecords, defaultMinGames, gameKey } from "@/lib/deckView";
import { commanderNames, loadNames } from "@/lib/names";
import { canAddDeckFor, isAdmin } from "@/lib/permissions";

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePlayer();
  const { id } = await params;
  const player = await getPlayer(id);
  if (!player) notFound();
  const year = await getYear();
  const [allDecks, cmds, allGames, names] = await Promise.all([
    listDecks({ includeInactive: true }),
    listDeckCommanders(),
    listGames({ status: "approved" }),
    loadNames(),
  ]);
  const games = inYear(allGames, year);
  const decks = allDecks.filter((d) => d.owner_player_id === id);
  const records = deckRecords(games, new Map(decks.map((d) => [d.deck_id, d.owner_player_id])));
  const images = deckImages(cmds);
  const cmdNames = commanderNames(cmds);
  const mine = games.filter((g) => g.seats.some((s) => s.player_id === id));
  const wins = mine.filter((g) =>
    g.seats.some((s) => s.player_id === id && s.is_winner),
  ).length;

  const tiles: DeckTileData[] = decks.map((d) => {
    const r = records.get(d.deck_id) ?? { games: 0, wins: 0, last: "", lastKey: "", ownerGames: 0, ownerWins: 0 };
    return {
      ...d,
      symbol: deckSymbol(d),
      images: images.get(d.deck_id) ?? [],
      commander: cmdNames[d.deck_id] ?? "",
      ...r,
      lastAgo: ago(r.last),
    };
  });
  const active = tiles.filter((t) => t.active);

  // Other players' decks this player has piloted: their record with each one.
  const lent = new Map<string, { games: number; wins: number; last: string; lastKey: string }>();
  for (const g of mine)
    for (const s of g.seats) {
      if (s.player_id !== id || !s.deck_id) continue;
      const d = allDecks.find((x) => x.deck_id === s.deck_id);
      if (!d || d.owner_player_id === id) continue;
      const r = lent.get(d.deck_id) ?? { games: 0, wins: 0, last: "", lastKey: "" };
      r.games++;
      if (s.is_winner) r.wins++;
      const k = gameKey(g);
      if (k > r.lastKey) Object.assign(r, { lastKey: k, last: g.date });
      lent.set(d.deck_id, r);
    }
  const borrowedTiles: DeckTileData[] = [...lent.entries()].map(([deckId, r]) => {
    const d = allDecks.find((x) => x.deck_id === deckId)!;
    return {
      ...d,
      symbol: deckSymbol(d),
      images: images.get(deckId) ?? [],
      commander: cmdNames[deckId] ?? "",
      ...r,
      ownerGames: r.games,
      ownerWins: r.wins,
      lastAgo: ago(r.last),
      active: true,
      ownerName: names.players.get(d.owner_player_id)?.display_name ?? d.owner_player_id,
      href: `/decks/${deckId}?who=all`,
    };
  });
  return (
    <div className="stack">
      <div className="spread">
        <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
          <AvatarPicker
            playerId={id}
            avatar={player.avatar}
            crop={player.avatar_crop}
            fallback={
              [...tiles]
                .sort((a, b) => b.games - a.games)
                .find((t) => t.images.length)?.images[0] ?? ""
            }
            canEdit={me.player_id === id || isAdmin(me)}
          />
          <div>
            <h1 style={{ marginBottom: 4 }}>{player.display_name}</h1>
            <div className="muted">
              {mine.length} games · {wins} wins
              {mine.length
                ? ` · ${Math.round((wins / mine.length) * 100)}%`
                : ""}{" "}
              · {active.length} decks
            </div>
          </div>
        </div>
        <div className="row">
          <Link className="btn" href={`/stats?view=players&players=${id}`}>
            Stats
          </Link>
          {canAddDeckFor(me, player) && (
            <Link className="btn primary" href={`/decks/new?owner=${id}`}>
              + Add deck
            </Link>
          )}
        </div>
      </div>
      <DeckGrid decks={tiles} defaultMin={defaultMinGames(mine.length)} />
      {borrowedTiles.length > 0 && (
        <>
          <h2>Borrowed decks</h2>
          <p className="small muted" style={{ marginTop: -8 }}>
            Other players&apos; decks {player.display_name} has played, and how {player.display_name} did with them.
          </p>
          <DeckGrid decks={borrowedTiles} defaultMin={defaultMinGames(mine.length)} />
        </>
      )}
      <h2>Recent games</h2>
      {mine.length ? (
        <GamesByDate games={mine.slice(0, 12)} names={names} />
      ) : (
        <p className="muted">No games yet.</p>
      )}
    </div>
  );
}
