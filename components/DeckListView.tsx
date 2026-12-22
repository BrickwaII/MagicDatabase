import { isMoxfield, parseListText } from "@/lib/decklist";
import { DeckBrowser } from "./DeckBrowser";
import type { DeckList } from "@/lib/schema";

const SOURCE = { moxfield: "Moxfield", archidekt: "Archidekt", paste: "a pasted list" } as const;

/**
 * A deck's saved list: the main deck and the cards being considered, where it came from,
 * and (for the owner) the link and ways to update it.
 */
export function DeckListView({
  deckId,
  listUrl,
  list,
  canEdit,
  commanders = [],
  companion = "",
  hideLink = false,
  bare = false,
  prints,
}: {
  deckId: string;
  listUrl: string;
  list: DeckList | null;
  canEdit: boolean;
  commanders?: string[];
  companion?: string;
  /** The page shows the link elsewhere (deck page: under the commander). */
  hideLink?: boolean;
  /** Inside another section that already has the "Decklist" heading: no card or heading of its own. */
  bare?: boolean;
  /** Each card's chosen printing (art). */
  prints?: Record<string, string>;
}) {
  if (!list && !canEdit && !listUrl) return null;
  const when = list ? new Date(list.source_updated || list.fetched_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" }) : "";
  return (
    <section className={bare ? "stack" : "card stack"} id={bare ? undefined : "decklist"}>
      {!bare && (
      <div className="spread">
        <h2 style={{ margin: 0 }}>Decklist</h2>
        {listUrl && !hideLink && (
          <a className="small" href={listUrl} target="_blank" rel="noopener noreferrer">
            Open on {isMoxfield(listUrl) ? "Moxfield" : "Archidekt"} ↗
          </a>
        )}
      </div>
      )}
      {list ? (
        <>
          <div className="small muted">
            From {SOURCE[list.source]}, {list.source_updated ? "last changed" : "saved"} {when}
          </div>
          <DeckBrowser
            main={[...parseListText(list.cards)]}
            considering={list.maybe ? [...parseListText(list.maybe)] : []}
            commanders={commanders}
            companion={companion}
            prints={prints}
          />
        </>
      ) : (
        <p className="small muted">No list saved yet.</p>
      )}
      {canEdit && (
        <div className="small">
          <a href={`/decks/${deckId}/edit?back=deck#update-list`}>{list ? "Update the list or pick card art" : "Add the list"}</a>
          <span className="muted"> on the Edit page</span>
        </div>
      )}
    </section>
  );
}
