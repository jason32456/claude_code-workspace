# Limner

Turn a photo into a paint-by-numbers kit, mixed from the paints you own. Drop
in a picture and Limner makes a numbered template you can print and paint. It
also works out a recipe for every numbered colour from the tubes in your paint
box ("14 white, 1 burnt sienna"), says how close that mix gets, and says how
many millilitres you need for the canvas size you chose. A Paint view lets you
fill the regions on screen before you print.

| Colour | Template |
|:---:|:---:|
| ![Dusk over the hills, coloured](screenshots/dusk.png) | ![The printed template](screenshots/template.png) |
| **Paint it** (zoomed, pot 5 held) | **Paint as mixed**, with the pots |
| ![Paint mode](screenshots/paint.png) | ![Mixed palette and pot strip](screenshots/mixed.png) |
| **Picking a pot shows where it goes** | **Dark** |
| ![Pot 3 picked out](screenshots/pears-pot.png) | ![Dark mode](screenshots/dark.png) |

![Phone](screenshots/phone.png)

## Run it

```bash
cd showcase/apps/limner
python3 -m http.server 8080
# open http://localhost:8080
```

No build step and no dependencies. It runs offline, and the photo never leaves
the browser. Sample scenes are drawn with canvas gradients, so the project
ships no photographs. `?demo=pears&view=template` opens a sample in a given
view.

## What it does

1. **Crop and shrink.** The photo is cropped from the middle to the canvas
   proportions (A4, 30 × 40, 40 × 50, 50 × 70 cm or custom, turned to match
   the photo) and shrunk to 560 px on the long side.
2. **Choose colours.** Two passes of a 3 × 3 bilateral filter in OKLab remove
   texture but keep edges. Then k-means++ runs on a histogram of quantised
   colours weighted by pixel count, so each iteration costs bins × k, not
   pixels × k.
3. **Make paintable regions.** Connected components are found, a 3 × 3
   majority filter removes speckle, and every region smaller than the
   *Smallest region* setting is given to the neighbour nearest in colour,
   smallest first, using union-find over a region adjacency graph. A second
   pass uses a chessboard distance transform to find regions too thin to hold
   a printed numeral (2.6 mm at your canvas size) and merges them the same
   way.
4. **Outlines.** Boundary edges on the pixel-corner lattice are chained between
   junctions and smoothed with Chaikin corner cutting, with the ends pinned. Two
   neighbours therefore always share exactly one line. The fill is upscaled 3×
   by taking, for each output pixel, the region with the most bilinear weight,
   so its edges are diagonal rather than stepped and sit under the outlines.
5. **Numbers** go at each region's pole of inaccessibility on the raster, and
   are sized to the space there.
6. **Recipes.** Each tube is modelled by its colour and a tinting strength.
   Mixing is single-constant Kubelka–Munk per RGB channel
   (K/S = (1 − R)² / 2R, averaged by parts × strength). Limner tries every
   single tube, every pair and every triple in whole parts up to 20 (about
   250 000 mixes per colour) and scores each by its OKLab distance, plus a
   small charge for each extra tube and part. Results are graded *close*
   (ΔE < 0.03), *near enough* (< 0.07) or *can't quite mix*.
7. **Paint as mixed** snaps the palette to the recipes *before* regions are
   built. Numbers whose recipes are identical become one, and the preview shows
   the colours you will actually get.
8. **Paint quantity**: area share × canvas area × coverage (1.2 ml per 100 cm²
   for two thin acrylic coats by default, editable), split across the tubes by
   parts in the printed key.

Exports: a true-size vector SVG template (width and height in mm), a colour
PNG at 3× working size, and a print layout with the template on page one and
the colour key with per-tube millilitres on page two.

### Key parameters

| Setting | Range | Effect |
|---|---|---|
| Colours | 4–30 | k for k-means; numbers can end up fewer after merging |
| Smallest region | about 4–17 mm across | minimum area on the real canvas, 20–300 mm² on a log scale |
| Outline smoothing | none to strong | 0–3 rounds of Chaikin |
| Canvas | presets or custom | sets the crop, the minimum region size in pixels and the minimum numeral size |
| Paint box | 14 tubes, plus your own | what recipes may use |

## Checks

```bash
node scripts/bench.mjs      # pipeline invariants on 12 random images × 2 modes, and the mixing model
python3 -m http.server 8094 &
NODE_PATH=$(npm root -g) node scripts/harden.mjs   # no tubes, slider extremes, 3000×4000 photo, a text file, exports
NODE_PATH=$(npm root -g) node scripts/screens.mjs  # the screenshots above
```

The bench checks the following on every image. Every region is a maximal
connected component, at least the minimum area, and wide enough for its
label, and its label sits inside it. Shares sum to 1. Colours are numbered by
area. The traced outline length equals the number of boundary pixel edges,
which shows each edge is drawn exactly once. In mixed mode every palette
colour is exactly its recipe. For the mixing model, each tube reproduces
itself and finds itself as its own best recipe, more white is always lighter,
and lemon plus ultramarine comes out green.

## Limits, stated plainly

- The mixing model is not spectral. It knows nothing of a particular brand,
  and tinting strengths are rough. Mix a dab and compare it with the lid first.
- The template prints fitted to one page. The SVG is at true size, so take it
  to a print shop, or tile it, for a big canvas.
- Images are not saved. Settings and your paint box are remembered in
  localStorage when it is available.

## Design

- **Mode:** Operate, with Paint as a small Experience.
- **Direction:** the paint-by-numbers kit itself. A primed board printed in the
  washed blue-grey that kits use so paint covers it, a fold-out key, and a
  linen shelf of numbered pots with coloured lids.
- **Bold element:** the board, drawn as the object you will paint, with a linen
  edge and a soft shadow. Apart from the pots, it is the only colour on the
  page. Everything else is graphite on a cool gesso ground.
- **Type:** Atkinson Hyperlegible Next (variable, vendored, OFL). It was drawn
  for low-vision legibility, and the hardest reading job here is a 2.6 mm
  numeral on a board under a lamp. One family, with weight carrying the
  hierarchy.
- **Colour:** Gesso `#EDEFEA`, Graphite `#23272D`, Kit blue `#7D98B9`,
  Prussian `#1C3F73` for actions and the active view, Lid yellow `#F0B323` for
  selection and focus, Linen `#D7D2C5`. In dark mode the room goes dark but the
  board stays primed white, as a real board would.
- **Motion:** a filled region fades in over 220 ms, a wrong-number click
  shakes the held pot, the view switch crossfades, and processing shows a
  determinate progress line. All of it is off under reduced motion.
- **Revised against the calibration list:** the first idea was a warm paper
  ground with a terracotta accent, so the ground became a cool primed grey.
  Pots drawn as identical cards became one continuous shelf. A planned
  monospace for the recipe figures became Atkinson's tabular numerals.
