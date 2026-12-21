import { addFeedbackAction, deleteFeedbackAction, updateFeedbackAction } from "@/app/actions";
import { requirePlayer } from "@/lib/auth";
import { listFeedback, listPlayers } from "@/lib/data";
import { isAdmin } from "@/lib/permissions";
import { FEEDBACK_STATUSES, type Feedback, type FeedbackStatus } from "@/lib/schema";

export const metadata = { title: "Feedback · Commander Tracker" };

const STATUS_LABEL: Record<FeedbackStatus, string> = { new: "New", planned: "Planned", done: "Done", wont: "Won't do" };
const OPEN: FeedbackStatus[] = ["new", "planned"];

export default async function FeedbackPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string; show?: string; kind?: string }>;
}) {
  const me = await requirePlayer();
  const admin = isAdmin(me);
  const sp = await searchParams;
  const [all, players] = await Promise.all([listFeedback(), listPlayers()]);
  const name = (id: string) => players.find((p) => p.player_id === id)?.display_name ?? id;
  const showClosed = sp.show === "all";
  const kind = sp.kind === "bug" || sp.kind === "feature" ? sp.kind : "";
  const items = all.filter((f) => (showClosed || OPEN.includes(f.status)) && (!kind || f.kind === kind));
  const closed = all.filter((f) => !OPEN.includes(f.status)).length;
  const link = (o: { show?: string; kind?: string }) => {
    const q = new URLSearchParams();
    const show = o.show ?? (showClosed ? "all" : "");
    const k = o.kind ?? kind;
    if (show) q.set("show", show);
    if (k) q.set("kind", k);
    return `/feedback${q.size ? `?${q}` : ""}`;
  };

  return (
    <div className="stack">
      <h1>Feedback</h1>
      <p className="muted">
        Found something broken, or have an idea for the site? Send it here. Everyone can see the list, so check whether it&apos;s
        already on it.
      </p>
      {sp.done && <div className="notice">{sp.done}</div>}
      {sp.error && <div className="error">{sp.error}</div>}

      <form action={addFeedbackAction} className="card stack">
        <div className="row">
          <label className="choice">
            <input type="radio" name="kind" value="bug" defaultChecked /> 🐞 Bug: something&apos;s wrong
          </label>
          <label className="choice">
            <input type="radio" name="kind" value="feature" /> 💡 Idea: something new
          </label>
        </div>
        <label>
          <span className="lbl">Short title</span>
          <input name="title" style={{ width: "100%" }} required maxLength={120} placeholder="e.g. Win % is wrong on the Stats page" />
        </label>
        <label>
          <span className="lbl">Details (optional)</span>
          <textarea name="details" rows={4} maxLength={4000} placeholder="What happened, or what you'd like. For a bug: what you clicked and what you expected." />
        </label>
        <label>
          <span className="lbl">Which page? (optional)</span>
          <input name="page" style={{ width: "100%" }} maxLength={300} placeholder="e.g. Stats, or paste the page's address" />
        </label>
        <div>
          <button className="primary" type="submit">
            Send
          </button>
        </div>
      </form>

      <div className="spread">
        <h2 style={{ margin: 0 }}>{showClosed ? "Everything" : "Open"}</h2>
        <div className="row small">
          <a href={link({ kind: "" })} className={kind === "" ? "chip on" : "chip"}>
            All
          </a>
          <a href={link({ kind: "bug" })} className={kind === "bug" ? "chip on" : "chip"}>
            🐞 Bugs
          </a>
          <a href={link({ kind: "feature" })} className={kind === "feature" ? "chip on" : "chip"}>
            💡 Ideas
          </a>
          <a href={link({ show: showClosed ? "" : "all" })}>{showClosed ? "Hide done" : `Show done and won't do (${closed})`}</a>
        </div>
      </div>
      {items.length === 0 && <p className="muted">Nothing here yet.</p>}
      <div className="stack">
        {items.map((f) => (
          <Item key={f.feedback_id} f={f} who={name(f.submitted_by)} admin={admin} mine={f.submitted_by === me.player_id} />
        ))}
      </div>
    </div>
  );
}

function Item({ f, who, admin, mine }: { f: Feedback; who: string; admin: boolean; mine: boolean }) {
  const when = new Date(f.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const canDelete = admin || (mine && f.status === "new");
  return (
    <div className="card stack feedback" id={f.feedback_id}>
      <div className="spread">
        <strong>
          {f.kind === "bug" ? "🐞" : "💡"} {f.title}
        </strong>
        <span className={`badge fb-${f.status}`}>{STATUS_LABEL[f.status]}</span>
      </div>
      <div className="small muted">
        {who} · {when}
        {f.page && <> · on {f.page}</>}
      </div>
      {f.details && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{f.details}</p>}
      {f.reply && !admin && (
        <div className="notice small">
          <strong>Reply:</strong> <span style={{ whiteSpace: "pre-wrap" }}>{f.reply}</span>
        </div>
      )}
      {admin && (
        <form action={updateFeedbackAction} className="row">
          <input type="hidden" name="id" value={f.feedback_id} />
          <label>
            <span className="lbl">Status</span>
            <select name="status" defaultValue={f.status}>
              {FEEDBACK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label style={{ flex: 1, minWidth: 220 }}>
            <span className="lbl">Reply (everyone sees it)</span>
            <input name="reply" defaultValue={f.reply} maxLength={2000} placeholder="Optional" />
          </label>
          <button type="submit" style={{ alignSelf: "flex-end" }}>
            Save
          </button>
        </form>
      )}
      {canDelete && (
        <form action={deleteFeedbackAction}>
          <input type="hidden" name="id" value={f.feedback_id} />
          <button type="submit" className="link small">
            Delete
          </button>
        </form>
      )}
    </div>
  );
}
