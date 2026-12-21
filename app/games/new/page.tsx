import { GameForm } from "@/components/GameForm";
import { deckImages } from "@/lib/deckView";
import { commanderNames } from "@/lib/names";
import { requirePlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listGames, listPlayers, listRules, listWinConditions } from "@/lib/data";
import { isAdmin } from "@/lib/permissions";

export default async function NewGame() {
  const me = await requirePlayer();
  const [players, decks, winConditions, rules, cmds, games] = await Promise.all([
    listPlayers(),
    listDecks(),
    listWinConditions(),
    listRules(),
    listDeckCommanders(),
    listGames({ status: ["approved", "pending"] }),
  ]);
  // Newest first: the last table you sat at (or logged), each player's latest deck, and who's played lately.
  const recent = [...games].sort((a, b) => b.date.localeCompare(a.date) || b.day_game_no - a.day_game_no);
  // Your own table first: with two pods going, a game you only logged for the other pod isn't yours to copy.
  const last =
    recent.find((g) => g.seats.some((s) => s.player_id === me.player_id)) ?? recent.find((g) => g.submitted_by === me.player_id);
  const lastDeck: Record<string, string> = {};
  for (const g of recent) for (const s of g.seats) if (s.deck_id && !(s.player_id in lastDeck)) lastDeck[s.player_id] = s.deck_id;
  // "Lately": whoever played on the last two game nights.
  const nights = [...new Set(recent.map((g) => g.date))].slice(0, 2);
  const since = nights.at(-1) ?? "";
  const recentPlayers = [...new Set(recent.filter((g) => g.date >= since).flatMap((g) => g.seats.map((s) => s.player_id)))];
  return (
    <div className="stack">
      <h1 style={{ marginBottom: 0 }}>Log a game</h1>
      <GameForm
        players={players}
        decks={decks}
        commanders={commanderNames(cmds)}
          images={Object.fromEntries([...deckImages(cmds)].map(([k, v]) => [k, v[0]]))}
        winConditions={winConditions}
        rules={rules}
        meId={me.player_id}
        lastTable={
          last
            ? {
                date: last.date,
                game: last.day_game_no,
                seats: last.seats.map((s) => ({ player_id: s.player_id, deck_id: s.deck_id, guest_deck: s.guest_deck ?? "" })),
              }
            : undefined
        }
        lastDeck={lastDeck}
        recentPlayers={recentPlayers}
      />
    </div>
  );
}
