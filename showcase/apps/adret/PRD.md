# Adret — PRD

*Adret* is the alpine word for the sunny side of a valley (the shady side is the
*ubac*). Adret is a sun-hours planner for a garden. You draw the plot from above:
the house, the neighbour's garage, the fence, the walnut tree, the beds you are
thinking of digging. You say where you are on Earth and which way is north. Adret
works out how many hours of direct sun reach every patch of ground on a typical
day of each month. It draws the result as a contoured sun map, tells you which
beds are full sun, part sun or shade, and shows you where a plant that needs
eight hours can actually go.

## 1. Research: what exists and what is missing

Surveyed December 2026 (one web search, plus what I know of the field):
FloraPlot (iPhone; camera-mapped garden, sun map behind a Premium tier),
Shadowmap (web; 3D city model from your address, good for buildings, needs the
neighbourhood to be in its data), Sun & Shade 3D (Android, Google 3D tiles),
Sunscape AR (iOS, AR overlay), Sun Mapper (iPad, trace sunlight over photos you
take through the day), and NC State's shade-map site. Extension services suggest
the manual method: mark the yard in quadrants every hour and count. The common
categories: full sun ≥ 6 h of direct sun, part sun 4–6 h, part shade 2–4 h,
shade < 2 h.

| Gap | Why it matters | Adret's answer |
|---|---|---|
| Phone-only, camera or AR | You plan a garden at a desk in February, not in it in June | A browser plan you draw from above; works offline |
| Paywalled or account-bound | A sun map of your yard is nobody's business | Static page, no account, state lives in the URL |
| City 3D data misses the things that matter in a garden | A 1.8 m fence and a young cherry tree are not in any city model | You draw exactly the fence, shed and trees you have, with heights |
| Deciduous trees treated as walls (or ignored) | A bare tree in March barely shades; in July it is the main shade | Leaf-on and leaf-off seasons by hemisphere, canopy density, and shade counted as a fraction |
| One day at a time | Planting decisions span a season | Twelve months computed at once; a growing-season average; a month-by-month profile for any spot |
| "Where can I put the tomatoes?" left to the user | That's the actual question | Pick a plant; the ground that meets its need lights up |
| Accuracy asserted, never shown | You can't tell if the shadows are right | A headless bench checks the sun against known geometry and every shadow against an independent ray-march |

## 2. Users and jobs

- **Planning gardener** in winter: "Which corner gets the most sun in summer?"
- **Vegetable grower**: "Can the raised bed by the fence grow tomatoes, or only lettuce?"
- **Someone about to plant a tree**: "How much will it shade the patio in July?"
  (Add it, watch the map change.)

## 3. Scope

### Must have
1. **Site**: latitude (with a short list of city presets), which way is north on
   the plan (bearing of plan-up), plot width and depth in metres.
2. **Draw** on a 0.25 m snap grid:
   - **Building** (rectangle, height, rotation): solid, blocks fully.
   - **Wall / fence** (segment, height): solid.
   - **Tree** (circle canopy: radius, canopy base height, top height,
     deciduous or evergreen, density): partial shade.
   - **Bed** (rectangle, name): casts nothing, reported on.
3. **Select, move, edit** in an inspector; delete; undo/redo; keyboard shortcuts.
4. **Compute** sun hours on the 21st of each of the 12 months, in a worker, live
   on every edit (debounced). Sun-time steps of 6 minutes from sunrise to sunset.
5. **Show**: month strip (Jan…Dec, Growing season, Whole year) choosing what the
   map shows; heatmap with contour lines at 2, 4, 6 and 8 hours, labelled.
6. **Shadow scrubber**: a time-of-day slider for the chosen month that draws the
   instant's shadows and the sun's direction on the plan.
7. **Probe**: click empty ground to see that spot's hours for all 12 months.
8. **Beds report**: each bed's range and median hours, its category, and plants
   from a built-in list (about 30 common vegetables, herbs and flowers) that suit it.
9. **Where can it grow?**: pick a plant; ground meeting its need over the
   growing season is outlined.
10. Examples: a terraced back garden in London, a suburban lot in Melbourne
    (southern hemisphere, north at the back), a walled courtyard in Phoenix.
11. Share link (state in the URL hash), autosave to localStorage (wrapped),
    light and dark, phone.

### Won't do
- Terrain slope, reflected light, cloud cover, diffuse light. Adret counts
  **direct** sun only and says so.
- Clock time. Hours are counted in **sun time** (noon = sun highest), so no
  time zones or daylight saving are needed; the scrubber says so.
- Arbitrary polygons and curved walls. Rectangles (rotatable) and segments cover
  most gardens; L-shaped houses are two rectangles.

## 4. Algorithms

- **Sun position.** Declination and hour angle from the NOAA fractional-year
  series; altitude from sin a = sin φ sin δ + cos φ cos δ cos H; azimuth from
  atan2(sin H, cos H sin φ − tan δ cos φ) + 180°. Polar day and night handled
  (sun never sets / never rises).
- **Shadows as polygons.** For sun altitude a, a point at height z throws its
  shadow z·cot a away from the sun. A prism's shadow is the convex hull of its
  footprint and the footprint shifted by h·cot a. A wall's is a parallelogram.
  An ellipsoidal canopy (radius r, vertical semi-axis c, centre height z₀) casts
  an exact ellipse: centre shifted z₀·cot a, semi-axes √(r² + c²cot²a) along the
  shadow and r across it.
- **Accumulation.** At each time step every cell centre (0.25 m, up to 30 × 30 m)
  starts with transmission 1; each shadow multiplies the cells inside it by
  (1 − block). Buildings and walls block 1. A tree blocks its density when in
  leaf, 0.25 when bare (deciduous). Leaf-on months are May–Oct north of the
  equator (Apr and Nov at half), shifted six months south. Hours = Σ transmission × Δt.
  Only cells inside each shadow's bounding box are tested.
- **Contours**: marching squares on the hours grid, with saddle cells resolved by
  the centre average.
- **Growing season**: Apr–Sep north, Oct–Mar south; average of those months.

## 5. Quality bar (`scripts/bench.mjs`, plain node)

1. Sun: noon altitude at the equinox is 90° − |φ| within 0.6°; at the June
   solstice 90° − φ + 23.44° within 0.6°; day length at the equator is 12 h ± 10 min;
   polar day above 70° N in June and polar night in December; sunrise azimuth
   matches cos A = sin δ / cos φ.
2. A 1 m pole at noon on the equinox casts a shadow of length tan φ.
3. On 200 random scenes, at random sun positions, the polygon transmission of
   every cell matches an independent 3D ray-march (ray against box, wall slab and
   ellipsoid). Report mismatches; only grazing cells within 1 cm of an edge are allowed.
4. An empty plot gets the full day length everywhere, for every month.
5. Share links round-trip.
6. A 20 × 15 m garden with ten obstacles computes all 12 months in under 400 ms.

## 6. Design

### Mode and world
**Operate**, with one **Experience** moment (scrubbing the sun). The world is the
**landscape architect's planting plan**: a sheet of tracing film over a base map,
hand-lettered labels, tree canopies drawn as scalloped circles, buildings
poché-hatched, a north arrow and a scale bar, contours like a topographic survey
but of light instead of height.

### Token plan

| Name | Light | Dark | Role |
|---|---|---|---|
| Vellum | `#E7ECEA` | `#121816` | Page: cool tracing film, not cream |
| Plan ink | `#1E2B28` | `#DDE6E2` | Text, linework, hatching |
| Moss | `#2E5A4C` | `#3E7262` | Deep end of the sun ramp: shade |
| Marigold | `#F4B33D` | `#F0B243` | Bright end of the ramp: full sun |
| Heliotrope | `#6B3FB0` | `#B79BF0` | Actions, focus, selection, the plant-fit outline |

Ramp between: moss → `#6F9369` → `#C9CF8A` → `#F6DA78` → marigold. Hours are also
carried by the labelled contours, so the map never relies on colour alone.
Shadows in the scrubber are ink hatching at 45°, not grey fill.

**Type.** *Architects Daughter*: drafting hand-lettering, used only on the plan
(object labels, contour labels, north arrow) and the wordmark. *Hanken Grotesk*
(variable) for the interface, tabular figures for every number.

### Wireframe (desktop)

```
+-------------------------------------------------------------------------+
| Adret   Where the sun lands in your garden     [Examples ▾] [Copy link] |
+------------------+------------------------------------------------------+
| Draw             |  Jan Feb … Dec | Growing season | Whole year          |
|  Select Building |  +------------------------------------------------+  |
|  Wall Tree Bed   |  |                                         N ↑    |  |
| Site             |  |   heatmap + contours + objects                 |  |
|  latitude  north |  |                                                |  |
|  width  depth    |  |                                     0──5 m     |  |
| Selected         |  +------------------------------------------------+  |
|  inspector       |  Shadows at  [——●——————]  10:30 sun time            |
| Where can it grow|  Beds: name  2.1–6.4 h  part sun  lettuce, chard …  |
|  [plant ▾]       |  Spot: Jan ▁ Feb ▂ … bars                            |
+------------------+------------------------------------------------------+
```
Phone: one column; the plan first, the month strip scrolls horizontally, tools
in a row under the plan, then the rest.

### The one bold element
**The sun map itself**: a smooth moss-to-marigold field under the plan, cut by
hand-lettered contour lines ("6 h"), with the canopies, hatched buildings and
fences drawn over it in plan ink. Everything around it is quiet sheet and rules.

### Motion
Responses only: when the month changes the map cross-fades (180 ms). Scrubbing
the sun moves shadows directly, with no easing (it follows the finger). Nothing
animates on load. Reduced motion turns the cross-fade off.

### Revisions after the calibration list
- First thought was a warm kraft-paper page with a serif display: calibration #1.
  The page is cool vellum; the warmth is the sun on the map, nowhere else.
- I nearly made the map a dark "night" canvas with a yellow accent (#2). Rejected;
  the map is a light drawing, as a planting plan is.
- Inspector and site settings were sketched as stacked rounded cards (#4). They
  are now one sheet divided by hairlines with plain headings.
- Contour and spot readouts were going to be monospace (#5). They use tabular
  Hanken Grotesk on the sheet and hand lettering on the plan.
- Category labels as tinted all-caps pills (#5). They are sentence case with a
  small swatch from the ramp, plus the hour figure.
