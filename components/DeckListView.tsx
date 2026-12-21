import { setDeckListUrlAction, syncDeckListAction } from "@/app/actions";
import { archidektId, cardTotal, isMoxfield, parseListText } from "@/lib/decklist";
import type { DeckList } from "@/lib/schema";

const SOURCE = { moxfield: "Moxfield", archidekt: "Archidekt", paste: "a pasted list" } as const;

function Cards({ text }: { text: string }) {
  const cards = [...parseListText(text)].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <ul className="card-list small">
      {cards.map(([n, q]) => (
        <li key={n}>
          <span className="muted">{q}</span> {n}
        </li>
      ))}
    </ul>
  );
}

/**
 * A deck's saved list: the main deck and the maybeboard, where it came from,
 * and (for the owner) the link and ways to update it.
 */
export function DeckListView({ deckId, listUrl, list, canEdit }: { deckId: string; listUrl: string; list: DeckList | null; canEdit: boolean }) {
  if (!list && !canEdit && !listUrl) return null;
  const main = list ? cardTotal(parseListText(list.cards)) : 0;
  const maybe = list?.maybe ? cardTotal(parseListText(list.maybe)) : 0;
  const when = list ? new Date(list.source_updated || list.fetched_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" }) : "";
  return (
    <section className="card stack" id="decklist">
      <div className="spread">
        <h2 style={{ margin: 0 }}>Decklist</h2>
        {listUrl && (
          <a className="small" href={listUrl} target="_blank" rel="noopener noreferrer">
            Open on {isMoxfield(listUrl) ? "Moxfield" : "Archidekt"} ↗
          </a>
        )}
      </div>
      {list ? (
        <>
          <div className="small muted">
            {main} cards{maybe ? ` · ${maybe} in the maybeboard` : ""} · from {SOURCE[list.source]}, {list.source_updated ? "last changed" : "saved"} {when}
          </div>
          <details>
            <summary>Show the list</summary>
            <Cards text={list.cards} />
          </details>
          {maybe > 0 && (
            <details>
              <summary>Maybeboard ({maybe})</summary>
              <Cards text={list.maybe} />
            </details>
          )}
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
                  <>One card per line, like “1 Sol Ring”. Moxfield and Archidekt exports both work, maybeboard included.</>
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
