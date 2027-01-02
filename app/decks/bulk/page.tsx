import Link from "next/link";
import { BulkDecks } from "@/components/BulkDecks";
import { requirePlayer } from "@/lib/auth";
import { listDeckCommanders, listDecks, listPlayers } from "@/lib/data";
import { commanderNames } from "@/lib/names";
import { canAddDeckFor } from "@/lib/permissions";

export default async function BulkDecksPage({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const me = await requirePlayer();
  const { owner } = await searchParams;
  const [players, decks, cmds] = await Promise.all([listPlayers(), listDecks({ includeInactive: true }), listDeckCommanders()]);
  const names = commanderNames(cmds);
  const owners = players.filter((p) => canAddDeckFor(me, p)).map((p) => ({ id: p.player_id, name: p.display_name }));
  return (
    <div className="stack">
      <div className="spread">
        <h1>Add several decks</h1>
        <Link href="/decks/new" className="small">
          Add just one
        </Link>
      </div>
      <BulkDecks
        owners={owners}
        defaultOwner={owners.some((o) => o.id === owner) ? owner! : me.player_id}
        existing={decks.map((d) => ({ owner: d.owner_player_id, name: d.name, colors: d.colors, commander: names[d.deck_id] ?? "" }))}
      />
    </div>
  );
}
