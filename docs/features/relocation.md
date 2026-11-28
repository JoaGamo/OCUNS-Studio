# Feature Map: Relocation Lab

Owner state: `src/App.tsx` (base address, relocation diff). Owner views: `src/ui/Relocation.tsx`, `src/ui/ObjectCode.tsx`.

Stable selectors:

| Control | `data-testid` | Meaning |
| --- | --- | --- |
| Base slider | `ocuns-relocation-base` | Range 0x00..0xE0, step 1. |
| Base readout | `ocuns-relocation-base-value` | `0xNN`. |
| Relocation refs table | `ocuns-relocation-refs` | Rows for `call label` and `lda label`; address = instruction address (little-endian low byte). |
| Diff rows | `ocuns-relocation-diff-N` | `address: 0xNN -> 0xMM`. |
| Apply/Reload | `ocuns-relocation-apply` | Loads relocated image at base and sets PC = base. |
| Warning | `ocuns-relocation-warning` | Shown when a relocated address would overflow 0xFF. |

Critical flows:
1. Assemble a program with a `call` at 0x00 → refs table lists that address.
2. Drag slider to 0x40 → only the absolute-address bytes change; opcode/d operand bytes remain byte-identical (verified by diff rows).
3. Click Apply → PC=0x40 and running produces the same I/O output as the unrelocated program.
4. Base above 0xE0 is blocked by the slider and would raise a warning if forced.
