# Riffle

A 3D dry-fly fishing game set over one evening on a chalk stream, from 19:00
until dark. You cast a real line. On the water the current pulls the line, the
line pulls the fly, and a trout won't take a fly that moves faster than the
water around it. The game is about getting the fly to drift drag-free over a
rising fish, then playing it on a 5X tippet without breaking it or giving it
slack.

| Casting | The drift trace |
|:---:|:---:|
| ![A back cast unrolling over the river](screenshots/cast.png) | ![The fly's drift painted on the water](screenshots/drift.png) |

| Fish on | The catch |
|:---:|:---:|
| ![Playing a rainbow, tension meter showing](screenshots/fight.png) | ![34 cm rainbow trout, returned](screenshots/catch.png) |

| Sedge time | The evening’s log |
|:---:|:---:|
| ![Rise rings at 21:08 under the alders](screenshots/dusk.png) | ![The log written up at dark](screenshots/log.png) |

| Dark mode | Phone | Title |
|:---:|:---:|:---:|
| ![Dark scheme HUD during a fight](screenshots/dark.png) | ![Phone layout with touch controls](screenshots/phone.png) | ![Title sheet](screenshots/title.png) |

## Run it

```bash
cd showcase/apps/riffle
python3 -m http.server 8080
# open http://localhost:8080
```

No build step and no network access needed. Three.js and the fonts are
vendored in `vendor/`. Add `?seed=N` to replay the same evening.

## How to play

1. **Lift.** Drag up on the river (or hold <kbd>Space</kbd>) to sweep the rod
   back. Wait for the line to straighten behind you.
2. **Cast.** Drag down (or release Space) and stop the rod. Hold <kbd>W</kbd> on
   the way forward to shoot extra line.
3. **Drift.** The fly's path is drawn on the water: thin and willow-green while
   it drifts freely, wide and ginger where it drags. Mend with <kbd>E</kbd> or a
   right-click, and strip in slack with <kbd>S</kbd> as the fly comes back.
4. **Strike.** When the fly vanishes in a ring, lift the rod. Too soon pulls the
   fly out of the trout's mouth. Too late and it has spat the fly out.
5. **Play it.** Keep the rod high, because a high rod soaks up lunges. The reel
   gives line above its drag setting. Reel in with <kbd>S</kbd> when the line
   goes quiet, and net the fish (<kbd>N</kbd>) once it's close and tired.

Other keys: <kbd>A</kbd>/<kbd>D</kbd> aim, <kbd>↑</kbd>/<kbd>↓</kbd> wade,
<kbd>1</kbd>–<kbd>4</kbd> tie on a fly, <kbd>V</kbd> high-bank view,
<kbd>M</kbd> sound, <kbd>P</kbd> pause. On a touch screen you cast by dragging
on the river, and buttons cover mend, line in and out, and wading.

## What is simulated

- **The current** (`src/world.js`) is an analytic channel profile, fastest along
  a thalweg toward the far bank. Each boulder leaves slack water behind it with
  faster water on either side, and the riffle at the head of the pool runs
  faster still. The same field is baked into a texture, so the water shader's
  ripples move with the current the line feels.
- **The rod and line** (`src/line.js`) work like this. The arm accelerates
  toward the angle you ask for and can stop hard. The rod tip lags the arm on a
  damped spring. The line is a 48-node Verlet chain (8 substeps at 60 Hz,
  16 constraint passes), with anisotropic air drag that is low along the line
  and high across it. On the water, constraints only resist stretching, so
  slack can pile up. In the air they also resist folding.
- **The cast** is physics plus help. Every rod stroke that ends in a stop is
  graded by tip speed and arc. A forward stroke is also graded on whether the
  back cast had straightened (coming forward early collapses the cast, and
  coming forward while the fly is still travelling back can crack it off). The
  grade sets a guiding velocity that carries the loop out along the cast plane
  until it turns over. Pure Verlet could not make a long cast unroll reliably,
  so this guidance is a deliberate compromise. Everything else, from the
  pickup to the loop shape, the landing and the drift, is the chain.
- **Drag** isn't a rule. On the water each node relaxes toward the local
  surface current, and drag is measured as the fly's speed relative to the water
  under it. When a belly in the fast middle goes taut, the chain pulls the fly.
  A mend lifts the belly and throws it upstream, feeding 0.7 m of line into it.
- **Trout** (`src/sim.js`) have a lie, a feeding window, a size and a wariness
  score. They rise to naturals drifting down their lane: olives, then pale
  wateries, then sedges, then a spinner fall at last light. A trout inspects
  your fly once per drift, after the landing has settled, and judges it on how
  well it matches the hatch and on its mean drag while the fish watched.
  A line landing over a lie, a rod driven down to the water, wading close and
  heavy drag all put fish down.
- **The fight** works like this. Tension is the line's stretch times a
  stiffness that a high rod cuts by up to 72 %. Above 1.25 kg the reel pays
  out, and above 2.3 kg the tippet parts. Slack for more than 2.6 s and the
  barbless hook falls out. The fish runs in bursts away from you and tires with
  every run and with the pressure you keep on it.

## Checks

`node scripts/bench.mjs` runs headless in node, with no browser:

- Scripted casts of 9–15 m land at least 70 % of the line out, and the fly
  parachutes down at 4.5 m/s or less. Casts of 6 m and under land about half
  the line out, because a short line has too little mass to turn over.
- Coming forward early collapses the cast and reports a fault.
- Line laid across the fast water drags within 2.7 s. Line laid in one slow
  lane drifts for the full 20 s without dragging.
- An upstream mend cuts the mean drag over the next 3 s by about 40 %.
- There is slack water behind the first stone.
- A whole evening runs to dark.
- A simple bot (casts at the nearest riser, strips slack, mends once) lands
  fish over three evenings, and loses some.

`node scripts/screens.mjs` (with the folder served on :8097) drives the same bot
in Chromium to take the screenshots above.

## Design

- **Mode:** Experience. The river fills the screen and the HUD is a few quiet
  panels. The title, pause and log sheets are Operate.
- **Direction:** a fly-fishing evening. The HUD is a fly box: one tray of four
  compartments with drawn patterns and hook sizes. The end screen is the
  angler's log, set in Vollkorn italic: time, fish, weight, where, which fly,
  "Returned."
- **The bold element:** the drift trace. After every cast the fly's path is
  painted on the water. It is thin and willow-green (`#D3E59E`, the colour of
  the fly line) where the drift was free, and wide and ginger (`#C8873A`,
  hackle) where it dragged. Width carries the meaning as well as colour. Nothing
  else in the HUD competes with it.
- **Type:** Vollkorn (variable, roman and italic) for the clock, the title, the
  catch card and the log. Alegreya Sans (400/500/700) for controls and labels,
  with tabular figures throughout. Both are vendored with their OFL licences.
- **Colour:** peat `#16211C`, willow `#D3E59E`, ginger `#C8873A`, dun
  `#A3AAA0`, mist `#EEF1EA` and kingfisher `#2B8AA0`, the last used only for the
  hatch dot, the log rule and the catch card's top edge. Light mode puts peat
  ink on mist panels and swaps willow for a darker stem green so it stays
  readable. Dark mode uses peat panels with willow accents.
- **Motion:** the rings, the line and the water are simulation, not decoration.
  HUD motion is limited to toasts and sheets rising in over 240–300 ms on
  ease-out curves. With reduced motion they fade instead, and the camera sway is
  turned off.

## Files

```
index.html, style.css
src/world.js   river geometry, current field, trout, hatches, flies
src/line.js    rod, arm, Verlet line, stroke grading, mend, drag measure
src/sim.js     the evening: naturals, trout behaviour, strike, fight, log
src/scene.js   three.js rendering: water shader, land, line ribbons, rings, trace
src/audio.js   synthesised river, swish, rises, reel
src/bot.js     the bench's angler
src/main.js    input, HUD, sheets, loop
scripts/bench.mjs, scripts/screens.mjs
vendor/        three.module.js r163, Vollkorn, Alegreya Sans (+ OFL)
```
