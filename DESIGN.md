---
name: OCUNS Studio
description: A cycle-accurate bench instrument for watching OCUNS assembly execute — not a dashboard.
colors:
  bench-bg: "#0b0d10"
  bench-recess: "#090b0e"
  panel-bg: "#12161c"
  panel-header: "#171c24"
  panel-elevated: "#1d242e"
  control-face: "#212936"
  control-hover: "#2a3444"
  control-active: "#181e28"
  line-hairline: "#27303d"
  line-strong: "#3a4659"
  bevel-top: "rgba(255, 255, 255, 0.07)"
  bevel-bottom: "rgba(0, 0, 0, 0.55)"
  ink-primary: "#eef2f7"
  ink-secondary: "#a8b5c7"
  ink-etched: "#8d9cb0"
  ink-disabled: "#5d697a"
  bus-addr: "#f5a623"
  bus-addr-bright: "#ffcb6b"
  bus-addr-dim: "#5e4112"
  bus-addr-tint: "rgba(245, 166, 35, 0.14)"
  bus-data: "#22d3ee"
  bus-data-bright: "#7ee8fa"
  bus-data-dim: "#114b57"
  bus-data-tint: "rgba(34, 211, 238, 0.14)"
  bus-ctrl: "#ec4899"
  bus-ctrl-bright: "#f77ebc"
  bus-ctrl-dim: "#5a1c3c"
  bus-ctrl-tint: "rgba(236, 72, 153, 0.14)"
  status-running: "#34d399"
  status-halted: "#94a3b8"
  status-waiting: "#f5a623"
  status-error: "#f87171"
typography:
  body:
    fontFamily: "IBM Plex Sans, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    lineHeight: 1.4
  label:
    fontFamily: "IBM Plex Sans, Inter, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    letterSpacing: "0.09em"
  numeric:
    fontFamily: "JetBrains Mono, IBM Plex Mono, Fira Code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontFeature: "tabular-nums"
rounded:
  chamfer: "2px"
  micro: "1px"
spacing:
  seam: "1px"
  xs: "2px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  rail: "14px"
components:
  button:
    backgroundColor: "{colors.control-face}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.chamfer}"
    padding: "0 10px"
    height: "32px"
  button-primary:
    backgroundColor: "#2c2110"
    textColor: "{colors.bus-addr-bright}"
    rounded: "{rounded.chamfer}"
    padding: "0 10px"
    height: "32px"
  button-run:
    backgroundColor: "#132821"
    textColor: "#6ee7b7"
    rounded: "{rounded.chamfer}"
    padding: "0 10px"
    height: "32px"
  button-running:
    backgroundColor: "#31230f"
    textColor: "{colors.bus-addr-bright}"
    rounded: "{rounded.chamfer}"
    padding: "0 10px"
    height: "32px"
  button-disabled:
    backgroundColor: "#141920"
    textColor: "{colors.ink-disabled}"
    rounded: "{rounded.chamfer}"
    padding: "0 10px"
    height: "32px"
  select:
    backgroundColor: "{colors.bench-recess}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.chamfer}"
    padding: "0 24px 0 8px"
    height: "32px"
  socket-readout:
    backgroundColor: "{colors.bench-recess}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.chamfer}"
    padding: "4px 8px"
  phase-segment-active:
    backgroundColor: "{colors.bus-addr}"
    textColor: "{colors.bench-bg}"
    rounded: "{rounded.micro}"
    padding: "3px 6px"
  panel:
    backgroundColor: "{colors.panel-bg}"
    textColor: "{colors.ink-primary}"
  ram-cell:
    backgroundColor: "#0f1319"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.micro}"
---

# Design System: OCUNS Studio

## Overview

**Creative North Star: "The Bench Instrument"**

OCUNS Studio is a bench instrument, not a dashboard. It shows a CPU thinking: a value leaves the register file, crosses a named bus, and lands in a cell. The visual system is built to make that path legible at a glance — near-black graphite panels, brushed-metal headers, hairline machined seams, and three phosphor bus colors that carry actual signal meaning. It refuses the grid of interchangeable metric cards.

Every surface is an instrument panel with a job: a control rail machined from brushed metal, an editor whose gutter doubles as a breakpoint socket strip, a datapath board whose three buses light up from engine telemetry, and register/RAM readouts recessed into darker sockets. Numerals are always tabular monospace; labels are small-caps etching; the only motion is a pulse synchronized to the CPU clock. Contrast is deliberately very high (WCAG AA target), and state is expressed through color plus border weight and badges — never color alone. Backstepping is as normal as stepping, so the UI treats time travel as first-class controls rather than hidden debug affordances. Spanish labels and tooltips are the shipped chrome; mnemonics, hex, and register names stay in English.

This document describes the implemented system in `src/ui/styles.css` and the mounted components. Where the stylesheet retains an early placeholder (`.placeholder-editor-wrap`, 38px gutter), the shipped component (`Editor.tsx`, 50px gutter) is the authority.

**Key Characteristics:**
- Near-black graphite bench (`#0b0d10`) with recessed sockets (`#090b0e`) and brushed-metal panel headers.
- Three signal phosphors: amber address, cyan data, magenta control — each with bright, dim, and tint forms.
- Hairline seams (`1px`) instead of gutters between panels; 2px chamfer, no soft rounded cards.
- Monospace tabular numerals for every measurement; uppercase etched labels for every control.
- Clock-synced bus pulses, fully disabled under `prefers-reduced-motion`.
- Visible focus rings, `data-testid` on every interactive control, reversible state.

## Colors

The palette is a graphite instrument chassis lit by three signal phosphors and four machine-status indicators.

### Primary
- **Phosphor Amber** (`--bus-addr` #f5a623): The address bus and every "address/current" affordance. It lights the active phase segment, the primary Assemble & Load action, the focus ring, the caret, text selection, the PC cell in RAM, register writes, the relocation base, and the current editor line. Its support forms are **Amber Highlight** (#ffcb6b) for lit text, **Amber Dim** (#5e4112) for idle bus traces, and **Amber Tint** (rgba(245, 166, 35, 0.14)) for active cell fills and warning boxes.

### Secondary
- **Signal Cyan** (`--bus-data` #22d3ee): The data bus and all data-movement state — live telemetry values, register reads, PC+1 in RAM, stack overlay, and active output-format toggles. **Cyan Highlight** (#7ee8fa), **Cyan Dim** (#114b57), and **Cyan Tint** (rgba(34, 211, 238, 0.14)) are its bright/idle/fill forms.

### Tertiary
- **Signal Magenta** (`--bus-ctrl` #ec4899): The control bus, the control unit, the I/O port block, and I/O-mapped RAM cells. **Magenta Highlight** (#f77ebc), **Magenta Dim** (#5a1c3c), and **Magenta Tint** (rgba(236, 72, 153, 0.14)) follow the same pattern.

### Neutral
- **Bench & Recess** (`--bench-bg` #0b0d10, `--bench-recess` #090b0e): The chassis and the dark cavities cut into it. All sockets and input fields use the recess.
- **Panel Stack** (`--panel-bg` #12161c, `--panel-header` #171c24, `--panel-elevated` #1d242e): Workbench panels, brushed headers, and elevated chips.
- **Control Faces** (`--control-face` #212936, `--control-hover` #2a3444, `--control-active` #181e28): Machined pushbuttons and selects across rest/hover/press.
- **Rules** (`--line-hairline` #27303d, `--line-strong` #3a4659): Hairline panel seams and stronger control borders; `--bevel-top` (rgba(255, 255, 255, 0.07)) and `--bevel-bottom` (rgba(0, 0, 0, 0.55)) supply machined edge light and shadow.
- **Inks** (`--ink-primary` #eef2f7, `--ink-secondary` #a8b5c7, `--ink-etched` #8d9cb0, `--ink-disabled` #5d697a): Body text, secondary metadata, etched panel labels, and disabled controls.

### Machine Status
- **Running** (`--status-running` #34d399): green dot/badge, printable ASCII output.
- **Halted** (`--status-halted` #94a3b8): neutral gray dot/badge.
- **Waiting** (`--status-waiting` #f5a623, same value as the amber bus token): waiting-for-input state.
- **Error** (`--status-error` #f87171): breakpoints, error inks, and the shared error surface — border #7f2929, fill #1f1113, text #fecaca.

### Named Rules
**The Bus Color Rule.** Amber is address, cyan is data, magenta is control. A color never migrates to another signal, and no fourth accent is introduced for decoration; status colors are reserved for machine state.

**The Recess Rule.** Values live in cavities: darker background, inset top shadow, hairline border. Controls are raised: bevel-top highlight above, short drop shadow below. Never invert the two.

## Typography

**Display Font:** IBM Plex Sans (with Inter, then system UI fallbacks) — there is no separate display face; the largest text on screen is a 0.875rem uppercase brand plate.
**Body Font:** IBM Plex Sans (same stack), 14px / 1.4.
**Label/Mono Font:** JetBrains Mono (with IBM Plex Mono, Fira Code, system monospace fallbacks), `font-variant-numeric: tabular-nums` wherever a measurement appears.

**Character:** Humanist sans for instrument chrome, monospace for all machine output. The pairing reads like silkscreen on test equipment: small, dense, high-contrast, and strictly functional.

### Hierarchy
- **Brand / panel title** (700, 0.875rem/0.75rem, uppercase, letter-spacing 0.1em/0.08em): the OCUNS Studio nameplate and each `bench-panel__title`.
- **Etched label** (600, 0.6875rem, letter-spacing 0.09em, uppercase, user-select none): every control caption — Programa, Reloj, Fase, Ciclos, Estado, Puerto E/S, Formato, base addresses.
- **Body** (400, 14px, line-height 1.4): tooltips, descriptive copy, diagnostics prose.
- **Numeric readout** (700, 0.6875rem–1.5rem, monospace tabular): phase segments, status badges, telemetry values (0.8125rem), bus badges, register hex (0.75rem), and the large PC value (24px) in the datapath.
- **Editor / table code** (400–600, 12px, line-height 20px, monospace, tab-size 4): source lines, RAM cells, relocation tables, I/O log rows.

### Named Rules
**The Numerals Rule.** Every address, byte, register value, cycle count, clock rate, and bus value uses `--font-mono` with `tabular-nums`. Human-language labels use `--font-ui`. Never render a measurement in the UI sans face.

## Layout

The shell is a three-row grid (`min-height: 100vh`): `auto` control rail, `minmax(0, 1fr)` workspace, `auto` bottom console. Panels fill their track and scroll internally (`min-height: 0`, `overflow: auto`) instead of growing the page.

- **Top rail:** flex, wrap, `justify-content: space-between`, `gap: 8px 14px`, padding `8px 14px`, 1px `--line-strong` bottom border. Three groups left (nameplate, primary action, preset, reset), center (back/forward stepping, Run, clock), right (phase strip, cycles, status, I/O port). Groups use 6px gaps; a 1px×26px divider separates clock from phase.
- **Workspace:** 3-column grid `minmax(250px, 27%) / minmax(460px, 1fr) / minmax(250px, 27%)` with a 1px gap over a `--line-hairline` background, producing machined seams. Below 1140px it collapses to a single column. Panel headers are `6px 12px`; bodies `10px 12px`.
- **Editor:** 50px breakpoint gutter + code column; lines are 20px tall, minimum 14 visible lines, container 220–380px, internal spacing 10px (2.5) and 8px (2). The shipped gutter is 50px, not the 38px value in the placeholder CSS.
- **Datapath:** SVG `viewBox="0 0 880 556"`, max-width 920px, centered on a 24px grid canvas with 8px/10px padding. A 7px×12px tooltip/legend bar closes the board.
- **Right column:** registers in a 2-column grid with 6px gaps; RAM is a 16×16 grid plus row/column headers (`22px repeat(16, minmax(22px, 1fr))`, 2px gaps, 24px minimum cell height) with horizontal scrolling.
- **Bottom:** I/O console is single-column, 12-column grid at the `lg` breakpoint (7 columns output log, 5 columns input/queue), 12px gap, 10px padding. Relocation lab stacks, then splits into two equal tables at `md`, 10px gaps.
- **Rhythm:** 1px seams, 2px micro-details, 6px between controls, 8px within rail groups, 10px panel padding, 12px section padding, 14px rail padding. Responsive breakpoints in use: 1140px (workspace collapse), `lg` (I/O split), `md` (relocation split).

## Elevation & Depth

The system is flat but machined: depth comes from inset shadows, 1px rules, and bevel highlights, not from lifted floating cards. Nothing floats above the bench. Raised controls sit one pixel proud via a top highlight and a tight bottom shadow; sockets recede via a dark inset.

### Shadow Vocabulary
- **Bevel highlight** (`box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07)`): brushed rail and panel headers, resting buttons.
- **Control rest** (`box-shadow: inset 0 1px 0 rgba(255,255,255,0.07), 0 1px 2px rgba(0,0,0,0.55)`): `.inst-btn` at rest.
- **Control pressed** (`box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.7)`, `transform: translateY(1px)`): active pushbuttons.
- **Recessed socket** (`box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.78)`): `socket-readout`, phase strip.
- **Deep socket** (`box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.7)`): selects and datapath value sockets.
- **Editor state rings** (`inset 0 0 0 1px rgba(245,166,35,0.45)` current line; `inset 0 -1.5px 0 #f87171` error line): state carried by inset strokes only.

### Named Rules
**The Machined Depth Rule.** Depth is cut or milled, never stacked. Use inset shadows and hairline rules for hierarchy; do not add elevation shadows to panels or cells.

## Shapes

The recurring silhouette is a chamfered rectangle: 2px radius (`--chamfer`) on buttons, selects, sockets, panels, badges, and diagnostics. Micro-details tighten to 1px: phase segments, RAM cells, control-signal chips, and SVG block frames (`rx="2"`). There are no pill shapes and no radii above 2px on rectangular elements. Circular shapes are reserved for literal hardware detail — 7px status dots, screw heads, the 3px code-flag dot, and bus pulse circles (r 5–5.5).

Borders are always 1px hairline/strong at rest; active states change border **color** to a bus phosphor and sometimes to 2px for an outline (register read/write), rather than changing the silhouette. Two machine surfaces carry computed background texture: `.brushed-surface` uses a 1px/3px vertical repeating gradient at 1.2% white; `.datapath-canvas` uses a 24px Orthogonal grid at 2% white.

## Components

### Buttons
Machined tactile pushbuttons — compact, square-shouldered, with a visible press travel.
- **Shape:** 2px chamfer, `min-height: 32px`, padding `0 10px`, 6px icon/text gap. Inline SVG icons are 13–14px with `stroke="currentColor"`, 1.5px stroke.
- **Default:** `--control-face` fill, `--line-strong` border, `--ink-primary` text, `--font-ui` 0.75rem/600/0.03em.
- **Primary:** dark amber well (#2c2110) with amber border and `--bus-addr-bright` text. Used for Ensamblar y Cargar and Aplicar y Recargar, and conditionally for Enviar when the CPU is waiting.
- **Run / Running:** idle Run is green-on-deep-green (#132821 / #6ee7b7, border #2c6d56); running is amber (#31230f / --bus-addr-bright). `aria-pressed` tracks state.
- **Disabled:** #141920 face, `--line-hairline` border, `--ink-disabled` text, no shadow, `cursor: not-allowed`.
- **States:** hover shifts face/border (120ms ease-out); active drops 1px (80ms ease-out). `:focus-visible` uses the global 2px amber outline, offset 2px.

### Selects
- **Shape:** 2px chamfer, 32px min-height, `padding: 0 24px 0 8px`, `--bench-recess` fill, inset socket shadow, `--font-mono` 0.75rem tabular; the preset variant uses `--font-ui` 500 and max-width 195px. Hover border `#506078`.

### Phase strip & telemetry sockets
- **Phase strip:** recessed 3px tray with 2px gaps; five 3px×6px segments (FETCH_L, FETCH_H, DECODE, EXEC, WB). Idle #11151b with `--ink-etched`; active uses `--bus-addr` fill, `--bench-bg` text, 700 weight.
- **Readouts:** `.socket-readout` (recess, 2px chamfer, hairline border) holds the phase name, cycle count (right-aligned, 0.8125rem/700, `--bus-data-bright`), and I/O status.
- **Status badge:** mono 0.75rem/700 with a 7px dot; `--status-running` / `--status-halted` / `--status-waiting` / `--status-error` variants set both text and border.

### Code editor
A transparent textarea layered over a highlight plane, with a clickable breakpoint gutter.
- **Gutter:** 50px, #0d1015, 20px rows, right-aligned line numbers; breakpoint = 10px red dot with light ring, current line = amber play triangle, idle = faint hollow circle. Breakpoint rows use `--status-error` text; current line uses `--bus-addr-bright` on rgba(245,166,35,0.12), errors use #fca5a5.
- **Code rows:** 12px mono, 20px line height; current line rgba(245,166,35,0.16) plus inset amber ring; error line rgba(248,113,113,0.11) with wavy red underline and inset bottom rule.
- **Diagnostics:** border #7f2929, fill #1f1113, text #fecaca, 2px chamfer; `role="alert"` when non-empty. Each row: `line:column — message`.
- **Behavior:** gutter buttons and cells are keyboard-operable (Tab/Enter/Space); inline input border is amber; `motion-reduce:transition-none` on animated rows.

### Register bank
Sixteen editable sockets, two columns — the pedagogical centerpiece for two's-complement values.
- **Cell:** `.socket-readout`, px-2 py-1.5, 1px `--line-hairline` outline at rest; name and hex in 0.75rem bold, secondary line (8-bit binary + unsigned/signed) in 10px `--ink-etched`.
- **Read:** 2px `--bus-data` outline, rgba(34,211,238,0.12) fill, cyan RD chip. **Write:** 2px `--bus-addr` outline, rgba(245,166,35,0.14) fill, amber WR chip. Transitions 200ms, suppressed under reduced motion.
- **RF:** always 0x00, amber ZERO-WIRED chip; editing attempts raise an amber pedagogical warning instead of mutating the register.
- **Edit:** click/Enter/Space opens an inline input (#090b0e fill, amber border) accepting `0xHH`, `0b…`, decimal, signed decimal, or bare hex; invalid input shows the shared error box.

### RAM grid
A 16×16 byte map with a strict visual precedence for overlays.
- **Cells:** 1px micro-radius, 24px minimum height, 2px gaps, 10px mono hex; overlay priority is I/O → PC → PC+1 → stack → code → base cell.
- **States:** base #0f1319 / border #1e2632, zero values in #6e7e94; code #172130 / #334a66 with a 3px #60a5fa dot; stack #10242a / #1b505d, top of stack #13343c / `--bus-data`; PC+1 cyan fill rgba(34,211,238,0.22) + +1 badge; PC amber fill rgba(245,166,35,0.26) + PC badge; I/O magenta fill rgba(236,72,153,0.24) + I/O badge. Last bus hit adds a bright amber border when not overridden.
- **Behavior:** click/Enter/Space edits a byte; 150ms color transition disabled under reduced motion; stack toggle uses cyan accent and an R0–RE select; SP-on-I/O conflict raises the shared error box.

### Datapath board
The signature component: an SVG board where each micro-phase lights one bus from engine telemetry.
- **Board:** 880×556 viewBox, #10141a perimeter with `--line-hairline` stroke, four corner screws; blocks are `#151a22` frames with `#333f50` strokes, `rx="2"`.
- **Buses:** address at y=38, data at y=286, control at y=524. Dim strokes #5e4112 / #114b57 / #5a1c3c at 2–2.25px; lit strokes `#f5a623` / `#22d3ee` / `#ec4899` at 3–3.25px. Vertical taps brighten from 0.55 to 1 opacity.
- **Pulse:** r 5.5/5.5/5 circle on `offset-path`, animated 0→100% with `cubic-bezier(0.16, 1, 0.3, 1)`. Default 420ms (`--dp-pulse-ms`); while running it is clamped to 90–540ms via `round(750 / clockHz)`. Pulses render only when not reduced-motion, clock is not `instant`, and clock ≤ 10 Hz.
- **Interaction:** seven blocks (PC, IR, CONTROL, REGS, ALU, RAM, IO) are `role="button"`, `tabIndex=0`; hover/focus strokes their frame `--bus-addr-bright` at 1.75px. The tooltip bar shows `trace.detail` (or per-block teaching copy) and switches between PULSO ACTIVO and RESALTADO ESTÁTICO. Legend swatches are 12×3px.

### I/O console
- **Header:** brushed panel title, socketed status label (waiting = `--status-waiting`, ready = `--status-running`, idle = `--ink-secondary`), port readout, and four format toggles. Active toggle uses cyan tint fill, cyan text, and cyan border; inactive uses `--control-face` and `--line-hairline`.
- **Output log:** recessed socket, 72–120px scroll, alternating rows at 2% white; HEX in amber-bright, unsigned in cyan-bright, signed in primary ink, printable ASCII in `--status-running`.
- **Input:** recess field, 2px chamfer; border becomes amber only while the CPU waits for a trap. Enviar switches to primary in that state. Queue field stays on hairline border.

### Relocation lab
- Base readout is a socketed amber-bright hex value; range slider uses amber accent (`#f5a623`) over 0x00–0xE0; Aplicar y Recargar is a primary button, disabled on overflow. Two bordered tables (Referencias Absolutas / Diferencias de Bytes) use etched headers, recessed bodies, and 96px-max scroll areas; addresses are amber-bright, kinds/labels cyan-bright, line numbers etched. Overflow uses the shared error box.

### Feedback & alerts
Two reusable treatments: **error** (border #7f2929, fill #1f1113, text #fecaca) for invalid input, assembler diagnostics, and conflicts; **warning** (border `--bus-addr-dim`, fill `--bus-addr-tint`, text `--bus-addr-bright`) for pedagogical notices such as RF write attempts. All are 2px chamfer, mono text, and `role="alert"`.

## Do's and Don'ts

### Do:
- **Do** use `--font-mono` with `tabular-nums` for every address, byte, register, cycle count, and bus value; keep `--font-ui` for captions and prose.
- **Do** keep amber = address, cyan = data, magenta = control, including their dim/bright/tint forms, across rail, datapath, registers, RAM, and I/O.
- **Do** recess readouts with inset shadows on `--bench-recess`, and raise controls with bevel-top plus a 1px bottom shadow.
- **Do** preserve the 2px global `:focus-visible` amber outline on buttons, selects, datapath blocks, and editable cells; keep stable `data-testid` on every control.
- **Do** gate bus pulses on both `prefers-reduced-motion` and the clock (`instant` or >10 Hz means static highlight), and mark the strip RESALTADO ESTÁTICO.
- **Do** express overlay precedence in RAM as I/O → PC → PC+1 → stack → code → base, and let I/O win on conflict.
- **Do** keep panel separation as 1px `--line-hairline` seams and the editor at 50px gutter / 20px line height.

### Don't:
- **Don't** introduce rounded cards, pill buttons, radii above 2px on rectangles, or decorative drop shadows on panels — depth is machined, not lifted.
- **Don't** reuse a bus phosphor for decoration or swap its signal meaning; don't add a fourth accent.
- **Don't** animate on reduced-motion, at `instant`, or above 10 Hz; don't let a pulse outlive the current micro-step.
- **Don't** encode state with color alone — pair it with RD/WR/PC/+1/I/O chips, 2px outlines, badges, or text.
- **Don't** fall back to the 38px placeholder gutter or invent a display/serif face; the shipped editor and type stack are authoritative.
- **Don't** use gradients beyond the two documented textures (brushed 1px/3px, datapath 24px grid).
