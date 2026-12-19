import Link from "next/link";
import { DeckArt } from "@/components/DeckArt";
import { requirePlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listGames, listPlayers } from "@/lib/data";
import { deckImages, deckRecords } from "@/lib/deckView";

export default async function Players() {
  await requirePlayer();
  const [players, decks, cmds, games] = await Promise.all([listPlayers(), listDecks(), listDeckCommanders(), listGames({ status: "approved" })]);
  const records = deckRecords(games);
  const images = deckImages(cmds);
  const rows = players.map((p) => {
    const theirs = decks.filter((d) => d.owner_player_id === p.player_id);
    const top = [...theirs].sort((a, b) => (records.get(b.deck_id)?.games ?? 0) - (records.get(a.deck_id)?.games ?? 0))[0];
    const played = games.filter((g) => g.seats.some((s) => s.player_id === p.player_id)).length;
    return { p, decks: theirs.length, top, played };
  });
  rows.sort((a, b) => b.played - a.played);
  return (
    <div className="stack">
      <h1>Players</h1>
      <div className="player-grid">
        {rows.map(({ p, decks: n, top, played }) => (
          <Link key={p.player_id} href={`/players/${p.player_id}`} className="card player-card">
            <DeckArt images={p.avatar ? [p.avatar] : top ? (images.get(top.deck_id) ?? []).slice(0, 1) : []} colors={top?.colors ?? ""} name={p.display_name} />
            <div>
              <strong>{p.display_name}</strong>
              <div className="small muted">
                {played} games · {n} decks
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
