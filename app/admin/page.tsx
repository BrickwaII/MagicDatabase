import Link from "next/link";
import { headers } from "next/headers";
import { cancelInviteAction, createInviteAction, saveLookupAction, savePlayerAction, viewAsPlayerAction } from "@/app/actions";
import { CopyLink } from "@/components/CopyLink";
import { requireAdmin } from "@/lib/auth";
import { listPlayers, listRules, listWinConditions, openInvites } from "@/lib/data";
import type { Invite, Lookup, Player } from "@/lib/schema";

function InviteLine({ p, invite, base, fresh }: { p: Player; invite?: Invite; base: string; fresh: boolean }) {
  if (!p.active) return null;
  const until = invite && new Date(invite.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <div className="invite-line small">
      {invite ? (
        <div className="stack" style={{ gap: 4 }}>
          {fresh && <div className="notice">Send this link to {p.display_name}. It works once, until {until}.</div>}
          <CopyLink url={`${base}/invite/${invite.token}`} name={p.display_name} />
          <div className="row muted" style={{ gap: 8 }}>
            <span>Invite link for {p.display_name}, open until {until}.</span>
            <form action={cancelInviteAction}>
              <input type="hidden" name="player_id" value={p.player_id} />
              <button type="submit" className="link small">
                Cancel link
              </button>
            </form>
          </div>
        </div>
      ) : (
        <form action={createInviteAction} className="row" style={{ gap: 8 }}>
          <input type="hidden" name="player_id" value={p.player_id} />
          <button type="submit" className={p.email ? "link small" : "small"}>
            {p.email ? "New invite link (to use a different Google account)" : `✉ Invite link for ${p.display_name}`}
          </button>
          {!p.email && <span className="muted">Can&apos;t sign in yet</span>}
        </form>
      )}
    </div>
  );
}

function PlayerRow({ p }: { p?: Player }) {
  return (
    <form action={savePlayerAction} className="row" style={{ padding: "8px 0 4px" }}>
      {p && <input type="hidden" name="player_id" value={p.player_id} />}
      <input name="display_name" defaultValue={p?.display_name} placeholder="Name" required style={{ width: 140 }} />
      <input name="email" type="email" defaultValue={p?.email} placeholder="Google email" style={{ flex: 1, minWidth: 180 }} />
      <select name="role" defaultValue={p?.role ?? "player"}>
        <option value="player">Player</option>
        <option value="admin">Admin</option>
      </select>
      <label className="row small">
        <input type="checkbox" name="active" defaultChecked={p ? p.active : true} /> Active
      </label>
      <button type="submit" className={p ? "" : "primary"}>
        {p ? "Save" : "Add player"}
      </button>
    </form>
  );
}

function LookupList({ tab, title, items }: { tab: "WinConditions" | "Rules"; title: string; items: Lookup[] }) {
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      {items.map((l) => (
        <form key={l.id} action={saveLookupAction} className="row" style={{ marginBottom: 6 }}>
          <input type="hidden" name="tab" value={tab} />
          <input type="hidden" name="id" value={l.id} />
          <input name="name" defaultValue={l.name} required style={{ flex: 1 }} />
          <button type="submit">Rename</button>
        </form>
      ))}
      <form action={saveLookupAction} className="row" style={{ marginTop: 10 }}>
        <input type="hidden" name="tab" value={tab} />
        <input name="name" placeholder="New…" required style={{ flex: 1 }} />
        <button type="submit" className="primary">
          Add
        </button>
      </form>
    </div>
  );
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ error?: string; invited?: string }> }) {
  await requireAdmin();
  const { error, invited } = await searchParams;
  const [players, wcs, rules, invites] = await Promise.all([
    listPlayers({ includeInactive: true }),
    listWinConditions(),
    listRules(),
    openInvites(),
  ]);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const base = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;
  return (
    <div className="stack">
      <div className="spread">
        <h1>Admin</h1>
        <div className="row">
          <form action={viewAsPlayerAction}>
            <button type="submit">👁 View as a regular player</button>
          </form>
          <Link href="/borrowed">Borrowed decks →</Link>
          <Link href="/admin/audit">Audit log →</Link>
        </div>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Players and invite list</h3>
        <p className="small muted">
          To invite someone, make their invite link and send it to them (text, chat, anything). When they open it and sign in with
          Google, that Google account becomes theirs: no need to know their email. You can still type an email in instead. Admins
          skip the approval queue and can approve others&apos; games.
        </p>
        {players.map((p) => (
          <div key={p.player_id} id={`p-${p.player_id}`} className="player-admin">
            <PlayerRow p={p} />
            <InviteLine p={p} invite={invites.find((i) => i.player_id === p.player_id)} base={base} fresh={invited === p.player_id} />
          </div>
        ))}
        <div className="player-admin">
          <PlayerRow />
          <div className="small muted invite-line">New player? Add them here, then make their invite link.</div>
        </div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        <LookupList tab="WinConditions" title="Win conditions" items={wcs} />
        <LookupList tab="Rules" title="Additional rules" items={rules} />
      </div>
    </div>
  );
}
