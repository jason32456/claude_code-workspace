# Billet

**Split the rent for rooms that aren't equal, so that nobody would rather swap.**
Each housemate spreads the whole rent across the rooms by what each room is
worth to them. Billet gives out the rooms to make that total as large as
possible (Hungarian algorithm), then solves a linear programme for the prices
that are envy-free and leave the worst-off person as well off as possible. The
swap table shows it: every cell is what that person would gain by taking
someone else's room at its price, and none is above zero. Harmony mode needs no
numbers. It is Francis Su's Sperner's-lemma method for three people, played by
passing a phone around a triangle of prices.

| The split, with the swap table and the usual rules side by side | Harmony mode, answered from the bids on a 16-step triangle |
|:---:|:---:|
| ![Split](screenshots/split.png) | ![Harmony](screenshots/harmony-sim.png) |

| Pass the phone: one question at a time | Splitting by floor area leaves envy | Dark | Phone |
|:---:|:---:|:---:|:---:|
| ![Ask](screenshots/harmony-ask.png) | ![Area](screenshots/compare-area.png) | ![Dark](screenshots/dark.png) | ![Phone](screenshots/phone.png) |

## Run it

```bash
cd showcase/apps/billet
python3 -m http.server 8080
# open http://localhost:8080
```

No build step. The one dependency is the Archivo variable font (OFL), vendored
in `vendor/` so the page works offline. The first run opens a four-room demo house.
`?demo=3&view=harmony` opens the three-room house in Harmony mode, and adding
`&sim=1&n=16` answers from the bids on a 16-step triangle.

## How to use it

1. **The house.** Total rent, a currency symbol, the rooms (names and optional
   floor area). "+ Room and person" adds one of each, from 2 up to 8.
2. **Bids.** Each row is one person and must add up to the rent; rows that don't
   are scaled to fit, and the chip says so. The outlined cell is the room each
   person gets.
3. **The split.** Each person's room, price, what the room is worth to them and
   their surplus. The worst-off person is marked. Tick **No negative prices** to
   stop a room from paying its tenant; if no envy-free split exists without
   that, Billet says so and allows it.
4. **Would anyone swap?** The envy matrix. **Against the usual rules** compares
   equal split and split-by-area, each with the best room assignment at its
   prices.
5. **Harmony.** Pick a fineness, then pass the phone: each question shows one
   person three prices and asks which room they'd take. Other people's answers
   stay hidden until a cell is found. "Answer from the bids" plays it
   automatically and compares the result with the bid solver.
6. **Copy link** puts the whole house in the URL; **Copy summary** writes a
   plain-text result for a group chat. Nothing leaves the browser.

## Design

The page is a drawing sheet, not a dashboard. The result is drawn as a floor
plan: the house is split recursively into rooms of the right areas, with a heavy
outer wall, partition walls, a door swing on an interior wall, each tenant's
hatch and the price lettered inside. A drafting title block under it holds the
rent, the worst-off person, whether anyone would swap, and the rule used. Red is
reserved for redline: it only ever marks envy. One typeface, Archivo, is used
across its width axis: expanded and heavy for the wordmark and prices, condensed
for drawing labels. Harmony tells rooms apart by shape (square, circle, triangle)
and people by ring colour, so neither relies on colour alone. The only motion is
in response to an action: prices count to their new value and a new answer pops
onto the triangle, both off under `prefers-reduced-motion`.

## How it works

| Step | Method | File |
|---|---|---|
| Assignment | Kuhn–Munkres with potentials, O(n³), on negated values | `src/hungarian.js` |
| Prices | maximise t s.t. vᵢ(own) − p(own) ≥ t, no envy for every pair, Σp = rent, optionally p ≥ 0. The maximin rule of Gal, Mash, Procaccia & Zick (2016) | `src/solve.js` |
| LP solver | Dense two-phase simplex with Bland tie-breaking, written from scratch | `src/simplex.js` |
| Rounding | Floor to cents, leftover cents by largest remainder, envy re-checked | `src/solve.js` |
| Harmony | Barycentric grid, vertex (i, j) owned by person (i + 2j) mod 3, free-room rule on the edges, door-following from an odd door class on the boundary | `src/harmony.js` |
| Share link | JSON → base64url in the hash, validated on load | `src/share.js` |

A welfare-maximising assignment always admits envy-free prices (Svensson 1983;
Alkan, Demange & Gale 1991), so the LP is always feasible without the
non-negative option.

## What the bench found

`node scripts/bench.mjs` (Node 18+, no dependencies):

```
PASS  Hungarian equals brute force (500 instances, n = 2–7)  — 0 mismatches
PASS  LP prices are envy-free (200 instances, n = 2–8)  — 0 failures
PASS  LP prices sum to the rent  — 0 failures
PASS  No envy-free random walk beats the maximin surplus  — 0 beaten, worst gap 0.00e+0
PASS  Rounded prices sum to the rent to the cent (300 houses)  — 0 failures
PASS  Rounded prices keep envy at or below 1 cent  — worst envy 0.0098
PASS  With "no negative prices" every price is ≥ 0 (or the fallback is reported)  — 4 reported fallbacks
PASS  Harmony always ends on a fully labelled triangle (150 tenants × 5 meshes)  — 0 failed walks, 0 not fully labelled
PASS  Harmony envy (when the free-room rule holds) shrinks with the mesh and stays under 2R/N  — N=2: median envy 712.3, max 1047.0, 3.0 questions, free-room rule broken in 74/150; N=4: median envy 287.5, max 524.6, 5.2 questions, free-room rule broken in 38/150; N=8: median envy 75.8, max 262.2, 9.6 questions, free-room rule broken in 24/150; N=16: median envy 0.0, max 131.1, 18.4 questions, free-room rule broken in 15/150; N=32: median envy 0.0, max 65.3, 36.7 questions, free-room rule broken in 10/150
PASS  Share link round-trips

10/10 passed
```

Harmony mode needs the **free-room rule**: anyone offered a free room takes it,
so Billet answers the questions on the triangle's edges without asking. That is
Su's assumption, and the NYT calculator makes it too. Simulated tenants with
quasi-linear bids often break it. Someone who values the Attic at $1,750 would
rather pay $650 for it than take the Back room free. The first bench run showed
a worst-case envy of $1,348 that did not shrink with the mesh. Every one of
those cases was a final cell resting on an edge answer the tenant would not
have given. The bench now counts those separately, from 74/150 at a 2-step
triangle down to 10/150 at 32 steps. When the rule holds, the worst envy is
within R/N, the price step of the mesh. In simulate mode the page checks the
final cell and says when this happened, pointing back to the bid solver.

Neither mode is strategy-proof. No envy-free rent rule can be.

## Files

```
index.html, style.css     the page
src/app.js                UI: house editor, bids grid, plan sheet, Harmony triangle
src/plan.js               floor-plan layout by recursive area bisection
vendor/archivo.woff2      Archivo variable font (OFL, see vendor/archivo-OFL.txt)
src/hungarian.js          assignment
src/simplex.js            LP solver
src/solve.js              prices, rounding, envy, baselines
src/harmony.js            Su's method
src/share.js              URL state
scripts/bench.mjs         headless checks
scripts/screens.mjs       screenshots (Playwright)
PRD.md                    the plan this was built from
```

## Deploy

Static. As its own Vercel project set **Root Directory** to
`showcase/apps/billet` with Framework Preset **Other** and no build command. To
verify a deploy, open `/?demo=3&view=harmony&sim=1&n=8`: it should finish with
"Harmony found a split".
