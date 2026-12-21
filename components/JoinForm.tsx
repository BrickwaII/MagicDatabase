"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";

/** Shared invite: pick your name (or type it), then sign in with Google. */
export function JoinForm({
  players,
  joined = [],
  remember,
  google,
  dev,
}: {
  players: { player_id: string; display_name: string }[];
  /** Already joined: picking one of these signs in, with no request to approve. */
  joined?: { player_id: string; display_name: string }[];
  remember: (choice: { player_id?: string; new_name?: string }) => Promise<void>;
  google: boolean;
  dev: boolean;
}) {
  const [pick, setPick] = useState("");
  const [newName, setNewName] = useState("");
  const [devEmail, setDevEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = pick === "__new";
  const back = joined.find((p) => `joined:${p.player_id}` === pick);
  const ready = isNew ? newName.trim().length > 0 : !!pick;
  const who = isNew ? newName.trim() : (back?.display_name ?? players.find((p) => p.player_id === pick)?.display_name);
  const go = async (provider: "google" | "dev") => {
    setBusy(true);
    if (!back) await remember(isNew ? { new_name: newName } : { player_id: pick });
    signIn(provider, provider === "dev" ? { email: devEmail, callbackUrl: "/" } : { callbackUrl: "/" });
  };
  return (
    <div className="stack">
      <label className="stack" style={{ gap: 4 }}>
        <span>Who are you?</span>
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Pick your name…</option>
          {players.map((p) => (
            <option key={p.player_id} value={p.player_id}>
              {p.display_name}
            </option>
          ))}
          <option value="__new">I&apos;m not on the list</option>
          {joined.length > 0 && (
            <optgroup label="Already joined">
              {joined.map((p) => (
                <option key={p.player_id} value={`joined:${p.player_id}`}>
                  {p.display_name} (joined)
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {back && (
        <p className="notice small" style={{ margin: 0 }}>
          You&apos;ve joined already, so there&apos;s nothing to approve. Sign in with the same Google account as before and you&apos;re in.
        </p>
      )}
      {isNew && <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Your name" maxLength={40} autoFocus />}
      {google ? (
        <button className="primary" disabled={!ready || busy} onClick={() => go("google")}>
          {busy ? "Opening Google…" : who ? `Sign in with Google as ${who}` : "Sign in with Google"}
        </button>
      ) : (
        <p className="notice small">Google sign-in isn&apos;t configured yet.</p>
      )}
      {dev && (
        <div className="row small">
          <input type="email" placeholder="dev email" value={devEmail} onChange={(e) => setDevEmail(e.target.value)} />
          <button disabled={!ready || !devEmail || busy} onClick={() => go("dev")}>
            Dev sign in
          </button>
        </div>
      )}
    </div>
  );
}
