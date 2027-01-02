import { deckSymbol } from "@/lib/symbols";
import { getYear, inYear } from "@/lib/year";
import Link from "next/link";
import { DeckFilters, DecksTable, type DeckRow } from "@/components/DecksTable";
import { DeckGrid } from "@/components/DeckGrid";
import type { DeckTileData } from "@/components/DeckArt";
import { deckImages } from "@/lib/deckView";
import { requirePlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listGames, listPlayers } from "@/lib/data";
import { canEditDeck } from "@/lib/permissions";
import { ago, deckRecords, defaultMinGames } from "@/lib/deckView";
import { deckStats } from "@/lib/stats";

export default async function Decks({ searchParams }: { searchParams: Promise<{ owner?: string; view?: string }> }) {
  const me = await requirePlayer();
  const sp = await searchParams;
  const owner = sp.owner ?? me.player_id;
  const view = sp.view === "table" ? "table" : "grid";
  const year = await getYear();
  const [players, decks, cmds, allGames] = await Promise.all([
    listPlayers(),
    listDecks({ owner: owner === "all" ? undefined : owner, includeInactive: true }),
    listDeckCommanders(),
    listGames({ status: "approved" }),
  ]);
  const games = inYear(allGames, year);
  const cmdsByDeck = new Map<string, string[]>();
  for (const c of cmds) {
    if (c.role === "companion") continue;
    cmdsByDeck.set(c.deck_id, [...(cmdsByDeck.get(c.deck_id) ?? []), c.card_name || c.typed_name]);
  }
  // Deck record across all pilots.
  const totals = new Map<string, { games: number; wins: number }>();
  for (const s of deckStats(games, { ignoredPlayers: [] })) {
    const t = totals.get(s.deck_id) ?? { games: 0, wins: 0 };
    totals.set(s.deck_id, { games: t.games + s.games, wins: t.wins + s.wins });
  }
  const records = deckRecords(games, new Map(decks.map((d) => [d.deck_id, d.owner_player_id])));
  const name = (id: string) => players.find((p) => p.player_id === id)?.display_name ?? id;
  const rows: DeckRow[] = decks.map((d) => ({
    deck_id: d.deck_id,
    name: d.name,
    colors: d.colors,
    symbol: deckSymbol(d),
    owner: name(d.owner_player_id),
    commander: (cmdsByDeck.get(d.deck_id) ?? []).join(" + "),
    unresolved: d.commander_status === "unresolved",
    bracket: d.bracket,
    games: totals.get(d.deck_id)?.games ?? 0,
    wins: totals.get(d.deck_id)?.wins ?? 0,
    ownerGames: records.get(d.deck_id)?.ownerGames ?? 0,
    ownerWins: records.get(d.deck_id)?.ownerWins ?? 0,
    last: records.get(d.deck_id)?.last ?? "",
    lastAgo: ago(records.get(d.deck_id)?.last ?? ""),
    lastKey: records.get(d.deck_id)?.lastKey ?? "",
    active: d.active,
    canEdit: canEditDeck(me, d),
  }));

  const defaultMin = owner === "all" ? 5 : defaultMinGames(games.filter((g) => g.seats.some((s) => s.player_id === owner)).length);
  const images = deckImages(cmds);
  const tiles: DeckTileData[] = rows.map((r) => ({
    deck_id: r.deck_id,
    name: r.name,
    colors: r.colors,
    symbol: r.symbol,
    images: images.get(r.deck_id) ?? [],
    commander: r.commander,
    games: r.games,
    wins: r.wins,
    last: r.last,
    lastKey: r.lastKey,
    lastAgo: r.lastAgo,
    ownerGames: r.ownerGames,
    ownerWins: r.ownerWins,
    active: r.active,
    ownerName: owner === "all" ? r.owner : undefined,
  }));

  return (
    <div className="stack">
      <div className="spread">
        <h1>Decks</h1>
        <div className="row">
          <Link className="btn" href={owner !== "all" && owner !== me.player_id ? `/decks/bulk?owner=${encodeURIComponent(owner)}` : "/decks/bulk"}>
            + Several
          </Link>
          <Link className="btn primary" href="/decks/new">
            + Add deck
          </Link>
        </div>
      </div>
      <DeckFilters
        owner={owner}
        view={view}
        players={players.map((p) => ({ id: p.player_id, name: p.display_name }))}
      />
      {view === "table" ? (
        <DecksTable key={owner} rows={rows} showOwner={owner === "all"} defaultMin={defaultMin} />
      ) : (
        <DeckGrid key={owner} decks={tiles} defaultMin={defaultMin} />
      )}
    </div>
  );
}
