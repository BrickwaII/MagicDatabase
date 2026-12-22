import { syncDeckListAction } from "@/app/actions";
import { archidektId, isMoxfield } from "@/lib/decklist";
import type { DeckList } from "@/lib/schema";

const SOURCE = { moxfield: "Moxfield", archidekt: "Archidekt", paste: "a pasted list" } as const;

/** Edit deck: bring the saved list up to date (from Archidekt, or a pasted export). Changes go in the deck's history. */
export function DeckListUpdate({ deckId, listUrl, list }: { deckId: string; listUrl: string; list: DeckList | null }) {
  const when = list ? new Date(list.source_updated || list.fetched_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" }) : "";
  return (
    <section className="card stack" id="update-list">
      <div>
        <h2 style={{ margin: 0 }}>Decklist</h2>
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          {list ? `Saved from ${SOURCE[list.source]}, ${list.source_updated ? "last changed" : "saved"} ${when}.` : "No list saved yet."} Changes since the last saved list go in the deck&apos;s history.
        </p>
      </div>
      {archidektId(listUrl) && (
        <form action={syncDeckListAction}>
          <input type="hidden" name="deck_id" value={deckId} />
          <button className="primary">Update from Archidekt</button>
        </form>
      )}
      <details open={!archidektId(listUrl) && !list}>
        <summary>{list ? "Paste the current list to update it" : "Paste the list"}</summary>
        <form action={syncDeckListAction} className="stack" style={{ marginTop: 8 }}>
          <input type="hidden" name="deck_id" value={deckId} />
          <p className="small muted" style={{ margin: 0 }}>
            {isMoxfield(listUrl) ? (
              <>
                On Moxfield open the deck, then <strong>More → Export → Copy for Moxfield</strong> and paste it here. That copy includes each card&apos;s set, so
                the decklist shows the same art.
              </>
            ) : (
              <>
                One card per line, like “1 Sol Ring”. Moxfield and Archidekt exports both work; their maybeboard comes in as Considering, and set codes like
                “(CMM) 400” keep each card&apos;s art.
              </>
            )}
          </p>
          <textarea name="list" rows={8} placeholder={"1 Sol Ring (CMM) 400\n1 Command Tower\n…"} required />
          <div>
            <button className="primary">Compare and save</button>
          </div>
        </form>
      </details>
    </section>
  );
}
