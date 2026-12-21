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
import { ago, deckImages, deckRecords, defaultMinGames } from "@/lib/deckView";
import { commanderNames, loadNames } from "@/lib/names";
import { canAddDeckFor, isAdmin } from "@/lib/permissions";

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePlayer();
  const { id } = await params;
  const player = await getPlayer(id);
  if (!player) notFound();
  const [decks, cmds, games, names] = await Promise.all([
    listDecks({ owner: id, includeInactive: true }),
    listDeckCommanders(),
    listGames({ status: "approved" }),
    loadNames(),
  ]);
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
      images: images.get(d.deck_id) ?? [],
      commander: cmdNames[d.deck_id] ?? "",
      ...r,
      lastAgo: ago(r.last),
    };
  });
  const active = tiles.filter((t) => t.active);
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
      <h2>Recent games</h2>
      {mine.length ? (
        <GamesByDate games={mine.slice(0, 12)} names={names} />
      ) : (
        <p className="muted">No games yet.</p>
      )}
    </div>
  );
}
