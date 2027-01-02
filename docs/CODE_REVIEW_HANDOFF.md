# Code review handoff

For whoever reviews and refactors this codebase next, a person or a Claude Code session. Written 2027-01-02.

The app was built in many small steps with AI, and Henry hasn't read most of the code. The goal is a codebase a new contributor can find their way around in an hour: modular, consistent, no leftovers. What the site does and how it looks should stay the same unless Henry agrees to a change.

**Start once these are merged, in this order:** `stuck-pages-fix`, `faster-tabs`, `simultaneous-edits`, `double-entries`, `bulk-decks` (all prefixed `claude/`; each builds on the one before). If some aren't merged, ask Henry first: numbers below include all five.

## How to work

1. **Review first, change nothing.** Write findings with file, line, why it matters, and size of the fix. Henry picks.
2. **Then refactor in small branches**, one topic each, moving code and changing behavior in separate commits.
3. Every branch: `npx tsc --noEmit`, `npm test`, `npm run build`, and screenshots before and after at 390 px and desktop, light and dark.
4. A merge to `claude/mtg-website-database-5jhjea` goes live within minutes. Merge only when Henry says so.
5. Test with `STORAGE_BACKEND=local` and `npm run seed`. Never point a test at the real Sheet.

## The shape of it

Next.js 15 (App Router) on Vercel, data in a Google Sheet.

| Where | What |
| --- | --- |
| `app/` | Pages, plus `actions.ts`: every save from the browser |
| `components/` | Shared interface pieces |
| `lib/data.ts` | All reads, saves, permissions checks and the audit log |
| `lib/store/` | The Sheet (`sheets.ts`), or a local JSON file for development and tests (`local.ts`) |
| `lib/stats.ts`, `ratings.ts`, `doubles.ts`, `bulkDecks.ts` | Calculations with no storage access; well tested |
| `lib/migrate.ts`, `scripts/` | The one-time import from the old sheet |

## Where to look first

Measured on 2027-01-02. About 19,600 lines including tests; 139 tests.

**Structure**
- `lib/data.ts` is about 1,700 lines with 82 exports covering games, decks, players, invites, comments, feedback and caching. The best first split: its section comments already mark the seams.
- `app/actions.ts` (660 lines) could split the same way, and repeats the same try / redirect-with-error block many times.
- Long components: `GameForm` (531 lines in one function), `DeckForm` (359), `BulkDecks` (243), `DeckPage` (242), `DecksView` (240), `DeckBrowser` (221).
- Shared pieces live in odd places. `ArtPicker`, `CardSearch` and `printsOf` are in `DeckForm.tsx` but used by three other components. `formatDate` and `playerName` are in `GameCard.tsx`, and `lib/names.ts` imports a type from there, so `lib` depends on `components`.

**Styles**
- `app/globals.css` is one file of about 1,300 lines. 49 selectors are defined more than once, with later blocks overriding earlier ones, and there are 62 media query blocks.
- 185 inline `style={{…}}` uses.
- About 27 classes appear unused (`seat-grid`, `turn-headline`, `home-stats`, …). Some names are built in code (`kind-${…}`, `fb-${…}`), so check each one before deleting.

**Consistency**
- No ESLint or Prettier setup and no CI. Adding them early makes the rest easier to review.
- "colour" and "color" are mixed in comments and text.
- A few comments refer to question numbers ("Q11") from old chats.
- Unused code: `isAdmin` in `app/games/new/page.tsx`, `deckId` in `DeckListView.tsx`, a `store` variable in `lib/data.ts`.

**Docs**
- `HANDOFF.md` is out of date: it says the site isn't deployed and that games wait for approval.
- This repo is public, and `HANDOFF.md` holds the old sheet's file ID, paths on Henry's laptop and friends' names and records. Ask Henry about removing it. Deleting the file leaves it in the git history.

## Don't undo these

Each looks odd and is there for a reason.

- **No `loading.tsx`.** With one, about 1 page change in 5 never finished in a test browser. `NavLink` shows a line at the top instead. Worth retesting after a Next.js upgrade; 15.5.31 still had the problem.
- **`refreshPages()`, not `revalidatePath()`.** The second throws away every cached sheet tab.
- **Deleted rows are marked `#deleted`, not removed.** Removing one moves the rows below it, and someone else's save could then land on the wrong row.
- **Games are saved with `writeGame`,** so the game and its seats go in one request.
- **Possible double entries are only pointed out,** never blocked or deleted automatically.

## Known gaps

- **Same-moment saves:** a game edit that gets replaced is detected and reported. Decks, players, invites and comments have no such check; the last save wins. Google Sheets has no transactions, so closing this properly means moving to Postgres.
- **Invite links:** two people opening one link at the same instant could both get through. Check `claimInvite`.
- **Hydration error:** React error 418 appeared once in testing a production build, page unknown. Dates formatted in different time zones on the server and phone are one thing to check.
- **No browser tests** in the repo, though several bugs so far only showed up in a browser. A few Playwright checks (log a game, edit it, add decks, switch tabs) would be worth having.
- **Archidekt import** in bulk entry was tested only with made-up data.
- **Postgres:** an older branch, `v2-postgres`, has a version with real groups. The live app has changed a lot since, so treat it as reference.

## Decisions for Henry

1. Stay on Google Sheets, or move to Postgres before refactoring? Moving first avoids polishing code that would be replaced.
2. One stylesheet split by area, or CSS modules per component?
3. Keep the old-sheet import code now that it has been used?

## Prompt to start with

> Read docs/CODE_REVIEW_HANDOFF.md and README.md. Review the whole codebase for structure, duplication, naming, dead code, styles, error handling, permissions and test gaps. Don't change any code yet. Give me a ranked list of findings with file and line, the risk of each fix, and a proposed order of small branches. Also say what a new contributor would find confusing.
