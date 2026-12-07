# Interface checklist

## Keyboard and focus
- Every interactive element is reachable and operable by keyboard.
- Visible `:focus-visible` ring on everything focusable; never `outline: none` without a replacement.
- Tabs use `role=tablist/tab/tabpanel`, `aria-controls`, roving `tabindex`, arrow/Home/End keys.
- Moving to a new step moves focus to its first control; dialogs trap and restore focus.
- A skip link when there is a header before the main content.

## Forms and inputs
- Every input has a visible label or `aria-label`; `<label for>` where possible.
- `name` and a correct `autocomplete` on inputs (`off` for non-personal fields); `spellcheck=false` for names and codes.
- Numeric fields use `type=number` or `inputmode=decimal`; never block paste.
- Validation messages appear next to the field and say how to fix it.
- Hit targets at least 24×24 px (44×44 on touch).

## Content and copy
- Curly quotes and apostrophes (’ “ ”), a real ellipsis (…), a true minus (−) for negatives.
- Non-breaking space between a number and its unit (16 m², 10 MB).
- Sentence case. Buttons name the action. No "Submit", "Click here", "OK".
- Empty, loading, error and very long content states are designed, not accidental.
- Destructive actions confirm or offer Undo.

## Layout and visuals
- Works at 360 px wide with no horizontal page scroll; wide tables scroll inside their own container.
- `env(safe-area-inset-*)` on fixed and edge-touching elements.
- Tabular figures (`font-variant-numeric: tabular-nums`) for numbers that change or align.
- Contrast: 4.5:1 for body text, 3:1 for large text and UI boundaries.
- Information is never carried by colour alone (add shape, text or pattern).
- Light and dark themes both checked; `color-scheme` set; `<meta name="theme-color">` matches the background.

## Motion
- `prefers-reduced-motion` honoured in CSS and in JS animation loops.
- No `transition: all`; animate `transform` and `opacity`.

## Semantics and a11y
- One `<h1>`; headings in order; landmarks (`header`, `main`, `nav`).
- Icon-only buttons have `aria-label`; decorative SVG `aria-hidden`; meaningful SVG has `role=img` and a title.
- Dynamic results announce via `aria-live="polite"`; toasts use `role=status`.
- Tables use `<th scope>` for row and column headers.

## Performance and robustness
- Fonts vendored locally, `font-display: swap`, the main face preloaded.
- No layout thrash in animation frames; `requestAnimationFrame` loops stop when hidden.
- `localStorage` wrapped in try/catch; the app works with storage blocked.
- URL reflects shareable state; back/forward behaves.
- `touch-action: manipulation` on buttons; no 300 ms delay; no tap highlight flash.
