# Limner — PRD

A paint-by-numbers maker. Drop in a photo. Limner turns it into a numbered
template you can print and paint, and works out how to **mix every numbered
colour from the tubes you already own**, with the amount of each tube to
squeeze out for the size of canvas you are painting.

(A *limner* was a painter of likenesses, usually untrained and travelling. That
is roughly who paint-by-numbers is for.)

## 1. Research: what exists and what is missing

Surveyed December 2026: drake7707's open-source *paintbynumbersgenerator* (MIT,
k-means plus facet reduction, SVG output), *strokemap* on PyPI (merges small
regions into their dominant neighbour, PDF output), madegooddesigns.com's
generator (k-means in OKLab, merges regions too small or too thin for a
number), artincontext.org's generator, and the commercial custom-kit shops that
post you a printed canvas and a set of numbered pots.

| Gap | Why it matters | Limner's answer |
|---|---|---|
| Every generator assumes you have exactly its colours | Commercial kits post you the pots. If you print a free template, you get a palette of 24 hex codes and no way to make them | A **paint box**: tick the tubes you own (or add your own). Each numbered colour gets a **recipe in parts** (“2 white, 1 ultramarine, a touch of burnt umber”), found by searching mixes of up to three tubes under a pigment-mixing model |
| Hex colours you can't mix silently ruin the painting | The template looks right on screen and wrong on the canvas | Each recipe shows the **mixing error** as a swatch pair and a grade. *Paint as mixed* re-renders the preview with the colours you will actually get, and merges numbers whose mixes come out the same |
| Nobody tells you how much paint | You run out of number 7 halfway across the sky | Each colour's share of the area times canvas size times coverage gives **millilitres per colour, then per tube** |
| Regions too small to paint or number | A template with a thousand specks is unpaintable | Facets under a minimum area, or too thin to hold a printed number at the chosen size, are merged into the most similar neighbour, smallest first, until none are left |
| You can't try it before printing | Printing to find out is slow | **Paint mode**: pick a pot and fill regions on screen; wrong-number clicks are refused, and a progress count tracks what's done |

## 2. Users and jobs

- **Hobby painter**: wants a template from a holiday photo or a pet and has a
  beginner box of 10–12 acrylic tubes.
- **Parent or teacher**: wants a simple template (8 colours, big regions) for a
  child, printed on A4.
- **Curious**: wants to play with the slider and see a photo become a kit.

## 3. Scope

### Must have
1. **Image in**: open a file, drag and drop, or paste. Two built-in demo scenes
   (a procedurally drawn landscape at dusk and a fruit still life) so the page
   is never empty.
2. **Settings**: number of colours (4–30), detail (minimum region size, as
   share of the image), smoothing of the outlines, and the canvas size in cm
   (or inches) with presets (A4, 30×40, 40×50, 50×70).
3. **Pipeline** in a Web Worker: downscale to ≤ 520 px on the long side, mild
   edge-preserving blur, k-means++ in OKLab, label map, connected components,
   facet reduction (area, then thinness), distance transform, label points.
4. **Paint box**: 12 common artist's tubes on by default, each switchable,
   plus custom tubes by colour picker. Recipes of 1–3 tubes in whole parts up
   to 12, scored by ΔE in OKLab.
5. **Views**: *Colour* (the filled preview), *Template* (outlines + numbers as
   printed), *Paint* (interactive fill), and a *compare* toggle showing the
   original photo.
6. **Pots strip**: each numbered colour with swatch, recipe as a bar of tube
   parts, mixing error, share of the area and ml.
7. **Export**: template SVG (vector outlines and numbers), colour PNG, and a
   print layout (template page + colour key page with recipes) via
   `window.print()`.
8. Light and dark themes, phone layout, keyboard-reachable controls, settings
   remembered in localStorage (images are not stored).

### Won't do
- Server, accounts, uploads. The photo never leaves the browser.
- Spectral pigment data. The mixing model is a three-band Kubelka–Munk
  approximation with a tinting strength per tube, and the page says that a
  real tube will differ. Test a swatch first.

## 4. Algorithms

- **Colour space**: sRGB → linear → OKLab (Ottosson 2020). Distances in OKLab.
- **Quantise**: k-means++ seeding on a sample, Lloyd iterations on a
  histogram of 5-bit-per-channel colour bins (≤ 32 768 bins) weighted by count,
  so iterations cost bins × k not pixels × k.
- **Facets**: 4-connected flood fill. Reduction loop: take facets smaller than
  the minimum area, smallest first; give each to the neighbour whose colour is
  nearest in OKLab, weighting by shared border length to break ties. Then a
  thinness pass: a facet whose largest inscribed square (chessboard distance
  transform) cannot hold the smallest printed label is merged the same way.
- **Outlines**: boundary edges between pixels of different facets, on the pixel
  corner lattice. Chained into polylines between junctions (vertices of degree
  ≠ 2) and smoothed with Chaikin corner cutting, keeping junction ends fixed so
  neighbours share exactly the same line.
- **Labels**: the pixel of greatest distance from the facet edge (a raster pole
  of inaccessibility); font size from that distance, clamped.
- **Mixing**: per channel, reflectance R → K/S = (1 − R)² / 2R; a mix is the
  strength-weighted mean of K/S, inverted back to R. Exhaustive search over
  singles, pairs and triples of enabled tubes with whole parts summing to ≤ 20.
- **Paint quantity**: area share × canvas area × coverage (ml/cm², default
  0.012 for two thin acrylic coats, editable), split across tubes by parts.

## 5. Design

**Mode**: Operate (a tool), with the Paint view as a small Experience.

**Subject's world**: the paint-by-numbers kit itself. A primed board printed
with pale blue outlines and tiny numerals, a strip of numbered pots with
coloured lids, a fold-out key, a tube box. Kits print their lines in a washed
blue-grey so paint covers them; that blue is the page's line colour.

**Palette**
| Name | Hex | Role |
|---|---|---|
| Gesso | `#EDEFEA` | page ground: cool primed board, not cream |
| Graphite | `#23272D` | text and ink |
| Kit blue | `#7D98B9` | template outlines, rules, quiet borders |
| Prussian | `#1C3F73` | primary action, active view |
| Lid yellow | `#F0B323` | selection: the chosen pot, focus ring |
| Linen | `#D7D2C5` | board edge and the pot strip shelf |

Dark (studio at night): ground `#15181D`, panel `#1E232A`, text `#E4E7EB`,
lines `#91A9C8`, Prussian lifts to `#7FA4E0`, Lid yellow stays.

**Type**: Atkinson Hyperlegible Next (variable, vendored). It was drawn for
low-vision legibility, and the job of this page's type is a 7 pt numeral on a
printed board that has to be read under a lamp with paint on your hands. The
1, 7, 4 and 9 are designed not to be confused. One family; weight carries the
hierarchy (300 for body notes, 450 for body, 700 for numbers and the name).

**Wireframe (desktop 1440)**

```
┌───────────────────────────────────────────────────────────────────────┐
│ Limner                       [Colour|Template|Paint]  [Open] [Print]  │
├───────────────────────────────────────────────┬───────────────────────┤
│                                               │ Colours  ──●── 14     │
│            THE BOARD                          │ Detail   ──●──        │
│   (canvas with linen edge, the template       │ Smooth   ──●──        │
│    drawn at size, numbers in kit blue)        │ Canvas  40 × 50 cm    │
│                                               │ Paint box             │
│                                               │ [■ white][■ black]... │
│                                               │ ☐ Paint as mixed      │
├───────────────────────────────────────────────┴───────────────────────┤
│ ① ② ③ ④ ⑤ ⑥ …  the pot strip: lid colour, number, recipe bar, ml       │
└───────────────────────────────────────────────────────────────────────┘
```
Phone: board first, the view switch under it, pots strip as a horizontal
scroller, settings below.

**The bold element**: the board. It is drawn as the object you will paint,
with a linen edge and a soft shadow, and the pots below it are the only other
colour on the page. Everything else is quiet graphite on gesso.

**Calibration check, and what I revised**
- First instinct was a warm off-white “paper” ground with a terracotta accent,
  because painting reads as warm and craft. That is calibration item 1, so the
  ground became a cool primed-board grey and the accent became kit blue plus
  a lid yellow taken from the pots.
- I had drawn the pots as identical rounded cards (item 4). They are now a
  shelf: one continuous linen strip with circular lids, so nothing on the page
  is a card.
- I'd planned monospace for the recipe parts (item 5). It uses Atkinson's
  tabular figures instead.
- No all-caps eyebrows, no middle-dot meta, no arrows on buttons.

**Motion**: view switch crossfades (200 ms); in Paint, a filled region fades
in (220 ms) and a wrong-number click gives the pot a short shake; the
processing state shows a determinate progress line. All of it is off under
reduced motion.

## 6. Acceptance
- A 4000 × 3000 photo processes in under 3 s on a laptop.
- No facet smaller than the minimum area, and every facet gets a number.
- Adjacent facets share outlines exactly (no double lines in the SVG).
- Headless check: pipeline invariants on the demos and on random images;
  mixing model reproduces its own tubes at ΔE 0 and orders lightness sensibly
  with white.
