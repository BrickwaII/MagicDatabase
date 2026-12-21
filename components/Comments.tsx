import Link from "next/link";
import { addCommentAction, deleteCommentAction, editCommentAction, hideCommentAction } from "@/app/actions";
import { ConfirmButton } from "./ConfirmButton";
import { LocalTime } from "./LocalTime";
import { isAdmin } from "@/lib/permissions";
import type { Comment, CommentTarget, Player } from "@/lib/schema";

interface Ctx {
  type: CommentTarget;
  targetId: string;
  me: Player;
  players: Map<string, Player>;
  /** Can hide and unhide (a deck's owner, or an admin). */
  moderator: boolean;
  kids: Map<string, Comment[]>;
}

function Target({ ctx }: { ctx: Ctx }) {
  return (
    <>
      <input type="hidden" name="target_type" value={ctx.type} />
      <input type="hidden" name="target_id" value={ctx.targetId} />
    </>
  );
}

/** Comments on a game or deck: top-level posts, each with its replies nested under it. */
export function Comments({
  type,
  targetId,
  comments,
  me,
  players,
  moderator,
  placeholder,
  error,
}: {
  type: CommentTarget;
  targetId: string;
  comments: Comment[];
  me: Player;
  players: Map<string, Player>;
  moderator: boolean;
  placeholder: string;
  /** A failed post/edit, shown above the box. */
  error?: string;
}) {
  // Hidden comments (and their replies) only show to those who can unhide them.
  const visible = moderator ? comments : comments.filter((c) => !c.hidden_by);
  const kids = new Map<string, Comment[]>();
  for (const c of visible) kids.set(c.parent_id, [...(kids.get(c.parent_id) ?? []), c]);
  const ctx: Ctx = { type, targetId, me, players, moderator, kids };
  const top = kids.get("") ?? [];
  const count = visible.filter((c) => !c.deleted && !c.hidden_by).length;
  return (
    <section className="card stack comments" id="comments">
      <h2 style={{ margin: 0 }}>Comments{count ? ` (${count})` : ""}</h2>
      {error && <div className="error">{error}</div>}
      <form action={addCommentAction} className="stack" style={{ gap: 6 }}>
        <Target ctx={ctx} />
        <textarea name="body" rows={3} maxLength={2000} required placeholder={placeholder} />
        <div>
          <button type="submit" className="primary">
            Post
          </button>
        </div>
      </form>
      {top.length === 0 ? (
        <p className="muted small">No comments yet.</p>
      ) : (
        <ul className="thread">
          {top.map((c) => (
            <CommentItem key={c.comment_id} c={c} ctx={ctx} depth={0} />
          ))}
        </ul>
      )}
    </section>
  );
}

function CommentItem({ c, ctx, depth }: { c: Comment; ctx: Ctx; depth: number }) {
  const { me, players, moderator } = ctx;
  const mine = c.player_id === me.player_id;
  const replies = ctx.kids.get(c.comment_id) ?? [];
  const author = players.get(c.player_id)?.display_name ?? c.player_id;
  const hidden = !!c.hidden_by;
  return (
    <li className={`comment${hidden ? " hidden-comment" : ""}`} id={c.comment_id}>
      <div className="comment-head small">
        {c.deleted ? (
          <span className="muted">[deleted]</span>
        ) : (
          <Link href={`/players/${c.player_id}`}>
            <strong>{author}</strong>
          </Link>
        )}
        <span className="muted">
          <LocalTime iso={c.created_at} />
          {c.edited_at && !c.deleted && " · edited"}
        </span>
        {hidden && <span className="badge">Hidden by {players.get(c.hidden_by)?.display_name ?? c.hidden_by}</span>}
      </div>
      {!c.deleted && <div className="comment-body">{c.body}</div>}
      <div className="comment-actions small">
        {!c.deleted && !hidden && (
          <details>
            <summary>Reply</summary>
            <form action={addCommentAction} className="stack" style={{ gap: 6, marginTop: 6 }}>
              <Target ctx={ctx} />
              <input type="hidden" name="parent_id" value={c.comment_id} />
              <textarea name="body" rows={2} maxLength={2000} required placeholder={`Reply to ${author}…`} />
              <div>
                <button type="submit" className="small primary">
                  Reply
                </button>
              </div>
            </form>
          </details>
        )}
        {mine && !c.deleted && (
          <details>
            <summary>Edit</summary>
            <form action={editCommentAction} className="stack" style={{ gap: 6, marginTop: 6 }}>
              <Target ctx={ctx} />
              <input type="hidden" name="comment_id" value={c.comment_id} />
              <textarea name="body" rows={3} maxLength={2000} required defaultValue={c.body} />
              <div>
                <button type="submit" className="small primary">
                  Save
                </button>
              </div>
            </form>
          </details>
        )}
        {moderator && !c.deleted && (
          <form action={hideCommentAction}>
            <Target ctx={ctx} />
            <input type="hidden" name="comment_id" value={c.comment_id} />
            <input type="hidden" name="hide" value={hidden ? "0" : "1"} />
            <button type="submit" className="link small" title={hidden ? undefined : "Hides it (and replies to it) from everyone else; you can show it again"}>
              {hidden ? "Show again" : "Hide"}
            </button>
          </form>
        )}
        {(mine || isAdmin(me)) && !c.deleted && (
          <form action={deleteCommentAction}>
            <Target ctx={ctx} />
            <input type="hidden" name="comment_id" value={c.comment_id} />
            <ConfirmButton className="link small" message="Delete this comment? This can't be undone.">
              Delete
            </ConfirmButton>
          </form>
        )}
      </div>
      {replies.length > 0 && (
        <ul className={`thread${depth >= 4 ? " flat" : ""}`}>
          {replies.map((r) => (
            <CommentItem key={r.comment_id} c={r} ctx={ctx} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}
