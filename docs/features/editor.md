# Feature Map: Assembly Editor & Object Code

Owner state: `src/App.tsx` holds `source`, `assemblyResult`, `breakpoints`, `currentLine`. Owner views: `src/ui/Editor.tsx`, `src/ui/ObjectCode.tsx`, `src/ui/Symbols.tsx`.

Visible controls and stable selectors:

| Control | `data-testid` | Observable effect |
| --- | --- | --- |
| Editor textarea | `ocuns-editor` | Accepts OCUNS assembly; updates source state. |
| Gutter line N | `ocuns-breakpoint-gutter-line-N` | Click toggles breakpoint; filled dot when active. |
| Editor line N | `ocuns-editor-line-N` | Highlighted when `currentLine` matches; red underline when diagnostic on that line. |
| Diagnostic list | `ocuns-diagnostics` | Each item shows `line:column — message`. |
| Object code tab | `ocuns-tab-object` | Switches right panel to hex + disassembly. |
| Symbols tab | `ocuns-tab-symbols` | Switches to label → address table. |
| Object code rows | `ocuns-obj-row-N` | `addr  bytes  mnemonic operands`. |
| Symbol rows | `ocuns-symbol-NAME` | `NAME = 0xNN`. |

Critical flows:
1. Type `lda R1, 2A` (bare hex source literal) → Assemble & Load → object row `0x00 2A 81 lda R1, 0x2A` (disassembled view keeps the `0x` prefix).
2. Bad offset `load R1, 9(R2)` → diagnostics include the line and the message "offset out of [-8,+7]"; no image is loaded.
3. Breakpoint on line 3 → Run → execution stops with the next FETCH_LOW at that line; status remains RUNNING and the line is highlighted.
4. Step into `call sub` → the editor highlights the target line via the source map after the jump.
