import { setDeckListUrlAction, syncDeckListAction } from "@/app/actions";
import { archidektId, isMoxfield, parseListText } from "@/lib/decklist";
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
          />
        </>
      ) : (
        <p className="small muted">No list saved yet.</p>
      )}
      {canEdit && (
        <div className="history-tools">
          {archidektId(listUrl) && (
            <form action={syncDeckListAction}>
              <input type="hidden" name="deck_id" value={deckId} />
              <button>Update from Archidekt</button>
            </form>
          )}
          <details>
            <summary className="small">{list ? "Paste the current list to update it" : "Paste the list"}</summary>
            <form action={syncDeckListAction} className="stack" style={{ marginTop: 8 }}>
              <input type="hidden" name="deck_id" value={deckId} />
              <p className="small muted" style={{ margin: 0 }}>
                {isMoxfield(listUrl) ? (
                  <>
                    On Moxfield open the deck, then <strong>More → Export → Copy plain text</strong> and paste it here.
                  </>
                ) : (
                  <>One card per line, like “1 Sol Ring”. Moxfield and Archidekt exports both work; their maybeboard comes in as Considering.</>
                )}{" "}
                Changes since the last saved list go in the history below.
              </p>
              <textarea name="list" rows={8} placeholder={"1 Sol Ring\n1 Command Tower\n…"} required />
              <div>
                <button className="primary">Compare and save</button>
              </div>
            </form>
          </details>
          <details>
            <summary className="small">{listUrl ? "Change the deck link" : "Add a Moxfield or Archidekt link"}</summary>
            <form action={setDeckListUrlAction} className="row" style={{ marginTop: 8 }}>
              <input type="hidden" name="deck_id" value={deckId} />
              <input name="url" type="url" defaultValue={listUrl} placeholder="https://moxfield.com/decks/…" style={{ flex: 1, minWidth: 240 }} />
              <button className="primary">Save</button>
            </form>
          </details>
        </div>
      )}
    </section>
  );
}
