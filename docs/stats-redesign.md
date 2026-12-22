# Stats page redesign: plan for approval

Status: **steps 1–9 built** on this branch (plus the player-link fix). Turn order was then simplified at Henry's request: shorter columns with the figure inside, no fair-share key, no "All seats even?" line or "How this is worked out" fold; the "Does going first win more?" summary sits under the charts with a one-line explanation. Step 8: a Trend sparkline column on Players (desktop only; rolling 20 games, dashed line = that player's overall win %), a "Your win rate over time" panel, and a "Seat 1 over time" line under each Turn order pod with 75+ games (rolling 50, Everyone only). Step 9: the head-to-head grid on Players (you first, then the 8 with most games; phones show 6) and, on Compare with 3+ others, folded as "Everyone against everyone" (a single other pair keeps its card). Step 10: on Decks, a "Which decks win" scatter (games on a square-root scale vs win %; gold = 5+ games with the likely range above average; a few names, none colliding; phones name only gold) and "Colors played" bar rows. The bracket panel is built but appears only once 30% of plays are on decks with a bracket (today 6 of 271 decks have one). Step 11: a "vs fair" column on Players (wins ÷ Σ 1/N over their games; ×1.00 = a fair share); on phones the Wins column hides so it fits.

Added since (Henry's request via the turn-order study): a **Ratings** tab. `lib/ratings.ts` fits a multiplayer conditional logit (player + deck + seat by pod size; ridge precisions 1 / 4 / 0.5; Newton, ranges from the inverse penalised Hessian) on the Elo scale, centred so the games-weighted average player is 1500; guests pooled. It matches the study's reference script (Henry 1618, 1521–1714). The tab shows players as dot-and-range rows (min 15 games) and decks as "vs their pilot's usual" (5+ games; Mine / Everyone / one player). A "Form over time" chart shows a running Elo (K=32, softmax expectation, guests pooled) for the players listed, you in gold.
Henry picks which steps to build first; the build order at the end is in small steps that can each ship alone.

---

## 0. TL;DR

- **Bug fixed (commit f1d8d21):** player names on Stats → Players were deliberately linked to `?view=seats&player=<id>`, so every name opened Turn order. They now open the player's profile `/players/<id>`, as names do everywhere else on the site.
- **Main problem:** one shared set of URL filters drives all four tabs, and every tab link copies the whole query. Filters leak, some controls do nothing on some tabs, and Compare reuses the Players tab's "Show only" list.
- **Proposal:** each tab owns its filters; a **basic row** of filters plus **More filters** behind a toggle; win rates always shown with game counts and a likely range; a **Turn order study** with a proper significance test; a **Decks** scope switch (Mine / a player / Everyone); **Compare** starts with you, asks "Who do you want to compare yourself to?", and leads with a big head-to-head ("Henry vs Curtis") above just games, wins and win %; charts drawn in the same plain HTML/CSS style as *2026 in Review* (no chart library).
- **A finding worth knowing now:** on the local data (430 games, 2026), **seat 1 wins 32.9% of 4-player games (85 of 258) against a fair 25%**. Chi-square across all four seats gives **p ≈ 0.007**: going first in a 4-player pod is very unlikely to be luck. 3-player (38.4% for seat 1, p ≈ 0.40) and 5-player (p ≈ 0.79) pods show nothing significant yet.

---

## 1. Problems found in the current page

All in `app/stats/page.tsx` unless noted.

| # | Problem | Where |
|---|---|---|
| 1 | **(Fixed)** Player names linked to the Turn order tab. | was line 230 |
| 2 | **Filters leak between tabs.** Tab links are `href({ view: v })`, which copies every current param (`players`, `pod`, `bracket`, `norule`, `player`, `guests`) into the next tab. Compare Henry + Curtis, click Players, and you get a Players table showing only Henry and Curtis. | tab links, line 254; `statsHref` in `lib/statsUrl.ts` |
| 3 | **One `players` param means two things.** On Players/Decks it's "Show only these players"; on Compare it's "the people being compared". Same chips, same param, different meaning. | lines 195–202, 264–300 |
| 4 | **Compare order is not "you first".** Columns follow the order the chips appear in the form (stored player order). Henry happens to be first in the sheet; for Curtis, Henry would still come first. You can also untick yourself. | `only` / `compareIds`, lines 197, 215 |
| 5 | **Controls that do nothing.** On Turn order, the player chips and Guests chip have no effect: `seatStats` (`lib/stats.ts`) only uses `countedGames`, which ignores `ignoredPlayers`. The real per-player control ("Seats for") is hidden under More filters. | `lib/stats.ts` `seatStats`; page lines 333–346 |
| 6 | **Win % with no sense of sample size.** Ian shows 0.0% and David 40.0% next to Henry's 225 games, all in the same column style. Decks sort by win % with 1-game decks at the top. No minimum-games option, no confidence range. | Players / Decks tables |
| 7 | **Turn order is a bare table.** Wins and win % per seat, with no expected share, no counts per seat for the "everyone" view, no test of whether the gap is real, and no "just my games" option except the buried "Seats for" select. | `SeatTables`, lines 36–73 |
| 8 | **Decks tab has no scope.** It's one long list of every deck × pilot. There's no "my decks", "Curtis's decks", colors, active/retired, or minimum-games filter. | lines 229–247 |
| 9 | **Reset filters** goes to `/stats?view=<tab>`, which also wipes Compare's people. | line 349 |
| 10 | **Few charts.** The only graphics are the inline bars in `SortTable` (`components/SortTable.tsx`). No trends over time, no head-to-head grid, no color breakdown. |  |
| 11 | **Summary line is noise.** "Draws (0), unfinished (0) and pending games (0) are never counted" shows on every tab even when all are zero. | line 356 |
| 12 | Player id list for "Seats for" includes inactive players and the guest id, alphabetically, with no "you". | lines 336–343 |

---

## 2. How game stats are usually shown (research summary)

What well-made trackers and sports/esports stats sites tend to do, and what this plan takes from them:

| Stat | Usual practice | Usual chart |
|---|---|---|
| **Win rate** | Always paired with games played. Small samples get a range: the **Wilson score interval** (a 95% "likely range" that behaves well at 0% and tiny n). Leaderboards hide or grey out rows under a minimum (often 5–10 games), or sort by the low end of the range. | Bar with a range "whisker", or a dot-and-whisker (forest) plot. |
| **Win rate vs pod size** | In free-for-all games, the fair share is 1/N, so raw win % mixes 3-player and 4-player games unfairly. Common fix: show win % per pod size, or **"wins vs expected"** (actual wins ÷ the sum of 1/N over your games). | Grouped bars per pod size, with a tick at the fair share. |
| **Head-to-head** | In multiplayer, "head-to-head" means *in games both played, who won more often*. Shown as a matrix. | **Heatmap grid** (row player vs column player, cell = row's win % in shared games, with n). |
| **Trends over time** | Rolling win rate (last 10–20 games) rather than per-game noise; cumulative wins; games per month. | Line chart with a 1/N reference line; month column bars (as in *Review*). |
| **Deck / commander** | Table with games, wins, win %, last played, plus a scope switch (mine / a player / all). Sort defaults to games, not win %. | Sortable table with inline bars; scatter of games vs win % for "which decks over-perform". |
| **Seat / turn order** | Wins by seat against the even share 1/N, **per pod size** (never pooled). Significance via **chi-square goodness-of-fit** (all seats vs even) and a **binomial test for seat 1 alone** (the actual question: "is going first an advantage?"). | Bars per seat with a dashed "fair share" line; a short verdict sentence with the p-value in plain words. |
| **Color identity** | Play share and win % by color (W/U/B/R/G/colorless) and by identity name (guild/shard/etc.). | Horizontal bar rows with color swatches (as in *Review*), a 32-identity grid. |
| **Bracket** | Win % and games per bracket. | Small bar rows. Only 22 of 430 local games carry a bracket, so this goes under More filters / a small panel. |

Statistics used (all simple enough to compute in `lib/stats.ts`, no library):
- **Wilson interval** for any win %: example, Henry 103 of 225 = 45.8%, likely 39–52%. Ian 0 of 15 = 0%, likely 0–20%.
- **Chi-square goodness-of-fit** per pod size (df = N−1), p-value from the regularised gamma function (~30 lines). Valid while every expected count is ≥ 5: 5-player pods need at least 25 games, so show "not enough games yet" below that.
- **Exact binomial test** for seat 1 vs 1/N (small n is fine).
- Plain-language verdict: p < 0.01 "very unlikely to be luck", p < 0.05 "unlikely to be luck", otherwise "could easily be luck". Always shown with the counts.

---

## 3. Visual style

Match *2026 in Review* (`lib/review/template.html`): plain HTML/CSS charts, no chart library (keeps the bundle small, works server-rendered).

Reusable pieces to lift into `app/globals.css` and small server components in `components/charts/`:
- **`BigNumbers`**: the review's `.big` tiles (huge Barlow number, small label, optional sub-line like "45.8% win rate").
- **`BarRows`**: the review's `.row` (label · track · number), extended with an optional **range whisker** and a **reference tick** (fair share).
- **`MonthBars`**: the review's `.months` column chart (games per month, wins filled, busiest month outlined in gold).
- **`SeatBars`**: vertical bars per seat with a dashed fair-share line and counts under each bar.
- **`Heatmap`**: CSS grid; cell colour from a diverging scale around 50% (gold = row wins more, muted = fewer); n in small text.
- **`Sparkline` / `TrendLine`**: one inline SVG polyline (rolling win %), reference line at the fair share.
- **`Waffle`**: the review's circle grid (one circle per game, wins filled), for player profiles (later).

Colours: gold `#e2b44b` for "you" / highlights, the existing mana colours for identity charts, muted grey for others. Every chart has its numbers in text too (for phones and screen readers).

---

## 4. Filter model

### 4.1 Each tab owns its filters

- URL is `/stats?view=<tab>&...` with **only that tab's params**. Tab links carry **nothing** but `view` (fixes #2).
- To keep "I switch tabs and come back", remember each tab's last query in `sessionStorage` (key `stats:<tab>`), and restore it when the tab is opened with no params. A small client component on the tab bar does this. Reload or a shared link still shows exactly what's in the URL.
- Param names per tab, no sharing:

| Tab | Its params |
|---|---|
| Players | `pod`, `min`, `guests`, `quiet`, `bracket`, `norule`, `sort` |
| Decks | `scope` (`me` / `player:<id>` / `all`), `pod`, `min`, `color`, `retired`, `bracket`, `norule` |
| Turn order | `who` (`all` / `me` / `<id>`), `pod`, `bracket`, `norule` |
| Compare | `with` (ids to add, in click order; **you are always column 1, never stored in the URL**), `pod`, `bracket`, `norule` |

- The header **year switch** stays global (it's a cookie and site-wide), shown as context at the top: "All time · 430 games".
- **Reset** clears only the current tab's params (and its stored copy).

### 4.2 Basic vs More filters

Basic row always visible (on phones folded under one "Filters" button, as now). **More filters** is a toggle that remembers its open/closed state and shows an "on" badge when something inside is set (the existing pattern, extended).

| Tab | Basic | More filters |
|---|---|---|
| Players | Pod size · Min games (0 / 5 / 10 / 20; default 5) | Include guests · Include "not played lately" · Brackets · Leave out rules |
| Decks | **Scope switch** (Mine / [player ▾] / Everyone) · Pod size · Min games | Colors (WUBRG chips, "includes" / "exactly") · Show retired decks · Brackets · Leave out rules |
| Turn order | **Whose games** (Everyone / Just mine / [player ▾]) · Pod size | Brackets · Leave out rules |
| Compare | People picker only | Pod size · Brackets · Leave out rules |

---

## 5. Layout per tab

Phone-first; the sketches show desktop, and on phones each block stacks.

### 5.1 Players (the leaderboard)

```
┌ Stats ───────────────────────────────────────────────────────────┐
│ Players | Decks | Turn order | Compare            All time · 430 │
├──────────────────────────────────────────────────────────────────┤
│ Pod [3][4][5]   Min games [5▾]                    More filters ▸ │
├──────────────────────────────────────────────────────────────────┤
│  430 games   22 players   Seat 1 wins 33% of 4-pods   Henry 46%  │  ← BigNumbers
├──────────────────────────────────────────────────────────────────┤
│ Player   Games ▼  Wins  Win %              vs fair share   Trend │
│ Henry      225    103   ████████|──  46%   ×1.6 (39–52%)    ╱╲╱  │  ← bar + range whisker
│ Curtis     228     50   ████|──      22%   ×0.8 (17–28%)    ─╲─  │     tick = fair share
│ …                                                                │
│ ▸ 9 players under 5 games                                        │
├──────────────────────────────────────────────────────────────────┤
│ Head-to-head (top 8 by games)        │ Games per month          │
│        He  Cu  St  Je  …             │ ▁▃▅█▆▄▃▅▆▇▅▃              │
│ Henry   —  62% 55% …   (n in cell)   │                           │
│ Curtis 38%  —  …                     │                           │
└──────────────────────────────────────────────────────────────────┘
```
- Name → profile (fixed). A row's "Compare" icon goes to Compare with that player added.
- **"vs fair share"** = actual wins ÷ expected wins (Σ 1/N). This answers "who's really winning" across mixed pod sizes. Henry: this is the stat the Review cut, so it's **your call** whether it's a column here (my recommendation: yes, it's the fairest single number).
- Players under the minimum fold into one line instead of sitting at the bottom with 0%.

### 5.2 Decks

```
│ [Mine] [Curtis ▾] [Everyone]   Pod [3][4][5]  Min [3▾]   More ▸   │
│ Sort: Games · Win % · Last played · Name · Colors                 │
├───────────────────────────────────────────────────────────────────┤
│ Mine: 58 decks · 225 games · best: Susan/12 9 of 18                │
├───────────────────────────────────────────────────────────────────┤
│ Deck          Colors  Pilot  Games ▼  Win %          Last played   │
│ Susan/12      ●●●     Henry    18     ████|── 50%    Nov 3         │
│ …                                                                  │
├───────────────────────────────────────────────────────────────────┤
│ Over/under-performers (scatter)  │ Colors played (bar rows)         │
│ x = games, y = win %, dot = deck │ W ████ 31%  U ███ 24% …          │
└───────────────────────────────────────────────────────────────────┘
```
- **Scope switch first**, defaulting to **Mine**. The player dropdown lists active players first, then "not played lately".
- Pilot column hidden when scope is one player (it's all them); a borrowed deck shows "(Curtis's)" as now.
- Sort is the table header (existing `SortTable`) plus the same choices as chips on phones, where headers are cramped.
- Default sort Games ▼; sorting by Win % puts decks under the minimum last.
- Deck name → deck page.

### 5.3 Turn order (the study)

Default **Everyone**. Pod sizes side by side (one column each, stacked on phones).

```
│ Whose games: [Everyone] [Just mine] [player ▾]   Pod [3][4][5]    │
├───────────────────────────────────────────────────────────────────┤
│ Does going first win more?                                         │
│ 4-player pods: Yes, very likely. Seat 1 won 85 of 258 (32.9%)      │
│ against a fair 25%. Chance of a gap this big by luck: about 1 in   │
│ 140 (p = 0.007).                                                   │
├──────────────────────┬──────────────────────┬─────────────────────┤
│ 3-player · 146 games │ 4-player · 258 games │ 5-player · 26 games │
│  38% ▇               │  33% ▇               │                     │
│      ▇  32% ▆  30% ▆ │      ▇     27% ▆     │  small bars…        │
│ - - - - 33% fair - - │ - - - 25% fair - - - │ - - 20% fair - -    │
│  1      2      3     │  1   2     3    4    │                     │
│  56     47     43    │  85  52    70   51   │                     │
│ Could easily be luck │ Very unlikely luck   │ Not enough games    │
│ (p = 0.40)           │ (p = 0.007)          │ yet (need 25+)      │
├───────────────────────────────────────────────────────────────────┤
│ ▸ How this is worked out (chi-square against an even split;       │
│   binomial test for seat 1; what p means, in two sentences)       │
│ ▸ Over time: seat-1 win % in 4-pods, rolling 50 games (trend line)│
└───────────────────────────────────────────────────────────────────┘
```
- **Just mine / a player**: the same bars, but for that player's games. Shows "where you sat" (games per seat) next to "where you won" (win % per seat) with the even 1/N line. The test becomes "do you win more from seat 1 than your own overall rate?" (binomial against the player's own win %). Warn when counts are small.
- The player chips that currently do nothing here go away (#5).
- Verdict wording is fixed text keyed off p, always with counts.

### 5.4 Compare

Henry's brief (from chat): **head-to-head is the star**, then only the basics. "The total should be plenty."

```
│ Who do you want to compare yourself to?                            │
│ [Curtis +] [Steve +] [Jeff +] [Aaron +] …  ▸ not played lately     │
│                                                   More filters ▸   │  ← only the picker by default
├───────────────────────────────────────────────────────────────────┤
│                     HENRY  vs  CURTIS                              │  ← the headline, biggest
│                75 games against each other                         │
│        Henry won  36  ██████████████░░░░░░░  17  Curtis won        │  ← one split bar
│                 (22 won by someone else)                           │
│        Henry wins 68% of the games one of you won                  │
├───────────────────────────────────────────────────────────────────┤
│                 Henry (you)    Curtis ✕                            │
│ Games              225            228                              │
│ Wins               103             50                              │
│ Win %              46%            22%                              │
└───────────────────────────────────────────────────────────────────┘
```
(Numbers are from the local data.)

- **Opens with only your column** (Games, Wins, Win %) and the question "Who do you want to compare yourself to?". Clicking a name adds a column (in click order); ✕ removes it. Your column is always first and can't be removed.
- **Head-to-head card at the top, larger than anything else:** "Henry vs Curtis", games played against each other, wins each, and games neither won. One split bar (gold = you). The share line ("wins 68% of the games one of you won") is the plain answer to "who wins more"; if games are few (under 10), add "small sample".
- **With 3+ people:** one head-to-head card per pair that includes **you** (you vs Curtis, you vs Steve…), stacked, biggest sample first. Pairs that don't include you (Curtis vs Steve) sit in a small grid underneath, folded. (The heatmap from §6 only appears here, folded.)
- **Below it, only the basics per person:** Games, Wins, Win %. **Cut** from today's table: win % by 3/4/5-player pod, best seat, decks played, most played deck, best deck. No trend lines, waffle or "vs fair share" here.
- **Filters:** by default only the people picker. Pod size, brackets, rules and the rest live under **More filters**, with the "on" badge when anything's set. Head-to-head and the basics both follow those filters.
- Admins get a small "compare as…" picker (optional, later), like the Review's "Whose year".
- Data: `headToHead(games, a, b, filter)` → `{ together, aWins, bWins, otherWins }` in `lib/stats.ts`, with tests.
- Uses its own `with` param, so it never touches Players (#3).

---

## 6. Chart list

| Chart | Tab(s) | Data function (new unless noted) | Effort |
|---|---|---|---|
| BigNumbers summary strip | Players, Decks | `summary` (exists) + small extras | S |
| Win % bar + Wilson whisker + fair-share tick | Players, Decks | `wilson(wins, n)` | S |
| "vs fair share" multiplier | Players | `expectedWins(games, playerId)` | S |
| Seat bars with fair-share line + verdict | Turn order | `seatTest(table)` → chi², p, seat-1 binomial p | M |
| Per-player seat played vs won | Turn order (mine/player) | `playerSeatStats` (exists) + test | S |
| Rolling win % trend line (SVG) | Players (sparkline), Turn order (seat 1) | `rollingRate(series, window)` | M |
| Games per month column bars | Players | port of the Review's month chart | S |
| **Head-to-head card** (split bar, "A vs B") | **Compare (the headline)** | `headToHead(games, a, b)` | S |
| Head-to-head heatmap | Players; Compare (3+, folded) | `headToHead` for each pair | M |
| Decks scatter (games vs win %) | Decks | `deckStats` (exists) | M |
| Color bar rows (WUBRG and identity names) | Decks | `colorStats(games, decks, scope)` | S |
| Bracket bar rows | Decks (More) | `bracketStats` | S |

All new data functions go in `lib/stats.ts` with vitest cases (known inputs → known p-values and intervals).

---

## 7. Build order (small, shippable steps)

Each step is one commit and can ship alone. Suggested order, highest value first:

1. **Tabs own their filters.** Tab links carry only `view`; Reset clears only that tab; drop the no-op player chips from Turn order. *(Fixes #2, #5, #9; small; no new UI.)*
2. **Compare: you first, head-to-head as the star.** Separate `with` param; opens on your column and "Who do you want to compare yourself to?"; columns in click order; ✕ to remove; the big head-to-head card on top; only Games, Wins, Win % below (cut pod, seat and deck rows); only the picker visible, other filters under More filters. *(Fixes #3, #4.)*
3. **Turn order study.** `seatTest` (chi-square + binomial) with tests; seat bars with fair-share line; verdict sentences; "Whose games" switch (Everyone / Just mine / player). Default Everyone.
4. **Win % with sample size.** `wilson()`; whisker on bars; Min games filter (default 5) on Players/Decks; small-sample rows folded.
5. **Decks scope switch and sorting.** Mine / player / Everyone (default Mine), sort chips on phones, colors/retired under More filters.
6. **Basic / More filters pass** across all tabs, with the "on" badge and the sessionStorage memory per tab.
7. **Chart kit** (`components/charts/`): BigNumbers, BarRows, MonthBars ported from the Review CSS, used on Players.
8. **Trends:** rolling win % sparkline on Players, seat-1 trend on Turn order.
9. **Head-to-head heatmap** on Players (and folded under Compare with 3+ people).
10. **Decks charts:** scatter and color bar rows; bracket panel.
11. *(Optional, needs Henry's yes)* "vs fair share" column (see 5.1).

Steps 1–3 are about a day's work together and cover all four of Henry's specific requests except Decks (step 5).

---

## 8. Questions for Henry

1. Build order: start with **1–3** (filters, Compare, Turn order study)?
2. Show **"vs fair share"** (wins ÷ expected wins for the pod sizes played) on Players? (Compare stays basic, as you asked.) The Review left fair-share talk out; this is the stats page, where it's the fairest single number.
3. Default **minimum games** on the leaderboard: 5? (Players under it fold into one line rather than disappear.)
4. Decks tab default scope: **Mine** (recommended) or Everyone?
