import { ArtPosition } from "@/components/ArtPosition";
import { deckImages } from "@/lib/deckView";
import { idStripe } from "@/lib/idStripe";
import { notFound, redirect } from "next/navigation";
import { DeckForm } from "@/components/DeckForm";
import { requirePlayer } from "@/lib/auth";
import { getDeck, listDeckCommanders, listPlayers } from "@/lib/data";
import { canEditDeck, isAdmin } from "@/lib/permissions";

export default async function EditDeck({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const me = await requirePlayer();
  const { id } = await params;
  const { back } = await searchParams;
  const deck = await getDeck(id);
  if (!deck) notFound();
  if (!canEditDeck(me, deck)) redirect("/decks");
  const [players, commanders] = await Promise.all([listPlayers(), listDeckCommanders(id)]);
  const art = deckImages(commanders).get(id) ?? [];
  return (
    <div className="stack">
      <h1>Edit {deck.name}</h1>
      <DeckForm players={players} meId={me.player_id} admin={isAdmin(me)} deckId={id} backTo={back === "queue" ? "/queue" : back === "deck" ? `/decks/${id}` : "/decks"} initial={{ ...deck, commanders }} />
      {art.length > 0 && <ArtPosition deckId={id} value={deck.art_y ?? 30} images={art} name={deck.name} stripe={idStripe(deck.colors)} />}
    </div>
  );
}
