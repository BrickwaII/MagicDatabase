import Link from "next/link";
import { cardImage } from "@/lib/cardImage";
import { Pips } from "./Pips";

/** A deck's commander art (both halves for a partner pair), or its colours if not linked yet. */
export function DeckArt({ images, colors, name, size = "art_crop" }: { images: string[]; colors: string; name: string; size?: "art_crop" | "normal" }) {
  if (images.length === 0)
    return (
      <div className={`deck-art empty ${size}`}>
        <Pips colors={colors} />
      </div>
    );
  return (
    <div className={`deck-art ${size}${images.length > 1 ? " pair" : ""}`}>
      {images.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={cardImage(src, size)} alt={name} loading="lazy" />
      ))}
    </div>
  );
}

export interface DeckTileData {
  deck_id: string;
  name: string;
  colors: string;
  images: string[];
  commander: string;
  games: number;
  wins: number;
  last: string;
  /** Date and game number, for sorting games on the same day. */
  lastKey: string;
  lastAgo: string;
  /** Games and wins when the owner piloted it (games/wins include borrowers). */
  ownerGames: number;
  ownerWins: number;
  active: boolean;
  /** On a borrower's profile: whose deck it is ("Henry"). */
  ownerName?: string;
  /** Where the tile goes, if not the plain deck page. */
  href?: string;
}

/** A clickable picture tile for a deck: art, name, record. */
export function DeckTile({ d }: { d: DeckTileData }) {
  return (
    <Link href={d.href ?? `/decks/${d.deck_id}`} className="deck-tile" style={{ opacity: d.active ? 1 : 0.6 }}>
      <DeckArt images={d.images} colors={d.colors} name={d.name} />
      <div className="deck-tile-body">
        <div className="spread" style={{ gap: 6 }}>
          <strong>{d.name}</strong>
          <Pips colors={d.colors} />
        </div>
        {d.ownerName && <div className="small">{d.ownerName}&apos;s deck</div>}
        {d.commander && d.commander !== d.name && <div className="small muted">{d.commander}</div>}
        <div className="small muted">
          {d.games ? `${d.games} games · ${Math.round((d.wins / d.games) * 100)}%` : "No games yet"}
          {d.last && <> · {d.lastAgo}</>}
        </div>
      </div>
    </Link>
  );
}
