# Commander Tracker — handoff

Written 2026-12-19 when moving from a cloud Claude Code session to a local session on Henry's laptop (`C:\Users\henry\Claude Projects\MagicDatabase`). A new session should read this file first, then `README.md`.

---

## 1. What this project is

A website that replaces the **"Magic Records - 2026"** Google Sheet, which tracks our Commander games. Friends sign in with Google and log games. Henry (admin) approves them, and stats are computed from approved games only. A **new** Google Sheet is the database, and only the app's server reads and writes it, through a service account.

The design is in Henry's Claude Doc **"Commander Tracker: Build Plan"**: https://claude.ai/artifact/8ZQeC5FL99fdm9wxC5sowo. Everything decided there is built. The one open question is listed in §8.

**Stack:** Next.js 15.5 (App Router, server actions), React 19, TypeScript, NextAuth 4 (Google provider plus a dev-only email login), `google-auth-library` calling the Sheets REST API directly, `zod` for validation, `vitest` for tests, `tsx` for scripts. Scryfall is called from the browser for commander search, and from Node in the migration script.

**Repo:** `github.com/brickwaII/magicdatabase`, branch **`claude/mtg-website-database-5jhjea`**. Nothing is merged to the default branch, and there is no pull request.

---

## 2. Current state (exactly)

| Item | State |
| --- | --- |
| Last pushed commit | `8be2fa4` "Build Commander Tracker: …" on `claude/mtg-website-database-5jhjea` |
| Laptop checkout | Cloned at that commit, `npm ci` done |
| Uncommitted on laptop | `lib/migrate.ts` (real-sheet fixes, see §5), `.gitignore` (+`.claude/settings.local.json`), this `HANDOFF.md` |
| Typecheck | passes (`npx tsc --noEmit`) |
| Tests | 21/21 pass (`npm test`) on Windows, including with the uncommitted changes |
| Production build | passed in the cloud (`npm run build`); not yet run on the laptop |
| Deployed | **No.** Vercel and Google Cloud aren't set up yet (§7) |
| Old sheet migration | **Dry run done 2026-12-19** from CSVs in `C:\Users\henry\magic-export\`: with the default settings (typed brackets only, untagged games pass the bracket filter), all 21 players match the old Player Statistics tab, and 61 of Henry's 62 deck rows do. The one difference is Iron Man (R) at 10 vs 11, which is the dropped 2-player game. 174 of 261 decks auto-linked to Scryfall; 87 are left unresolved for the admin queue. Not written to any sheet yet. |

**Done in the first local session (2026-12-19):** §6 steps 1 and 2. Findings beyond §5:
- Henry has three different "Iron Man" decks (🟥, 🟦, 🟦🟥). Same owner + same name + different colours import as separate decks with the same name; the colours tell them apart.
- The old **deck** table lists the *Selected Player*'s decks (Henry), keyed by the whole colour+name cell, and its formulas ignore the pod-size and bracket filters (only rules/players apply). The player table applies all four.
- The sheet's filters now also ignore **Kingdoms**; the labels are "Number of Players Included" and "Brackets Included".
- Scryfall returns 429 at 120 ms spacing; the script now waits 550 ms and backs off on 429 (a full run takes about 3 minutes).


---

## 3. How to run it locally

```bash
npm install                      # already done on the laptop (npm ci)
copy .env.example .env.local     # Windows; then edit as below
npm run seed                     # fake data in .data/db.json (4 players, 7 decks, 24 games)
npm run dev                      # http://localhost:3000
```
`.env.local` for local dev (no Google needed):
```
STORAGE_BACKEND=local
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=any-long-random-string
DEV_LOGIN=true
```
Use **Dev sign in** with `henry@example.com` (admin) or `sam@example.com` (player). Dev login switches off when `NODE_ENV=production` (`next start` or Vercel).

Other commands: `npm test`, `npm run typecheck`, `npm run build`, `npm run setup-sheet`, `npm run migrate`.

---

## 4. Code map

```
app/
  layout.tsx            top nav (Log game, Games, Decks, Stats, Queue+count for admins, Admin), sign out
  page.tsx              home: your record, counted games, admin "waiting on you", your pending games, recent games
  actions.ts            ALL server actions: saveGame, approve/reject/deleteGame, saveDeck, savePlayer, saveLookup
  login/page.tsx        Google button + dev login form
  games/page.tsx        list + filters (date range, player, status)
  games/new/page.tsx    GameForm
  games/[id]/page.tsx   view; ?edit=1 → GameForm; admin approve/reject/delete
  queue/page.tsx        admin approval queue + unresolved-deck list
  decks/page.tsx        decks table per owner (or everyone), records, retired toggle
  decks/new, decks/[id] DeckForm
  stats/page.tsx        tabs: Players / Decks / Turn order; filters via GET form
  admin/page.tsx        players + invite list + roles; win conditions; rules
  admin/audit/page.tsx  latest 300 audit entries
  api/auth/[...nextauth]/route.ts
components/
  GameForm.tsx          client: 3–6 seats, reorder, guest seats, borrowed decks, shared wins, draw/unfinished
  DeckForm.tsx          client: Scryfall search, partner slot (legal pairs only), companion, typed/unresolved entry, colors
  GameCard.tsx, Pips.tsx, AuthButtons.tsx
lib/
  schema.ts             tab/column layout, record types, parse/serialize, normalizeColors
  store/                Store interface; sheets.ts (Sheets REST via service account); local.ts (JSON file); index.ts picks one
  data.ts               domain layer: reads (60 s cache for players/decks/lookups), createGame/updateGame (rev check),
                        approve/reject/delete, createDeck/updateDeck, upsertPlayer, upsertLookup, audit log
  permissions.ts        isAdmin, canEditGame (played in it or admin), canEditDeck (own or admin), ...
  stats.ts              countedGames (approved + result "won" + filters), playerStats, deckStats, seatStats, playerSeatStats
  scryfall.ts           search, commanderQuery, pairKinds/canPair/partnerQuery, companionQuery, byOracleId, identityOf
  migrate.ts            PURE old-sheet → new-rows transform (unit-tested)
  auth.ts               NextAuth options; signIn allowed only for active Players with that email; getCurrentPlayer/requireAdmin
  csv.ts, util.ts (slugify), names.ts
middleware.ts           everything except /login and /api/auth needs a session
scripts/
  setup-sheet.ts        create tabs + headers; --admin <email> "Name" adds/promotes the first admin
  migrate.ts            reads old sheet (API or --csv-dir), runs lib/migrate, links commanders via Scryfall,
                        writes migration-report.md, --write writes the new sheet (merge-safe, rerunnable)
  seed-local.ts         sample data for local dev
  commander-seeds.json  known "player|Deck" → card name mappings (empty for now)
tests/                  stats, data layer (on a temp LocalStore), migrate, scryfall pairing
```

### New spreadsheet layout (created by `npm run setup-sheet`)
| Tab | Columns |
| --- | --- |
| Players | player_id, display_name, email, role (player/admin), active |
| Decks | deck_id, owner_player_id, name, colors (WUBRG letters or C), bracket, notes, commander_status (resolved/unresolved/none), active |
| DeckCommanders | deck_id, slot, role (commander/partner/companion), scryfall_oracle_id, card_name, typed_name |
| Games | game_id, day_game_no, date (YYYY-MM-DD), status (pending/approved/rejected), result (won/draw/unfinished), brackets, win_conditions, additional_rules (comma-separated IDs), notes, submitted_by, approved_by, rev, reject_reason |
| GameSeats | game_id, seat, player_id (RANDOM = guest), deck_id (blank for guests), is_winner |
| WinConditions / Rules | id, name |
| AuditLog | timestamp, user, entity, entity_id, action, before (JSON), after (JSON) |

### Behaviour implemented (matches the build plan)
- A player's game is `pending` until an admin approves it. An admin's own games are approved immediately. Rejecting needs a reason.
- A player can edit any game they sat in. **A player's edit to an approved game sends it back to pending**; an admin's edit keeps its status. (Confirmed by Henry 2026-12-19.)
- `rev` increments on every save. A save made from a stale page is refused with "someone else changed this game…".
- `day_game_no` = previous game that day + 1. It's reassigned if the date changes.
- Draws and unfinished games are saved, but no stat counts them. Only `approved` + `won` games count.
- Guests: player_id `RANDOM`, no deck, untracked in tables, hidden by default in stats filters.
- Stats filters: pod size, brackets (a game counts if it has any selected bracket), ignored rules, hidden players.
- Decks are keyed by owner, so duplicate names across owners are fine. One owner can reuse a name only in different colours (name + colours is unique per owner).
- Colour order everywhere (Decks page sort, pip drawing) follows the old sheet's Extras tab: `lib/colors.ts`.
- Decks page: the player picker and "Show retired" apply immediately; every column header sorts (numbers biggest-first on the first click, others A→Z / colour order), and a second click reverses.
- Players are matched to logins by email. There's no separate invite list: an active player with an email can sign in.
- Every write appends to AuditLog.

---

## 5. What was learned about the real old sheet (important)

Henry's sheet "Magic Records - 2026", Drive file ID `19W-wPgXlazx_m6jhAvGBKG1w6_Ib6i2fY7AuVxUS7GE`, was exported read-only and profiled. The original was not changed. Its tabs: **Games** (1,704 rows, 3,719 merged ranges), **Player Statistics**, **Turn Order Statistics**, **Decks**, **DeckDetails**, **Extras** (just the colour emoji), **Data**, **GamesFlat**.

**Games tab columns:**
`Date | # | Players (In Turn Order) | Decks | Winner | Bracket(s) | Win Condition(s) | Additional Rules(s) | Notes | Player # | Winner # | DateFilled | Game#Filled | PlayersFilled | WinnerFilled | BracketFilled | RulesFilled | PlayerCountFilled | SeatNumber`
- Columns J onwards are helper formulas. Turn order is **row order** within a game.
- Date, #, Winner, Bracket, Win Condition, Rules and Notes are merged across a game's rows. Merges **never** span two games.
- `#` restarts at 1 each day (it's the same thing as the new `day_game_no`).
- **Winner** holds a player name, or **`RANDOM_SeatN` / `Random_SeatN`** when the guest in seat N won (about 145 games).
- **Rows 1572 onwards** are placeholder future games (date and # filled in, no players). Skip them.
- A few seats have a player but no deck (rows 894, 1331, 1333; and some RANDOM rows, which is expected).
- 422 real games: 143 three-player, 253 four-player, 25 five-player, and **1 two-player game**.
- Only **22** games have a bracket typed in, and only **1** has an additional rule ("Last Player Treasure", game 3 on 1/3/2026).
- **Helper-column fill-down:** `BracketFilled` and `RulesFilled` carry the last value down into every later game. So "Last Player Treasure" ends up attached to 420 of 422 games (a bug), and bracket "3" to 376 games.

**Decks tab:** column A is a label column (`Player:` in row 1, `Decks:` in row 2). Then there's one column per player (21 players: Henry, Aaron, Adam, Amanda, Andrew, Audrey, Curtis, Ian, Jeff, Jon, Kirstan, Kyle, Landry, Loren, Marcus, Mark, Mikey, Orion, Scott, Steve, Yale). Cells are emoji colours plus a nickname, e.g. `🟦🟥⬜Kratos/Atreus`. `🟫` = colourless. A `/` in a name means a partner pair (e.g. `Ishai/Vial Smasher`, `Cecily/Othelda`). `Slimefoot and Squee` is a single card.

**DeckDetails:** `Player | Deck | Bracket | Notes`, about 258 rows, mostly blank bracket and notes.

**Data:** the header is on **row 2** with an empty column A: `Players | Win Conditions | Additional Rules | … | Player | Deck | Bracket`.
- Win conditions: Combat Damage, Commander Damage, Combo, Burn, Mill, Poison, Alternate Wincon, Lock.
- Rules: Planeschase (sic), Scry Rule, Last Player Treasure, Emperor, Kingdoms.

**Player Statistics tab:** filter controls are in B3:C6. Their current values:
- Number of Players = `3, 4, 5`
- Brackets Include = `2, 3, 4`
- Ignore Additional Rules = `Planeschase, Emperor`
- Ignore Players = `RANDOM`

The player table header (`Player | Games | Wins | Win Rate`) is at row 9, column B. The deck table (`Deck | Games | Wins | Win Rate | Last Played`) is at row 9, column G.

**Turn Order Statistics tab:** has the same kind of filters. Its left-side totals are fractional (424.83, 155.33…), which are formula artifacts as the plan noted. The right side is per selected player (Henry) by pod size and seat: games played, won, % played, % won.

**Verified:** recounting from the helper columns with the sheet's filters reproduces the old numbers exactly:

| Player | Games | Wins |
| --- | ---: | ---: |
| Henry | 219 | 102 |
| Curtis | 219 | 49 |
| Steve | 96 | 19 |
| Aaron | 57 | 12 |

So the old stats use the carried-forward brackets and rules.

### Uncommitted importer fixes now in `lib/migrate.ts`
1. **Column detection** for the real headers. Player = "Players (In Turn Order)". Game number = `#`. A seat column is used only if one is explicitly named (`SeatNumber`/`Seat`/`Seat order`/…), otherwise row order. Helper columns (`…Filled`, `… #`) are never used as primary columns.
2. **Decks label column** (`Player:`, `Decks:`) is ignored, so it doesn't become a fake player.
3. **Guest winners** `RANDOM_SeatN` mark the guest in seat N as winner (case-insensitive; `Guest_SeatN` also works).
4. **Placeholder rows** with no player are skipped silently (they used to add hundreds of warnings).
5. **`carryBrackets` option** (`MigrateOptions`): `true` reproduces the old sheet's bracket fill-down, `false` (default) keeps only typed brackets. **Not yet wired to a CLI flag** (§6, step 1).
6. **Partner decks:** a `/` in the deck name (or seed value) becomes two commander rows (commander + partner) for Scryfall linking.
7. A warning is added for games with fewer than 3 players.

---

## 6. Next steps (in order)

1. **Finish the importer script `scripts/migrate.ts`:**
   - Add a `--carry-brackets` flag and pass `{ commanderSeeds, carryBrackets: flag("--carry-brackets") }` to `migrate()` (currently `migrate(old, { commanderSeeds })` around line 118).
   - **Partner linking** in `resolveCommanders`: each card is currently required to have `identityOf([card]) === deck.colors`. For two-commander decks, accept cards whose identity is a *subset* of the deck colours. Mark the deck `resolved` only when every non-companion row is linked.
   - **Filtered comparison:** the report compares against `playerStats(withSeats, { ignoredPlayers: [] })`, which is unfiltered, while the old tab is filtered. Read the filter values from the old Player Statistics tab (B3:C6, labels "Number of Players", "Brackets Include", "Ignore Additional Rules", "Ignore Players"). Map rule names to IDs (Planeschase → `planechase` after the typo fix) and compute with the same filters. Also compare the deck table (G9 onwards, `Deck | Games | Wins | Win Rate | Last Played`). Note `oldPlayerTotals` finds rows by player name, which works for this layout.
   - Add unit tests in `tests/migrate.test.ts` for: the real header row, the `Player:` label column, `RANDOM_Seat2` winners, placeholder rows, `A/B` partner splitting, and carryBrackets on/off.
2. **Dry run on the real sheet.** Get CSVs of the tabs into a folder **outside the repo**, e.g. `C:\Users\henry\magic-export\`. Either:
   - in Google Sheets, open each tab and use File → Download → CSV, saving as `Games.csv`, `Decks.csv`, `DeckDetails.csv`, `Data.csv`, `Player Statistics.csv`, `Turn Order Statistics.csv`; **or**
   - download the whole file as .xlsx and convert each sheet to CSV (the cloud session used Python `openpyxl` with `data_only=True`, dates written as `M/D/YYYY`).

   Then run `npm run migrate -- --csv-dir C:\Users\henry\magic-export --carry-brackets` and again without `--carry-brackets`. Read `migration-report.md`. **Target:** with carry-brackets and the sheet's filters, Henry 219/102, Curtis 219/49, Steve 96/19, Aaron 57/12, and every other row of the old Player Statistics table matches. The laptop can reach Scryfall, so leave commander linking on (about 260 lookups, roughly 35 seconds).
3. ~~Decide the bracket question~~ Decided (§8): import typed brackets only (the default; don't pass `--carry-brackets`).
4. **Production setup (§7)**, then `npm run setup-sheet -- --admin <Henry's Google email> "Henry"`.
5. **Real migration:** share the old sheet with the service account as Viewer, set `OLD_SPREADSHEET_ID`, then run `npm run migrate` (dry run) followed by `npm run migrate -- --write`. Give friends emails on `/admin`.
6. **Deploy to Vercel** and test on a phone: log a game as a player, approve it as admin, check the stats.
7. Nice-to-haves from the plan's Phase 7: a scheduled backup copy of the spreadsheet; then retire the old sheet (make it read-only).

---

## 7. Production setup checklist (Henry does these; it needs his logins)

**See HOSTING.md for the full, current step-by-step guide** (it also copies the local data into the sheet with `scripts/copy-local-to-sheet.ts` instead of re-importing). The list below is the short version.

1. Google Cloud: create a project and enable the **Google Sheets API**.
2. Create a **service account** and download its JSON key. Never commit it (`service-account*.json` is gitignored).
3. Create the **new, empty** spreadsheet and share it as **Editor** with the service account's email. The ID is the part of the URL between `/d/` and `/edit`.
4. Create an **OAuth client** (Web application) for Google sign-in.
5. Vercel: import the GitHub repo and set these environment variables:
   - `STORAGE_BACKEND=sheets`
   - `SPREADSHEET_ID`
   - `GOOGLE_SERVICE_ACCOUNT_KEY` (the whole JSON on one line, or base64 of it)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `NEXTAUTH_SECRET` (`openssl rand -base64 32`)
   - `NEXTAUTH_URL` (the Vercel URL)
   - **No `DEV_LOGIN`.**
6. OAuth authorized redirect URIs:
   - `https://<vercel-app>/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google`
7. Run setup-sheet with `--admin` (above). It must run with `STORAGE_BACKEND=sheets` and the real keys in `.env.local`.
8. For migration via the API: share the old sheet with the service account as **Viewer** and set `OLD_SPREADSHEET_ID=19W-wPgXlazx_m6jhAvGBKG1w6_Ib6i2fY7AuVxUS7GE`.

---

## 8. Decisions made with Henry (2026-12-19)

1. **Brackets on old games: keep only typed brackets; untagged games always pass a bracket filter.** Only 22 old games had a bracket typed in. `countedGames` in `lib/stats.ts` lets a game with no brackets through any bracket filter, and the stats page says so. Run the import *without* `--carry-brackets` (the flag stays available but isn't used). Rules are never carried forward.
   - **Future direction (not built yet):** each deck gets a bracket, and a game's brackets are worked out automatically from the decks played in it, instead of being ticked by hand on the game form.
2. **A player's edit to an approved game goes back to pending** (current behaviour, kept). An admin's edit keeps its status.
3. **Games with fewer than 3 players aren't imported.** The only one, game 2 on 7/7/2026 (old sheet rows 963–966), was an entry error: its last two seats have decks (Dogmeat, Tannuk) but no player names. The importer skips it with a warning. If Henry types the missing names (probably `RANDOM`) into C965:C966 of the old sheet, the next import picks it up as a 4-player game.

---

## 9. Verified facts and gotchas

- **Scryfall (verified live from the laptop, 2026-12-19):**
  - `api.scryfall.com` returns `Access-Control-Allow-Origin: *`, so browser calls from the deck form work.
  - Verified pairings:
    - Thrasios → Tymna (Partner)
    - Wilson → Raised by Giants (Background)
    - Pir → Toothy (Partner with)
    - Rose Tyler ↔ Doctors (Doctor's companion)
    - Donatello → Turtles ("Partner—Character select")
    - Ellie → Joel/Abby ("Partner—Survivors")
    - Atraxa → no pairing (correct)
  - Lurrus companion search, oracle-ID lookup, and commander search all work.
  - **Scryfall Oracle text now says "Partner—Friends forever"** (the old standalone "Friends forever" keyword search returns nothing). The `partner-variant` rule handles it. A unit test for that wording is still worth adding.
  - Rainbow Dash *is* returned by `is:commander` now, so it can be linked normally.
  - Rate limit: about 10 requests/second; `scripts/migrate.ts` waits 120 ms between lookups and sends User-Agent and Accept headers.
- **Windows + tsx:** a throwaway `.mts` script failed to import named exports from `lib/*.ts` (ESM/CJS interop). Use `.ts` scripts with an `async main()`, like the existing ones in `scripts/`.
- The cloud container couldn't reach Scryfall (blocked by its network policy). That's why the earlier testing used mocked Scryfall responses.
- Playwright screenshots in the cloud showed hydration warnings caused by Playwright's own `caret-color` style injection, not app bugs.
- `.data/`, `.env*`, `migration-report*.md`, `service-account*.json` and `.claude/settings.local.json` are gitignored.
- To stop permission prompts for file edits in a local session, allow Edit/Write in `.claude/settings.local.json` (a cloud session isn't allowed to change that file).

---

## 10. Suggested first message for the local session

> Read HANDOFF.md and README.md. Commit and push the uncommitted importer fixes, then do §6 steps 1–2: finish scripts/migrate.ts (carry-brackets flag, partner linking, filtered comparison, tests) and dry-run it against CSV exports of the real sheet in C:\Users\henry\magic-export until the report matches the old Player Statistics tab.

## Card pictures, profiles, bulk linking (2026-12-19)
- DeckCommanders has new `scryfall_id` and `image` columns (the chosen printing); Players has `avatar`.
  `ensureTabs` adds the columns. After importing into the real sheet, run `npx tsx scripts/backfill-images.ts`
  once to fetch pictures for linked commanders (the importer saves them when it links).
- `/decks/[id]` is now the deck page (art, record, games); the editor moved to `/decks/[id]/edit`.
- `/players` and `/players/[id]` (profile: picture, deck art grid, sort by last played).
- Queue: unlinked decks are looked up on Scryfall automatically; tick and link in bulk.
- Deck nickname is optional (defaults to "Commander + Partner"); companion slot is opt-in.
- Importer reads near-miss deck names (same colours, 1–2 letters off) as the player's deck, with a warning.

## Deck history (2026-12-19)
- Decks: new `list_url` (Moxfield/Archidekt only) and `power` (1–10) columns.
- New tabs: `DeckChanges` (created / bracket / power / commander / list / note, with the day it took effect)
  and `DeckLists` (saved decklist snapshots, one "qty name" per line).
- Saving a deck logs bracket, power and commander changes (linking a typed name to its card isn't one).
  Add deck has a "Brand new deck" box, logged as the deck's first entry.
- Archidekt: its public API (`archidekt.com/api/decks/<id>/`) is read on "Check Archidekt for changes";
  the diff against the last snapshot is logged, dated by Archidekt's last edit, and its bracket is copied over.
  Moxfield has no public API, so Moxfield decks use "Paste the current decklist" instead.
- Deck page: history split into stretches at each change, with games and win % in each.
  A game on the day of a change counts after it.
