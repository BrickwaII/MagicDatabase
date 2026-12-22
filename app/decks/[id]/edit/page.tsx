import { ArtPosition } from "@/components/ArtPosition";
import { CardArtEditor } from "@/components/CardArtEditor";
import { DeckListUpdate } from "@/components/DeckListUpdate";
import { parseListText } from "@/lib/decklist";
import { deckImages } from "@/lib/deckView";
import { idStripe } from "@/lib/idStripe";
import { notFound, redirect } from "next/navigation";
import { DeckForm } from "@/components/DeckForm";
import { requirePlayer } from "@/lib/auth";
import { getDeck, latestDeckList, listDeckCommanders, listPlayers } from "@/lib/data";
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
  const [players, commanders, list] = await Promise.all([listPlayers(), listDeckCommanders(id), latestDeckList(id)]);
  const art = deckImages(commanders).get(id) ?? [];
  // The cards whose art can be picked: the deck, then the ones being considered (commanders are picked above).
  const cmdNames = new Set(commanders.map((c) => c.card_name.split(" // ")[0].toLowerCase()));
  const cardNames = list
    ? [...new Set([...parseListText(list.cards).keys(), ...parseListText(list.maybe).keys()])].filter((n) => !cmdNames.has(n.split(" // ")[0].toLowerCase())).sort()
    : [];
  return (
    <div className="stack">
      <h1>Edit or update {deck.name}</h1>
      <DeckForm players={players} meId={me.player_id} admin={isAdmin(me)} deckId={id} backTo={back === "queue" ? "/queue" : back === "deck" ? `/decks/${id}` : "/decks"} initial={{ ...deck, commanders }} />
      <DeckListUpdate deckId={id} listUrl={deck.list_url} list={list} />
      <CardArtEditor deckId={id} names={cardNames} prints={deck.card_art ?? {}} />
      {art.length > 0 && <ArtPosition deckId={id} value={deck.art_y ?? 30} images={art} name={deck.name} stripe={idStripe(deck.colors)} />}
    </div>
  );
}
