---
version: 1
slug: "src-app-tsx"
primary_target: "src/App.tsx"
related_targets: []
---

Scope and mode: OCUNS Studio lab workspace, Operate (web, code-led). Audience: students/instructors debugging OCUNS assembly. Job: assemble, step micro-phases, inspect state, relocate. Constraints: 256B RAM, 16 regs, five micro-phases, data-testid contract, no useEffect, WCAG AA, clock-synced motion.

## Direction contract

THESIS: This is a bench instrument, not a dashboard. It shows a CPU thinking: a value leaves the register file, crosses a named bus, lands in a cell. Refuses the grid of interchangeable metric cards.

OWN-WORLD: Near-black graphite bench, brushed-metal panels, hairline rules, phosphor amber for address bus, cyan for data bus, magenta for control. Monospace numerals everywhere measurements appear; small caps labels etched into panels. Component language: screws, rails, sockets, illuminated seven-segment readouts — not rounded cards.

STORY: The learner writes assembly at left, sees bytes appear in RAM at right, presses step, and watches the pulse travel while PC and IR update. Backstepping is as normal as stepping.

FIRST VIEWPORT: Top rail = clock controls and phase strip; left third = assembly editor with breakpoint gutter; center = full-width datapath board with buses; right third = live registers and 16x16 RAM; bottom = I/O console. Primary action Assemble & Load sits at the top-left of the rail.

FORM: Operate workbench; position 1 of 5 structures considered. seed: none (pinned) — "instrumento de laboratorio de ingeniería/hardware moderno (preciso, táctil, de altísimo contraste y legibilidad, con animaciones significativas sincronizadas al reloj de la CPU)".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
