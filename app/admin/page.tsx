import Link from "next/link";
import { headers } from "next/headers";
import {
  cancelGroupInviteAction,
  cancelInviteAction,
  createGroupInviteAction,
  createInviteAction,
  decideJoinAction,
  saveLookupAction,
  savePlayerAction,
  viewAsPlayerAction,
} from "@/app/actions";
import { CopyLink } from "@/components/CopyLink";
import { requireAdmin } from "@/lib/auth";
import { GROUP_INVITE, listJoinRequests, listPlayers, listRules, listWinConditions, openInvites } from "@/lib/data";
import type { Invite, JoinRequest, Lookup, Player } from "@/lib/schema";

function InviteLine({ p, invite, base, fresh }: { p: Player; invite?: Invite; base: string; fresh: boolean }) {
  if (!p.active) return null;
  const until = invite && new Date(invite.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return invite ? (
    <div className={`row small invite-line${fresh ? " fresh" : ""}`} style={{ gap: 6 }}>
      <CopyLink url={`${base}/invite/${invite.token}`} name={p.display_name} compact />
      <span className="muted" title="The link works once">until {until}</span>
      <form action={cancelInviteAction}>
        <input type="hidden" name="player_id" value={p.player_id} />
        <button type="submit" className="link small">
          Cancel
        </button>
      </form>
    </div>
  ) : (
    <form action={createInviteAction} className="row small invite-line" style={{ gap: 6 }}>
      <input type="hidden" name="player_id" value={p.player_id} />
      <button type="submit" className={p.email ? "link small" : "small"} title={p.email ? "Make a link to switch them to a different Google account" : undefined}>
        {p.email ? "New link" : "✉ Invite link"}
      </button>
      {!p.email && <span className="muted">not signed in yet</span>}
    </form>
  );
}

function PlayerRow({ p }: { p?: Player }) {
  return (
    <form action={savePlayerAction} className="row" style={{ gap: 6 }}>
      {p && <input type="hidden" name="player_id" value={p.player_id} />}
      <input name="display_name" defaultValue={p?.display_name} placeholder="Name" required style={{ width: 110 }} />
      <input name="email" type="email" defaultValue={p?.email} placeholder="Google email" style={{ width: 170 }} />
      <select name="role" defaultValue={p?.role ?? "player"}>
        <option value="player">Player</option>
        <option value="admin">Admin</option>
      </select>
      <label className="row small" style={{ gap: 3 }}>
        <input type="checkbox" name="active" defaultChecked={p ? p.active : true} /> Active
      </label>
      <button type="submit" className={p ? "small" : "small primary"}>
        {p ? "Save" : "Add player"}
      </button>
    </form>
  );
}

function GroupInvite({ invite, base, fresh }: { invite?: Invite; base: string; fresh: boolean }) {
  const until = invite && new Date(invite.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <div className="card stack" id="group-invite">
      <h3 style={{ margin: 0 }}>Invite link for everyone</h3>
      <p className="small muted" style={{ margin: 0 }}>
        One link for the group chat. Whoever opens it picks their name (or types a new one) and signs in with Google; they get in
        once you OK them below.
      </p>
      {invite ? (
        <div className={`row small${fresh ? " fresh" : ""}`} style={{ gap: 6 }}>
          <CopyLink url={`${base}/join/${invite.token}`} name="" />
          <span className="muted">works for anyone until {until}</span>
          <form action={createGroupInviteAction}>
            <button type="submit" className="link small" title="The old link stops working">
              New link
            </button>
          </form>
          <form action={cancelGroupInviteAction}>
            <button type="submit" className="link small">
              Turn off
            </button>
          </form>
        </div>
      ) : (
        <form action={createGroupInviteAction}>
          <button type="submit">Make a link for everyone</button>
        </form>
      )}
    </div>
  );
}

function JoinRequests({ requests, players }: { requests: JoinRequest[]; players: Player[] }) {
  if (requests.length === 0) return null;
  const open = players.filter((p) => p.active && !p.email);
  return (
    <div className="card stack" id="join-requests" style={{ borderColor: "var(--accent)" }}>
      <h3 style={{ margin: 0 }}>Waiting for your OK ({requests.length})</h3>
      {requests.map((r) => (
        <form key={r.request_id} action={decideJoinAction} className="row small" style={{ gap: 8 }}>
          <input type="hidden" name="request_id" value={r.request_id} />
          <span>
            <strong>{r.google_name || r.email}</strong> <span className="muted">({r.email})</span> says they&apos;re
          </span>
          <select name="player_id" defaultValue={r.player_id}>
            <option value="">{r.new_name ? `new player “${r.new_name}”` : "new player"}</option>
            {open.map((p) => (
              <option key={p.player_id} value={p.player_id}>
                {p.display_name}
              </option>
            ))}
          </select>
          <button type="submit" name="decision" value="approve" className="small primary">
            Approve
          </button>
          <button type="submit" name="decision" value="deny" className="link small">
            Turn down
          </button>
        </form>
      ))}
    </div>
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
  const [players, wcs, rules, invites, requests] = await Promise.all([
    listPlayers({ includeInactive: true }),
    listWinConditions(),
    listRules(),
    openInvites(),
    listJoinRequests(),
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
      <JoinRequests requests={requests} players={players} />
      <GroupInvite invite={invites.find((i) => i.player_id === GROUP_INVITE)} base={base} fresh={invited === GROUP_INVITE} />
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Players and invite list</h3>
        <p className="small muted">
          A player&apos;s own invite link skips the OK step: whoever opens it and signs in with Google becomes that player. You can
          also type their Google email in. Admins skip the approval queue and can approve others&apos; games.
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
