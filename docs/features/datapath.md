# Feature Map: Datapath Board

Owner state: `src/App.tsx` holds the latest `MicroStepTrace`; the board itself is pure. Owner view: `src/ui/Datapath.tsx` (SVG).

Blocks and stable selectors:

| Block | `data-testid` | Content |
| --- | --- | --- |
| PC | `ocuns-datapath-pc` | 2-digit hex, highlights when `trace.sourceNode === 'PC'` or target. |
| IR | `ocuns-datapath-ir` | 4-digit hex split into four nibble cells `OP`, `D`, `S`, `T/ADDR`. |
| Control unit | `ocuns-datapath-control` | Active `controlSignals` list. |
| Register file | `ocuns-datapath-regs` | 16 slots R0..RF; RF shows `ZERO-WIRED`. |
| ALU | `ocuns-datapath-alu` | `aluOp` and operands when active. |
| RAM | `ocuns-datapath-ram` | 256B block with current `addressBus`/`dataBus`. |
| I/O port | `ocuns-datapath-io` | Highlights on trap read/write. |
| Address bus | `ocuns-bus-address` | SVG path; pulse animation when `addressBus !== null`. |
| Data bus | `ocuns-bus-data` | SVG path; pulse animation when `dataBus !== null`. |
| Control bus | `ocuns-bus-control` | SVG path; pulse animation when `controlSignals.length > 0`. |
| Value badge | `ocuns-bus-value` | Hex value currently transported. |
| Tooltip | `ocuns-datapath-tooltip` | Short didactic explanation on hover/focus of any block. |

Critical flows:
1. Step one micro-phase → the relevant bus path carries a `circle` pulse with a CSS transition; the value badge shows `0xNN` and the phase legend advances.
2. Hover/focus PC → tooltip: "8-bit program counter; increments during FETCH_HIGH with wrap-around at 0xFF."
3. At frequencies > 10 Hz animations collapse to a static highlight so the UI stays legible; at <= 10 Hz (and in step mode) pulses run.
4. Every block is keyboard focusable (`tabIndex=0`) and exposes an `aria-label`. Motion respects `prefers-reduced-motion`.
