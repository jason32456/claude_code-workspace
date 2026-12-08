# Adret

**Where the sun lands in your garden.** Draw the plot from above: the house, the
shed, the fences, the trees and the beds you are thinking of digging. Say how far
north or south you are and which way is north. Adret works out how many hours of
direct sun reach each 25 cm square of ground on the 21st of every month. It draws
the result as a contoured sun map, tells you which beds are full sun, part sun or
shade and what grows in them, and outlines the ground where a given plant would
get enough light. (*Adret* is the alpine word for the sunny side of a valley.)

| A north-facing London garden over the growing season | June at 4 pm sun time, with the shadows drawn |
|:---:|:---:|
| ![London](screenshots/london.png) | ![Shadows](screenshots/shadows.png) |

| Where tomatoes can go in Melbourne | Dark, in July | Phone | Phone, beds report |
|:---:|:---:|:---:|:---:|
| ![Tomatoes](screenshots/tomatoes.png) | ![Dark](screenshots/dark.png) | ![Phone](screenshots/phone.png) | ![Report](screenshots/phone-report.png) |

## Run it

```bash
cd showcase/apps/adret
python3 -m http.server 8080
# open http://localhost:8080
```

No build step and no dependencies. The two OFL fonts are vendored in `vendor/`, so
it works offline. The plan lives in the URL hash (Copy link) and in localStorage.
URL parameters for demos: `?example=london|melbourne|phoenix|blank`,
`&view=season|year|m0…m11`, `&plant=Tomatoes`, `&time=16` (shadows at that sun
time), `&probe=4.5,6` (read that spot).

## Using it

- **Draw**: Building (drag the footprint), Wall or fence (drag end to end), Tree
  (press on the trunk, drag to the canopy edge), Bed (drag). Keys V, B, W, T, G.
  Everything snaps to 25 cm.
- **Select** an object to edit it: sizes, height, rotation, and for trees the
  canopy radius, lowest branches, top, leaf habit and how much light the canopy
  blocks. Drag or arrow keys to move (Shift for 1 m), Delete to remove, Ctrl+Z
  and Ctrl+Shift+Z to undo and redo.
- **Month strip**: the map shows the growing season (Apr–Sep north, Oct–Mar
  south), a single month, or the whole year.
- **Shadows at**: drag the sun-time slider to see the shadows at that moment and
  where the sun is.
- **Click open ground** to see that spot's hours for every month.
- **Where can it grow?**: pick a plant; the ground with enough sun is outlined and
  the rest is faded.

## How it works

| File | What it does |
|---|---|
| `src/sun.js` | Declination from the NOAA fractional-year series, altitude and azimuth from the hour angle, sunrise and sunset, polar day and night, leaf seasons by hemisphere |
| `src/shadow.js` | Each object's shadow as an exact shape: a building is the convex hull of its footprint and the footprint moved h·cot(altitude) away from the sun; a wall is a parallelogram; an ellipsoid canopy casts an exact ellipse with semi-axes √(r² + c²cot²a) and r. Shapes are scan-converted row by row onto a 25 cm grid, multiplying each cell's light by (1 − block). Six-minute steps from sunrise to sunset, for the 21st of each month |
| `src/worker.js` | Runs the twelve months off the main thread |
| `src/contour.js` | Marching squares with saddle disambiguation, joined into polylines so each can carry a label |
| `src/plants.js` | 34 common plants with the sun they need (and a ceiling for shade lovers); the full sun / part sun / part shade / shade bands |
| `src/scene.js` | Examples, sanitising, share-link encoding |
| `src/app.js` | Drawing, selection, inspector, undo, rendering |

What it leaves out, on purpose: clouds, diffuse and reflected light, slopes, and
clock time. Hours are counted in sun time (noon is when the sun is highest), so no
time zones or daylight saving are involved. Tree trunks cast no shadow; canopies
are ellipsoids.

## Checks

```bash
node scripts/bench.mjs                                  # geometry and speed
NODE_PATH=$(npm root -g) node scripts/screens.mjs       # with a server on :8098
```

The bench checks noon altitude at the equinox and solstice against 90° − φ (+ δ),
12-hour days at the equator, polar day and night, sunrise azimuth against
cos A = sin δ / cos φ, the shadow of a 1 m pole against tan φ, and shadow direction
in both hemispheres. It then compares the polygon shadows with an independent 3D
ray-march (ray against box, wall slab and ellipsoid) on 200 random scenes, 368,640
cells: 0 disagree. An empty plot gets the full day length every month, share links
round-trip, and a 20 × 15 m garden with 13 objects computes all twelve months in
about 45 ms.

## Design

- **Direction**: a landscape architect's planting plan on tracing film. Buildings
  are poché-hatched, deciduous canopies are scalloped and evergreens are spiked,
  beds are dashed, and there is a north arrow and a scale bar. The contours are a
  survey of light instead of height.
- **The bold element**: the sun map itself. A smooth field from moss (shade) to
  marigold (full sun) under the plan, cut by hand-lettered contour lines at 2, 4,
  6, 8 and 10 hours. Because the contours are labelled, the map never relies on
  colour alone.
- **Type**: *Architects Daughter* (drafting hand lettering) only on the plan and
  the wordmark; *Hanken Grotesk* for the interface, with tabular figures.
- **Colour**: cool vellum page `#E7ECEA`, plan ink `#1E2B28`, the moss → marigold
  ramp for sun, and heliotrope `#6B3FB0`, named for the flower that turns to follow
  the sun, for actions, selection and the plant-fit outline. Shadows in the
  scrubber are ink hatching, not grey.
- **Motion**: only in response to actions. The map cross-fades for 180 ms when the
  view changes, and shadows follow the slider directly. Reduced motion turns the
  fade off.
