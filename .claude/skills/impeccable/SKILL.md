---
name: impeccable
description: "Use to design, redesign, critique, audit, polish or animate a frontend in this repo: app UI, games' menus and HUDs, tools, landing pages. Repo-adapted from impeccable 4.11.1 (Apache 2.0); the upstream launcher and reference files are not vendored, so this file carries the parts that apply here."
license: Apache 2.0
---

Make design that earns the name craft: production-grade code, a clear point of
view, a grasp of what the user needs, and exceptional finish.

## Core principles

- **Finish the job.** No hedging, no shortcuts; the deliverable is complete.
- **Scale ambition to the surface's mode** (below). Persuade and Experience get
  full commitment. On Operate and Read, ambition shows as precision and
  restraint, and familiar patterns earn their place.
- **Verify by looking** at the rendered result at the sizes it ships at
  (Playwright screenshots, desktop 1440×900 and phone 390×844, light and dark).
  Batch the checks: fix everything one look shows before looking again.

## Setup in this repo

The upstream `impeccable context` launcher is not installed. Instead:
1. Read the project's PRD.md. If the project has a DESIGN.md, read it; for a new
   project, write a short design plan into PRD.md (see frontend-design).
2. Read `.claude/skills/web-design-guidelines/references/checklist.md` before any
   UI edit. It is the quality floor.

## How to design

- **The brief wins.** Honour pinned aesthetics, eras, materials, fonts and
  palettes, even when they match a calibration warning.
- **Refinement preserves; redesign replaces.** A refinement keeps identity,
  behaviour and copy. A redesign keeps content and function but treats the old
  look as an anti-reference; never split the difference.
- **Loaded symbols stay out of the decoration.** No emblems tied to militarism,
  supremacy or hate movements as motifs.

## Modes

The mode names what success looks like for the visitor on this surface.
- **Persuade**: the visitor decides and acts (landing pages, pricing).
- **Operate**: the visitor completes a task (tools, dashboards, editors). Scan-
  ability, consistency and native expectations outrank expression; brand lives
  in precise details. Most apps in this repo are Operate.
- **Read**: the visitor understands something (docs, explainers, "How it works").
- **Experience**: the visitor is inside the work (games, simulations, galleries).
  Let the artifact lead from the first viewport; the interface recedes.

Choose from the surface, not the product: a game's settings screen is Operate.

## Commands (as checklists)

- `critique`: score the screen on hierarchy, clarity, consistency, feedback,
  error handling and delight; list the three highest-impact fixes.
- `audit`: run the web-design-guidelines checklist; report `file:line` findings.
- `polish`: spacing rhythm, alignment, type scale, states (hover, focus, active,
  disabled, empty, error, loading), copy, dark mode, phone.
- `harden`: empty and extreme inputs, long names, 0 and huge numbers, offline,
  storage blocked, reduced motion, keyboard-only.
- `typeset`, `layout`, `colorize`, `quieter`, `bolder`, `distill`, `delight`,
  `animate`, `adapt`, `clarify`, `onboard`, `optimize`: apply the named lens
  with the same look-fix-look loop.
