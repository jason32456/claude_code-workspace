# Riffle — PRD

## One line

A 3D dry-fly fishing game for one evening on a chalk stream. The cast is real
rope physics, and the opponent is the current: it pulls your line, the line pulls
your fly, and a trout won't take a fly that moves faster than the water around it.

## Why it is new here

The repo already has a crane (a pendulum you steer from the pivot), sailing,
curling, climbing, ballooning and a bee. None of them has a **flexible line you
throw**, and none is scored on *presentation*, meaning how something behaves
after you have let go of it. Riffle adds both. It also has no score multipliers
and no enemies: a trout either eats or it doesn't.

## Mode and subject

- **Mode:** Experience. The river fills the first viewport and the interface
  stays out of the way. The fly box, the settings and the evening's log are
  Operate surfaces.
- **Subject's world:** a fly-fishing evening. Fly boxes with patterns in
  compartments, hackle colours (dun grey, ginger, grizzle), a willow-green fly
  line, a hatch chart, and the angler's log written up afterwards: date, water,
  fly, length in centimetres, "returned".

## Core loop

1. **Read the water.** Rise rings show where trout are feeding. Naturals (duns,
   sedges, spinners) drift down the feeding lanes, and the hatch changes as the
   evening goes on.
2. **Tie on a fly** from a box of four (keys 1–4). Tying on takes a few
   seconds, and a fly that doesn't match what is hatching rarely gets eaten.
3. **Cast.** Drag the mouse up to lift the rod into the back cast, wait for the
   line to straighten behind you, then drag down to drive the forward cast and
   stop the rod. The line is a 48-node Verlet chain driven by a sprung rod tip,
   so the loop, a cast that collapses, and a back cast caught in the alders
   come out of the physics, with a guiding velocity after each graded stop
   (see README: pure Verlet could not unroll long casts reliably). W lets line out and S strips it in. Holding W during
   the forward stroke shoots line.
4. **Drift.** On the water every line node is pulled toward the local surface
   current. A belly in fast water pulls the fly and causes **drag**: the fly's
   speed differs from the water's. **Mend** (E or right-click) flips the line
   upstream to buy time.
5. **The take.** A trout inspects a fly that drifts through its window. It eats
   if the fly matches the hatch and isn't dragging. Otherwise it refuses, and
   heavy drag or a line landing on top of it spooks it. You strike by lifting
   the rod. Strike too early and you pull the fly out of its mouth, too late and
   it has spat the fly.
6. **The fight.** Keep tension between slack (the hook falls out) and the
   tippet's breaking strain. A high rod absorbs lunges, the reel's drag gives
   line, and S reels in. Net the fish once it is close and tired.
7. **The log.** At dark, or whenever you stop, the evening is written up as an
   angler's log: every fish with species, length, fly and time, plus refusals
   and what caused them.

## Simulation

- **Flow field:** an analytic channel profile (fastest along the thalweg) with
  boulder wakes (slack water behind a boulder, faster water either side of it)
  and a riffle at the head of the pool. The field is baked into a texture so the
  water shader advects its ripples with the same current the line feels.
- **Rod:** the target angle comes from input. The tip follows with a damped
  spring (the rod's bend), loaded by line tension.
- **Line:** a Verlet chain with 8 substeps at 60 Hz and 10 constraint
  iterations. Air drag is stronger at the fly end, and the rest length changes
  as line goes out or comes in.
- **Water contact:** nodes are clamped to the surface and relaxed toward the
  local current, so drag is not scripted. It is the chain constraint pulling the
  fly.
- **Trout:** each has a lie, a feeding window, a size, a wariness score and a
  set of moods (holding, inspecting, taking, refusing, spooked, hooked). They
  rise to naturals on their own rhythm.
- **Evening:** 19:00 to 21:45 game time over about 12 minutes. Three hatches
  overlap through it (blue-winged olive, then pale watery, then sedge), with a
  spinner fall at last light.

## Design plan

Colours (named, used in the HUD and in 3D):

| Token | Hex | Role |
|---|---|---|
| Peat | `#16211C` | panel ground in dark mode, deep water |
| Willow line | `#D3E59E` | the fly line, focus ring, primary actions |
| Ginger hackle | `#C8873A` | drag, tension danger, the take |
| Dun | `#A3AAA0` | secondary text |
| Mist | `#EEF1EA` | primary text on dark; panel ground in light mode |
| Kingfisher | `#2B8AA0` | the hatch indicator, used sparingly |

Type: **Vollkorn** (variable, roman and italic) for the title, the log and fish
names, because it reads like a tackle catalogue or a book of flies. Its italic
is the voice of the handwritten log. **Alegreya Sans** for the HUD and the
controls. It is humanist and compact, and its tabular figures suit the clock
and the line counter.

Wireframe (desktop):

```
┌───────────────────────────────────────────────────────────────┐
│ 19:42  olives hatching, a few pale wateries          [‖] [log] │
│                                                               │
│                   (3D river: rings, naturals, line)           │
│                                                               │
│          the drift trace painted on the water                 │
│                                                               │
│ ┌fly box──────────────┐                 ┌line───────────────┐ │
│ │[1 olive][2 pale]... │   take toast    │ 11.2 m out · 5X   │ │
│ └─────────────────────┘                 └───────────────────┘ │
└───────────────────────────────────────────────────────────────┘
```

On a phone the fly box becomes a single row of four, with buttons for mend,
let out and strip above it. The river takes the rest of the screen, and you
cast by dragging on it.

**The bold element:** the **drift trace**. After every cast the fly's path is
painted onto the water as a thin ribbon: willow green while it drifted freely,
ginger where it dragged. It shows you, on the water itself, where your cast went
wrong. Nothing else in the HUD is allowed to be loud.

Revised against the calibration list:
- My first instinct was a near-black HUD with an acid-green accent, which is
  calibration #2. Willow green is softer and comes from a real fly line, and
  panels are translucent peat rather than black.
- I dropped a "parchment" log page, which was the cream + serif route
  (calibration #1). The log sits on mist-grey paper with a kingfisher rule, not
  cream.
- No all-caps labels and no middle-dot meta strings. The line readout above
  uses a dot only in the wireframe. The real UI uses separate cells.
- Fly-box compartments are drawn as a single tray with partitions, not as
  identical rounded cards.

## Motion

The rings, the line and the water are simulation, not decoration. HUD motion
is limited to the fly box opening (200 ms ease-out) and toasts (fade and rise).
With reduced motion, toasts fade only, the camera doesn't sway, and the rise
rings still render because they are information.

## Controls

| Action | Mouse | Keyboard | Touch |
|---|---|---|---|
| Aim | move left/right while dragging | A / D | drag sideways |
| Back / forward cast | drag up / down | hold Space (back), release (forward) | drag up / down |
| Let out / shoot line | wheel up | W | ⊕ button |
| Strip / reel | wheel down | S | ⊖ button |
| Mend | right click | E | Mend button |
| Strike | lift the rod (drag up) | Space | drag up |
| Change fly | click fly box | 1–4 | tap fly |
| Net | — | N / Space when prompted | Net button |

## Acceptance

- A headless bench (node, no browser) checks that a scripted good cast of
  9–15 m lands the fly at least 70 % of the line length away (as built; short
  lines turn over less), that a cast laid across the
  fast thalweg drags within a few seconds while one on a single current seam
  drifts clean for longer, that a mend delays drag, and that the line never goes
  through the riverbed.
- No console errors. 60 fps on a laptop, and degrades with DPR capped at 2.
- Screenshots: desktop 1440×900 and phone 390×844, in both colour schemes.
