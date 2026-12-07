---
name: frontend-design
description: Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. Helps with aesthetic direction, typography, and making choices that don't read as templated defaults. Use for every new project in this repo before writing any CSS.
license: Complete terms in LICENSE.txt (upstream skill)
---

# Frontend Design

Approach this as the design lead at a studio known for giving every client a
distinct visual identity. The client has already rejected proposals that felt
cliché or templated, and is paying for a distinctive point of view: make
deliberate, opinionated choices about palette, typography and layout that are
specific to this brief, and take aesthetic risk where it is justified.

## Ground the design in the subject matter

Identify the product's subject, its audience and the design's primary job. The
subject's industry, materials and vernacular are where distinctive choices come
from. (Billet, a rent splitter, became an architect's drawing sheet whose result
is a floor plan, because rooms and plans are what renting is about.)

## Design principles

- Open with the most characteristic thing in the subject's world: a headline, an
  image, an animation, a live demo or an interactive moment. A big number with a
  small label and a gradient accent is the default; use it only if it is truly best.
- Typography carries the personality. One family or two, clearly distinct. Choose
  deliberately, not the families you would reach for on any project. Set a clear
  type scale. Line length under 80 characters; serif body gets more line-height.
- Avoid: accenting one word of a headline in italic, bold or colour; all-caps
  labels; unnecessary labels above content.
- Visual structure is information. Borders, numbering, eyebrows and dividers must
  encode something. Numbered markers only for real sequences.
- Motion that is not user-triggered: sparingly, one orchestrated moment at most.
  Motion that answers an action (opening, confirming) is welcome.
- Copy is design. See "Writing" below.

## Calibration: what generated design clusters around

1. Warm cream background (near #F4F1EA) with a high-contrast serif display and a
   terracotta / warm-clay accent (near #D97757).
2. Near-black background with one acid-green or vermilion accent.
3. Broadsheet layout: hairline rules, zero radius, dense newspaper columns.
4. The SaaS card kit: everything in identical rounded cards, one radius
   everywhere, the same soft grey shadow, gradient washes.
5. Template chrome: tracked ALL-CAPS eyebrows, meta strings joined with middle
   dots ("A · B · C"), "WORD — fragment" labels, #0B0B0B/#111 as black, a
   monospace face for small data labels, "→" appended to links and buttons.

All are legitimate for some briefs, but they are defaults, not choices. Where the
brief pins a direction, follow it exactly. Where it leaves an axis free, don't
spend that freedom on one of these.

## Process: plan, review, build, critique

1. Write a compact token plan: 4–6 named hex colours; typefaces and roles; a
   layout concept with an ASCII wireframe and alignment; the principles that make
   this page unique.
2. Review the plan against the brief and the calibration list. Revise any part
   that reads like the default you would produce for any similar page, and say
   what you changed and why.
3. Build. Watch CSS specificity (type selectors vs element selectors cancelling
   padding and margins).
4. Critique from screenshots. Spend boldness in one place; keep everything else
   quiet. Before shipping, remove one accessory.

Quality floor, without announcing it: responsive to 360px, visible keyboard
focus, reduced motion respected, accessible contrast, harmonious palette.

## Writing

Words exist to make the interface easier to understand and use.
- Write from the user's side; name things by what users understand.
- Active voice. A button says exactly what happens ("Save changes", not
  "Submit"), and the action keeps its name through the flow ("Publish" →
  "Published").
- Errors explain what went wrong and how to fix it; they don't apologise and
  are never vague. Empty states invite action.
- Plain verbs, sentence case, no filler. Each element does one job.
