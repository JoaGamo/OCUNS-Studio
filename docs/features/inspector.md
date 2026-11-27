# Feature Map: Register Inspector & RAM Grid

Owner state: `src/App.tsx` (machine snapshot + edit handlers). Owner views: `src/ui/Registers.tsx`, `src/ui/RamGrid.tsx`.

Stable selectors:

| Element | `data-testid` | Meaning |
| --- | --- | --- |
| Register cell | `ocuns-reg-R0` … `ocuns-reg-RF` | Shows Hex, Bin, UDec, Dec±; click opens inline editor `ocuns-reg-input-Rn`. |
| RF badge | `ocuns-reg-RF-zero` | Fixed text `ZERO-WIRED`. |
| Register read highlight | `ocuns-reg-Rn-read` | Animated outline when the trace reads it. |
| Register write highlight | `ocuns-reg-Rn-write` | Animated outline when the trace writes it. |
| RAM cell | `ocuns-ram-0xNN` | Cell for every address 0x00..0xFF in a 16x16 grid. |
| RAM cell editor | `ocuns-ram-input-0xNN` | Accepts hex, decimal, signed decimal. |
| PC pointer badge | `ocuns-ram-pc` | Marks cell at `state.pc`. |
| PC+1 pointer badge | `ocuns-ram-pc1` | Marks cell at `(state.pc+1)&0xFF`. |
| Code byte badge | `ocuns-ram-code` | Byte belongs to assembled image. |
| I/O badge | `ocuns-ram-io` | Cell equals the configured I/O port. |
| Stack overlay toggle | `ocuns-stack-toggle` | Enables software-stack overlay on RE. |
| Stack register select | `ocuns-stack-reg` | Default RE. |

Critical flows:
1. Click `ocuns-reg-R1` → type `FF` → Enter → R1 reads `FF / 11111111 / 255 / -1`; RF always stays `00`.
2. Click `ocuns-ram-0x0E` → type `-2` → cell becomes `FE`.
3. With PC=0x04, cells 0x04 and 0x05 carry PC/PC+1 badges; with I/O port 0xFF that cell carries the `I/O` badge and cannot be simultaneously shown as stack when stack is at 0xFF (warning shown).
4. Stack overlay visualizes addresses from RE down to 0x00, never overwriting the I/O badge.
