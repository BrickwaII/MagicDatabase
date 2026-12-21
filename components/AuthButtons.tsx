"use client";

import { signIn, signOut } from "next-auth/react";
import { useState } from "react";

export function SignOutButton() {
  return (
    <button className="link small" onClick={() => signOut({ callbackUrl: "/login" })}>
      Sign out
    </button>
  );
}

/** `before` runs first (the invite page uses it to remember the invite link). */
export function GoogleSignIn({ before, label = "Sign in with Google" }: { before?: () => Promise<void>; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="primary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        if (before) await before();
        signIn("google", { callbackUrl: "/" });
      }}
    >
      {busy ? "Opening Google…" : label}
    </button>
  );
}

export function DevSignIn({ before }: { before?: () => Promise<void> } = {}) {
  const [email, setEmail] = useState("");
  return (
    <form
      className="row"
      onSubmit={async (e) => {
        e.preventDefault();
        if (before) await before();
        signIn("dev", { email, callbackUrl: "/" });
      }}
    >
      <input type="email" placeholder="player@email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <button type="submit">Dev sign in</button>
    </form>
  );
}
