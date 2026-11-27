# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Vite + React 19 + TypeScript strict + Tailwind CSS v4 + Vitest. Client-side rendering only; no backend. Chosen by the user in the build brief; not an inferred substitution.

## Users

Students and instructors of "Organización de Computadoras" at Universidad Nacional del Sur, plus anyone learning a toy load/store RISC by watching it execute. They write OCUNS assembly, step through micro-phases, inspect registers/RAM, and debug programs in a browser.

## Product Purpose

Make the OCUNS ISA tangible: assemble source with line-to-byte correspondence, execute cycle-accurately with visible bus activity, travel backwards through time, relocate object code, and drive memory-mapped I/O. Success = a learner can follow a value from source line to bus pulse to register/RAM cell without guessing.

## Positioning

A cycle-accurate, time-travel lab for OCUNS that corrects the paper's signed-arithmetic and operand-asymmetry bugs and accepts assembly instead of raw object code. The datapath animation is derived from engine telemetry, not a separate simulation.

## Operating Context

Single browser tab, local state, no accounts. Five verified presets. I/O port default 0xFF, configurable to 0xFE or off so software stacks can use the top of RAM. Pedagogical warnings (e.g. writes to RF) are part of the contract.

## Capabilities and Constraints

256-byte byte-addressed RAM; 16 8-bit registers with RF hardwired to zero; 16-bit little-endian instructions; PC increments during fetch; five micro-phases; ring buffer of up to 2000 immutable snapshots; two-pass assembler with symbols, source map and relocation table; breakpoints; hot editing of RAM/registers; deterministic headless execution for tests. No server-side state.

## Brand Commitments

Name: OCUNS Studio. Binding visual constraint from the brief: a modern engineering/hardware instrument — precise, tactile, very high contrast and legibility, animations synchronized to the CPU clock; no generic dashboard.

## Evidence on Hand

`Documento_completo.pdf` (CACIC 2011 paper, Davicino/Stankevicius/García) is in the project root. It is subordinate to the build spec wherever they conflict. No other assets supplied.

## Product Principles

1. Spec over paper: signed math is 8-bit two's complement; store operand asymmetry is authoritative.
2. One source of truth for execution: the engine emits MicroStepTrace; the UI only renders it.
3. Every state change is inspectable and reversible.
4. Every visible control has a stable `data-testid` and a documented flow.

## Accessibility & Inclusion

WCAG AA contrast, keyboard-operable controls, visible focus rings, reduced-motion respect. Audit in Spanish and English contexts; code and mnemonics stay in English.

_Inferred from the explicit build brief at the user's "start now" instruction: user situation, success metric, and the instrumentation aesthetic. Stack, platform, name, and constraints were stated by the user._
