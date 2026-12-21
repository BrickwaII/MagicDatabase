export const metadata = { title: "Privacy · Commander Tracker" };

/** Public (no sign-in): Google asks for a privacy policy link before the sign-in app is published. */
export default function Privacy() {
  return (
    <div className="stack" style={{ maxWidth: 680 }}>
      <h1>Privacy</h1>
      <p>
        Commander Tracker is a private site for one Magic: The Gathering playgroup to record its Commander games. It is run by the
        group&apos;s organiser, not a company, and nothing on it is sold or used for advertising.
      </p>
      <h2>What it stores</h2>
      <ul>
        <li>Your name as the group knows you, and the Google email address you sign in with.</li>
        <li>The games you played: dates, seats, decks, winners and notes, plus the decks you add.</li>
        <li>A log of changes (who added or edited what, and when), so mistakes can be fixed.</li>
      </ul>
      <h2>Google sign-in</h2>
      <p>
        Signing in with Google gives the site only your name, email address and profile basics. It can&apos;t see your Gmail, Drive,
        contacts or anything else in your Google account. Only emails the organiser has added can sign in.
      </p>
      <h2>Where it&apos;s kept and who sees it</h2>
      <p>
        The data is kept in a Google Sheet owned by the organiser. Signed-in members of the group can see the games and stats. It is
        not shared with anyone else. Card pictures come from Scryfall; no personal data is sent there.
      </p>
      <h2>Removing your data</h2>
      <p>
        Ask the organiser to remove your email, or your games and decks, and they will. Your games can also be kept without your name
        if the rest of the group&apos;s records should stay correct.
      </p>
    </div>
  );
}
