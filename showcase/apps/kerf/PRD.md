# Kerf — PRD

A cut-list planner for anything sold in lengths: timber, dowel, pipe, aluminium
bar, curtain track. You say which pieces you need, which lengths the yard sells
and at what price, what is already lying in the shed, and how thick your saw
blade is. Kerf tells you what to buy and where to cut every board, and then
proves it: next to the plan's price it prints the lowest price **any** plan could
possibly have. When the two are equal, the plan is the cheapest there is.

## 1. Research: what exists and what is missing

Surveyed December 2026, from memory of the field (no web search in this
session): CutList Optimizer (cutlistoptimizer.com, 1D and 2D, freemium,
account for saves), OptiCutter and "1D cut list" calculators, OpenCutList (a
SketchUp extension), Sawmill-style lumber calculators on DIY sites, and
spreadsheets that hand-place first-fit. The literature: Gilmore & Gomory
(1961, 1963) column generation for cutting stock; Chvátal, *Linear
Programming* (1983), ch. 13, with the paper-roll example used below; the
integer round-up property of cutting stock (Scheithauer & Terno).

| Gap | Why it matters | Kerf's answer |
|---|---|---|
| Calculators minimise boards, not money | Yards price 2.4 m, 3.0 m and 4.8 m boards differently per metre, so the fewest boards is often not the cheapest bill | Each length has its own price; Kerf minimises the bill |
| The offcuts in the shed are ignored | Most projects start from a pile of leftovers | A **shed** list of boards you already own, used first because they cost nothing, limited to the number you have |
| "Optimised" is asserted, never shown | You can't tell whether the tool did well or quit early | A **lower bound** from the linear-programming relaxation, solved by column generation, printed beside the price. Equal means proven cheapest; otherwise the gap is stated |
| Kerf is often a fudge or absent | Six cuts in a board lose ~20 mm to a 3.2 mm blade; ignore it and the last piece comes up short | Exact kerf model: n pieces in a board need n − 1 kerfs if they fill it, and an end trim per board end |
| Imperial users get decimals | Nobody's tape says 23.4375 | Inches parsed and printed as feet, inches and fractions to 1/32″ |
| Accounts and servers | A shopping list is nobody's business | Static page, works offline, the whole job lives in a share link |

## 2. Users and jobs

- **Weekend builder** at the yard on a phone: "what do I put on the trolley?"
- **Maker in the shop**: "which board do I cut first, and where?" Printable cut
  sheet, boards drawn to scale with every mark.
- **Sceptic**: "is this really the best?" The bound and a one-paragraph proof.

## 3. Scope

### Must have
1. Units: millimetres or inches (with feet and fractions). Changing units
   converts every field.
2. **Pieces you need**: rows of length, quantity, optional label. Up to 40 rows.
3. **At the yard**: rows of length and price each. Prices optional: if all are
   blank, Kerf minimises length bought instead of money.
4. **In the shed**: rows of length and how many you have. Free, limited.
5. **Saw**: kerf (blade width), trim per board end, keep offcuts at least this long.
6. **Solve** live on every edit (debounced): the plan, the bound, and the usual
   first-fit plan for comparison.
7. **Result**: a sentence of what to buy and the total; the proof line; the
   **board rack** (every distinct board drawn to a common scale, identical boards
   grouped with a count); a cut table in cutting order with offcuts marked keep
   or waste.
8. Share link (state in the URL hash), print stylesheet, light and dark, phone.
9. Examples: bookshelf (mm), raised garden bed (in), Chvátal's paper rolls.
10. Errors that say how to fix them (piece longer than every board, etc.).

### Won't do
- 2D sheet cutting (plywood). Different problem; out of scope.
- Grain direction, defects, or cut-order optimisation for a specific saw.
- Accounts or a server.

## 4. Algorithms

Lengths become integers (0.1 mm or 1/32″). Kerf is folded in exactly: each piece
counts as ℓ + k and each board as L − 2t + k, so a board's pieces fit iff
Σℓ + (n − 1)k ≤ L − 2t.

- **Lower bound (column generation).** Master LP: minimise Σ c_s x_p over
  patterns p, with Σ a_ip x_p ≥ d_i for each piece type and Σ x_p ≤ u_s for
  each limited (shed) length. Solved by a dense two-phase simplex (Bland's rule)
  written from scratch; duals priced by a bounded-knapsack branch-and-bound for
  each stock length; repeat until no pattern has negative reduced cost. A big-M
  dummy column per piece keeps the LP feasible from the start. With integer
  prices, the bound is rounded up to the next multiple of the prices' GCD.
- **Exact search** (small jobs): memoised recursion over the vector of remaining
  demand (and shed boards used). The longest remaining piece must sit in some
  board, and that board can be taken maximal, so only maximal patterns that
  contain it are tried. Budgeted; abandoned when the state space is too large.
- **Large jobs**: round the LP down, finish the residual exactly or greedily
  with dual prices, run first-fit-decreasing on each length, keep the cheapest,
  then repair: free the pieces of the 2–8 most wasteful boards and re-solve them
  exactly.
- **Ties**: equal cost prefers less length bought, then fewer boards.
- **Baseline**: first-fit-decreasing into a single yard length (the best one),
  which is what most people do by hand.

## 5. Quality bar (`scripts/bench.mjs`, plain node)

1. On 400 random small jobs (≤ 9 pieces, 1–3 yard lengths, optional shed, kerf,
   trim), the plan's cost equals an independent brute force over all set
   partitions of the pieces.
2. The bound never exceeds the brute-force optimum; when the plan is labelled
   "proven cheapest", it equals the bound.
3. Every board in every plan passes a physical replay: pieces laid end to end
   with a kerf between them, starting after the trim, end before the far trim.
   Every piece appears exactly once. Shed boards never exceed their count.
4. Known answer: Chvátal's paper-roll example (rolls of 100; 97 × 45, 610 × 36,
   395 × 31, 211 × 14) has LP value 452.25; Kerf must find 453 rolls and prove it.
5. Planted instances: 60 jobs built from triplets that fill a board exactly, so
   the optimum is known; report how often Kerf hits it and how often FFD does.
6. Unit parsing and formatting round-trip (mm and inch fractions); share links
   round-trip.
7. 200 medium jobs each solve in under 400 ms.

## 6. Design

### Mode and world
**Operate.** A tool you complete a task with, often on a phone at the timber
yard. The world is the **timber yard and the sawhorse**: racks of boards seen
end-on and side-on, lumber-pack stencilling, a carpenter's pencil mark and a
tick on the board, the blue chalk line snapped across a sheet, the yellow blade
of a tape measure, sawdust.

### Token plan

| Name | Hex (light) | Hex (dark) | Role |
|---|---|---|---|
| Concrete | `#E6E9E4` | `#15191B` | Page: the shop floor, cool not cream |
| Graphite | `#1E262B` | `#E3E8EA` | Text and pencil marks; never #111 |
| Pine | `#DDB97C` | `#B48D55` | Board faces only. Warmth lives in the material, not the page |
| Chalk blue | `#1F5BC8` | `#86A9FF` | Actions, focus, and cut lines on the boards |
| Tape yellow | `#F2C230` | `#DDB12A` | The tape-measure ruler above the rack, nothing else |

Derived: sheet `#F6F7F4` / `#1C2225`, rules, a muted graphite. Waste is shown by
diagonal hatching (pattern, not colour); kept offcuts by a pencil "keep" label.

**Type.** *Big Shoulders Stencil Display*: the lettering sprayed on lumber packs.
Used only for the wordmark, the total and the board-count numerals on the rack,
in mixed case. *Instrument Sans* (variable, width 75–100) for everything else;
condensed width for the pencil labels written on the boards; tabular figures for
every length and price.

### Wireframe (desktop)

```
+--------------------------------------------------------------------------+
| Kerf  Cut lists for timber, pipe and bar        [mm|in] [Copy link] [◐]  |
+---------------------------+----------------------------------------------+
| Pieces you need           |  Buy 3 × 2.4 m and 1 × 3.0 m.     $41.70     |
|  length  qty  label   ×   |  No plan can cost less than $41.70.          |
|  ...           + Add      |  ┌ tape ruler 0 ── 1 m ── 2 m ── 3 m ──────┐ |
| At the yard               |  ×3 [ piece | piece | piece |  ░ waste ]   |
|  length  price        ×   |  ×1 [ piece | piece  |  keep 612 ]         |
| In the shed               |  ...                                         |
|  length  have         ×   |  The usual way: first-fit … $47.10           |
| Saw: kerf  trim  keep ≥   |  Cut table (board, cuts in order, offcut)    |
| Examples ▾                |  How the bound works                         |
+---------------------------+----------------------------------------------+
```
Phone: one column, result first under a sticky summary? No: inputs first,
the summary sentence repeated as a link to the result.

### The one bold element
**The board rack**: every distinct board drawn to one common scale as a pine
board with grain, the pieces pencil-labelled on its face, chalk-blue saw kerfs
cut through it at true width (exaggerated to a minimum visible width), the
offcut hatched or marked keep, and a large stencilled "×3" beside each group.
A tape-measure ruler runs above it. Everything else on the page stays quiet.

### Motion
One response to an action: when a new plan arrives, boards that changed slide in
from the left by 12 px and fade in (220 ms ease-out, 25 ms stagger, max 8). The
total counts to its new value. Both off under `prefers-reduced-motion`.

### Revisions after the calibration list
- First sketch had a warm pine-paper background with a serif display. That is
  calibration #1 (cream + serif) in disguise. Moved the warmth into the boards
  only; the page is cool concrete.
- Sketched the lengths on the boards in a monospace "shop ticket" face: that is
  #5 (monospace for small data labels). Replaced with condensed Instrument Sans,
  tabular figures.
- Section headings were going to be all-caps stencil eyebrows like pack labels:
  #5 again. Stencil is reserved for three things and is mixed case; headings are
  sentence-case Instrument Sans.
- Inputs were three rounded cards with shadows (#4). Now one sheet divided by
  rules; the only rounded, raised things are the boards themselves.
- Meta lines like "4 boards · 2 offcuts · 3.2 mm kerf" rewritten as sentences.
