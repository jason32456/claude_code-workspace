# Kerf

**Cut lists for timber, pipe and bar, with proof that nothing is cheaper.** Say
which pieces you need, which lengths the yard sells and at what price, what is
already in the shed, and how thick the saw blade is. Kerf says what to buy and
where to cut every board, drawn to scale. Beside the price it prints the lowest
price *any* plan could have, from the linear-programming relaxation solved by
column generation. When the two match, the plan is the cheapest there is. When
they don't, Kerf says how far apart they are and doesn't claim more.

| A bookshelf in metric: two shop prices, one offcut from the shed | A raised bed in feet and inches, with an offcut worth keeping |
|:---:|:---:|
| ![Bookshelf](screenshots/bookshelf.png) | ![Garden bed](screenshots/garden-bed.png) |

| Chvátal’s paper rolls: 1,313 pieces, 453 rolls, proven | The cut list as a table | Dark | Phone |
|:---:|:---:|:---:|:---:|
| ![Rolls](screenshots/rolls.png) | ![Table](screenshots/table.png) | ![Dark](screenshots/dark.png) | ![Phone](screenshots/phone-plan.png) |

## Run it

```bash
cd showcase/apps/kerf
python3 -m http.server 8080
# open http://localhost:8080
```

No build step and no dependencies. Two OFL fonts are vendored in `vendor/`, so
the page works offline. `?example=bed` and `?example=rolls` open the other
examples; any job you make lives in the URL hash.

## How to use it

1. **Units.** Millimetres, or inches. Inches accept `23 1/2`, `23-1/2"`,
   `7' 11 1/2` and `8ft`, and print fractions to 1/32″. Switching converts every field.
2. **Pieces you need.** Length, how many, and an optional label that gets
   pencilled onto the board.
3. **At the yard.** The lengths on sale and the price of each. Leave every
   price empty and Kerf minimises the length you buy instead.
4. **In the shed.** Boards you already own and how many. They cost nothing, so
   they are used first, never more of them than you have.
5. **The saw.** Blade width, trim lost at each board end, and the shortest
   offcut worth keeping. Kerfs are drawn on the boards at their true width.
6. **Read the plan.** The total and what to buy; the proof line; the rack of
   boards, identical ones stacked with a count; what goes to waste; what the
   usual “buy one length and cut the longest first” approach would cost; and the
   cut list as a table. **Copy link** shares the job, **Print** gives a shop sheet.

## How it works

| Step | Method | File |
|---|---|---|
| Kerf and trim | Exact: a piece counts as ℓ + k and a board as L − 2t + k, so n pieces fit iff Σℓ + (n − 1)k ≤ L − 2t | `src/solve.js` |
| Lower bound | Gilmore–Gomory column generation: master LP over patterns, with a row per piece length (≥ demand) and per shed length (≤ count); new patterns priced by an exact bounded-knapsack branch-and-bound on the duals; warm-started from the last basis. Rounded up to the prices’ GCD | `src/solve.js` |
| LP solver | Dense two-phase simplex, Dantzig pricing with a switch to Bland’s rule, written from scratch | `src/simplex.js` |
| Exact plan | Memoised search over the vector of remaining pieces (and shed boards used). The longest remaining piece must be in some board, and that board can be filled until nothing wanted still fits, so only those patterns are tried. Time-budgeted | `src/solve.js` |
| Large jobs | Round the LP three ways and finish the remainder exactly or with a dual-priced greedy; FFD; move each board to the cheapest length it fits; then free the pieces of the most wasteful boards (and the worst board with random partners) and re-cut them exactly | `src/solve.js` |
| Ties | Equal price prefers less length bought, then fewer boards | `src/solve.js` |
| Baseline | First-fit decreasing into one yard length, the best one | `src/solve.js` |
| Share link | JSON, UTF-8, base64url in the hash; validated on load | `src/share.js` |

## What the bench found

`node scripts/bench.mjs` (Node 18+, no dependencies):

```
PASS  Plan cost equals brute force over all set partitions (400 jobs, ≤ 9 pieces, 15 impossible)  — 0 mismatches
PASS  The bound never exceeds the true optimum  — 0 above
PASS  "Proven cheapest" is never wrong  — 385 labelled proven, 0 wrong
PASS  Every board passes the physical replay (kerf, trim, counts, shed limits)  — 0 failures
PASS  Chvátal’s paper rolls: LP 452.25, plan 453 rolls, proven  — LP 452.2500, bound 453, plan 453 (lp-round), 10 columns, 3 ms
PASS  Planted triplets (60 jobs, 18–42 pieces, optimum known)  — Kerf optimal 59/60 (proven 59), worst +1 board; first-fit decreasing optimal 0/60; slowest 300 ms
PASS  Lengths parse and format both ways (mm and inch fractions, 2,000 round trips)  — 0 failures, 1/32″ and 0.1 mm resolution
PASS  Share link round-trips  — including non-ASCII labels; junk rejected
PASS  Medium jobs (200, 3–8 lengths, up to 80 pieces) solve in under 400 ms  — slowest 301 ms; proven cheapest 168/200; unproven gap median 1.3%, worst 6.7%; cheaper than one-length first-fit in 127, dearer in 0
PASS  Built-in examples plan without errors  — bookshelf: proven 1 ms; bed: proven 2 ms; rolls: proven 13 ms

10/10 passed
```

The brute force shares no code with the solver: it enumerates every set
partition of the individual pieces and gives each block its cheapest board
under the shed limits. The physical replay lays pieces end to end with a kerf
between them, inside the trims, on every board of every plan.

What it does not prove, honestly:

- **Not every plan is proven.** On the 200 medium jobs, 32 end with a gap
  between the plan and the bound (median 1.3%, worst 6.7%). Some of those plans
  may well be optimal: the LP bound is not always reachable with whole boards,
  and with several prices it often isn’t. The page then says “within X of the
  best” and nothing stronger.
- **Planted triplets are the hard case.** Pieces just over a quarter of a board,
  built so that every board holds exactly three, defeat first-fit every time
  (0/60). Kerf hits the known optimum on 59/60 and is one board over on the
  last. A 300-job run of the same generator missed 2.
- **The bench’s first runs** found the LP solved from scratch on every round of
  column generation took up to 1.3 s on the triplet jobs. Warm-starting the
  simplex from the previous basis brought that down to about 100 ms; running
  the cheap heuristics before the exact search, and skipping the search when
  they already meet the bound, did the rest.
- The solver runs on the main thread and is time-budgeted to about 300 ms; a
  2,000-piece job with 40 lengths took 440 ms.

## Design

**Mode:** Operate, often on a phone at the timber yard. **World:** the timber
yard and the sawhorse: board racks, stencilling on lumber packs, pencil ticks,
the blue chalk line, the yellow blade of a tape measure.

- **The bold element is the board rack.** Every distinct board is drawn to one
  common scale as pine with grain. Pieces are pencil-labelled on its face, saw
  kerfs are cut through it in chalk blue at true width (at least 1.5 px), waste is
  hatched and a kept offcut is outlined with “keep” written on it. A big
  stencilled count sits beside each stack, and a tape-measure ruler runs above.
  Everything else stays quiet.
- **Colour:** cool concrete page (#E6E9E4) and a sheet for the job; graphite
  text (#1E262B); pine (#DDB97C) only on the boards, so the warmth lives in the
  material and not the page; chalk blue (#1F5BC8) for anything you can act on
  and for the cuts; tape yellow (#F2C230) only for the ruler; crayon red only for
  mistakes in the job. Waste and keep are told apart by hatching and outline,
  not colour, and the proof line carries a check mark as well as words.
- **Type:** Big Shoulders Stencil Display, the lettering sprayed on lumber packs,
  for three things only: the wordmark, the total and the board counts, all in
  mixed case. Instrument Sans for everything else, condensed for the pencil
  labels on the boards, with tabular figures throughout.
- **Motion:** only in answer to an edit. Boards that are new in a plan slide in
  12 px and fade (220 ms, 25 ms stagger), and the total counts to its new price
  over 400 ms. Both are off under `prefers-reduced-motion`.
- **Revised against the calibration list:** a warm pine-paper page with a serif
  display (cream + serif) became cool concrete with pine only on the boards; a
  monospace “shop ticket” face for lengths became condensed Instrument Sans; all-caps
  stencil section labels became sentence case; three rounded input cards became
  one ruled sheet; meta strings joined with dots became sentences.

## Files

```
index.html, style.css     the page
src/app.js                UI: job editor, summary, errors, share, theme
src/rack.js               the board rack and ruler (SVG)
src/job.js                UI state → job in integer ticks, labels, grouping
src/solve.js              bound, exact search, heuristics, repair, baseline, layout
src/simplex.js            LP solver with warm start
src/units.js              mm and inch-fraction parsing and formatting
src/share.js              URL state
src/examples.js           the three examples
vendor/                   Big Shoulders Stencil Display and Instrument Sans (OFL)
scripts/bench.mjs         headless checks
scripts/screens.mjs       screenshots (Playwright), fails on console errors,
                          sideways scroll or stray "null" text
PRD.md                    the plan this was built from
```

## Deploy

Static. As its own Vercel project set **Root Directory** to
`showcase/apps/kerf` with Framework Preset **Other** and no build command. To
verify a deploy, open `/?example=rolls`: it should say “453 boards” and “Proven
cheapest”.
