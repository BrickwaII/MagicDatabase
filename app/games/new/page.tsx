import { GameForm } from "@/components/GameForm";
import { deckImages } from "@/lib/deckView";
import { commanderNames } from "@/lib/names";
import { requirePlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listPlayers, listRules, listWinConditions } from "@/lib/data";
import { isAdmin } from "@/lib/permissions";

export default async function NewGame() {
  const me = await requirePlayer();
  const [players, decks, winConditions, rules, cmds] = await Promise.all([
    listPlayers(),
    listDecks(),
    listWinConditions(),
    listRules(),
    listDeckCommanders(),
  ]);
  return (
    <div className="stack">
      <h1>Log a game</h1>
      <GameForm
        players={players}
        decks={decks}
        commanders={commanderNames(cmds)}
          images={Object.fromEntries([...deckImages(cmds)].map(([k, v]) => [k, v[0]]))}
        winConditions={winConditions}
        rules={rules}
        meId={me.player_id}
        saveNote={isAdmin(me) ? undefined : "Games count in stats once Henry approves them."}
      />
    </div>
  );
}
