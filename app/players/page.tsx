import Link from "next/link";
import { Avatar } from "@/components/Avatar";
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
    // Fallback picture: their most-played deck that has a linked commander.
    const top = [...theirs]
      .filter((d) => images.get(d.deck_id)?.length)
      .sort((a, b) => (records.get(b.deck_id)?.games ?? 0) - (records.get(a.deck_id)?.games ?? 0))[0];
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
            <Avatar src={p.avatar || (top ? (images.get(top.deck_id)?.[0] ?? "") : "")} crop={p.avatar ? p.avatar_crop : ""} size={64} />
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
