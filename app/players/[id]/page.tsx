import Link from "next/link";
import { notFound } from "next/navigation";
import { AvatarPicker } from "@/components/AvatarPicker";
import { DeckTile, type DeckTileData } from "@/components/DeckArt";
import { GamesByDate } from "@/components/GameTiles";
import { requirePlayer } from "@/lib/auth";
import {
  getPlayer,
  listDeckCommanders,
  listDecks,
  listGames,
} from "@/lib/data";
import { ago, deckImages, deckRecords } from "@/lib/deckView";
import { commanderNames, loadNames } from "@/lib/names";
import { canAddDeckFor, isAdmin } from "@/lib/permissions";

export default async function PlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sort?: string }>;
}) {
  const me = await requirePlayer();
  const { id } = await params;
  const { sort = "games" } = await searchParams;
  const player = await getPlayer(id);
  if (!player) notFound();
  const [decks, cmds, games, names] = await Promise.all([
    listDecks({ owner: id, includeInactive: true }),
    listDeckCommanders(),
    listGames({ status: "approved" }),
    loadNames(),
  ]);
  const records = deckRecords(games);
  const images = deckImages(cmds);
  const cmdNames = commanderNames(cmds);
  const mine = games.filter((g) => g.seats.some((s) => s.player_id === id));
  const wins = mine.filter((g) =>
    g.seats.some((s) => s.player_id === id && s.is_winner),
  ).length;

  const tiles: DeckTileData[] = decks.map((d) => {
    const r = records.get(d.deck_id) ?? { games: 0, wins: 0, last: "" };
    return {
      ...d,
      images: images.get(d.deck_id) ?? [],
      commander: cmdNames[d.deck_id] ?? "",
      ...r,
      lastAgo: ago(r.last),
    };
  });
  const order: Record<string, (a: DeckTileData, b: DeckTileData) => number> = {
    games: (a, b) => b.games - a.games,
    recent: (a, b) => b.last.localeCompare(a.last),
    oldest: (a, b) => a.last.localeCompare(b.last),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  tiles.sort(
    (a, b) =>
      (order[sort] ?? order.games)(a, b) || a.name.localeCompare(b.name),
  );
  const active = tiles.filter((t) => t.active);
  const retired = tiles.filter((t) => !t.active);
  const sortLink = (key: string, label: string) =>
    sort === key ? (
      <strong>{label}</strong>
    ) : (
      <Link href={`/players/${id}?sort=${key}`}>{label}</Link>
    );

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
      <div className="row small">
        <span className="muted">Sort decks:</span>{" "}
        {sortLink("games", "Most played")} ·{" "}
        {sortLink("recent", "Played recently")} ·{" "}
        {sortLink("oldest", "Not played for longest")} ·{" "}
        {sortLink("name", "A–Z")}
      </div>
      {active.length ? (
        <div className="deck-grid">
          {active.map((d) => (
            <DeckTile key={d.deck_id} d={d} />
          ))}
        </div>
      ) : (
        <p className="muted">No decks yet.</p>
      )}
      {retired.length > 0 && (
        <details>
          <summary className="small muted">{retired.length} retired</summary>
          <div className="deck-grid" style={{ marginTop: 10 }}>
            {retired.map((d) => (
              <DeckTile key={d.deck_id} d={d} />
            ))}
          </div>
        </details>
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
