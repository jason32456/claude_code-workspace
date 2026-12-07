---
name: motion
description: Animation guidance for CSS, WAAPI and Motion (prev Framer Motion). Use when adding or reviewing any animation, transition, spring or easing, or auditing jank. Repo-adapted; the Motion MCP server (docs search, spring generator, MotionScore audits) is not connected here.
---

# Motion

Animation for the web, done properly. Apps here are mostly vanilla JS with no
build step, so prefer CSS transitions and the Web Animations API
(`element.animate`). Use the `motion` package only in a project that already
has a bundler, vendored locally, never from a CDN.

## Best practices

- **Purpose first.** Animate to show what changed, where something came from or
  went, or that an action registered. Never animate on page load for decoration
  across many elements; one orchestrated moment at most.
- **Compositor-only properties**: `transform` and `opacity`. Avoid animating
  `width`, `height`, `top`, `left`, `box-shadow`, `filter` on large areas.
- **Never `transition: all`.** List the properties.
- **Durations**: 120–200 ms for hover and press, 200–300 ms for enter and exit,
  up to 400–500 ms for large spatial moves. Exits faster than entrances.
- **Easing**: ease-out (`cubic-bezier(.2,.8,.2,1)`) for entering, ease-in for
  leaving, springs for things the user drags or throws. No linear UI motion.
- **Interruptible**: a new action must be able to cancel or retarget a running
  animation; don't queue.
- **Reduced motion**: honour `prefers-reduced-motion: reduce`; replace movement
  with an instant change or a short opacity fade, and check it in JS for
  `requestAnimationFrame` tweens.
- **Numbers**: tween counters with ease-out over ~400 ms and tabular figures so
  digits don't jitter.
- **Canvas and games**: fixed-timestep simulation, interpolated rendering, pause
  on `visibilitychange`, cap `devicePixelRatio` at 2.
- **Jank audit**: no layout reads after writes in the same frame, no forced
  synchronous layout in loops, use `will-change` sparingly and remove it after.

## CSS spring approximation

For a spring without a library, use `linear()` easing sampled from a damped
oscillator, e.g. bounce 0.3 over 500 ms:
`transition: transform .5s linear(0, .3 10%, .8 20%, 1.05 32%, 1.02 45%, .995 60%, 1);`
