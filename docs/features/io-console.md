# Feature Map: I/O Console (Trap Terminal)

Owner state: `src/App.tsx` (output log, pending input, queue, format flags). Owner view: `src/ui/IoConsole.tsx`.

Stable selectors:

| Control | `data-testid` | Observable effect |
| --- | --- | --- |
| Output log | `ocuns-io-output` | One row per `writeMem(ioPort, value)`. |
| Output row | `ocuns-io-row-N` | Shows `0xHH  UDEC  DEC±  'c'` per enabled format. |
| Input | `ocuns-io-input` | Accepts `0xHH`, decimal, signed decimal. |
| Submit input | `ocuns-io-submit` | Feeds value to CPU waiting on `readMem(ioPort)`; resumes execution. |
| Status | `ocuns-io-status` | `IDLE`, `WAITING_INPUT`, `READY`. |
| Format toggle DEC± | `ocuns-fmt-signed` | Enables signed decimal column. |
| Format toggle UDEC | `ocuns-fmt-unsigned` | Enables unsigned decimal column. |
| Format toggle HEX | `ocuns-fmt-hex` | Enables hex column. |
| Format toggle ASCII | `ocuns-fmt-ascii` | Enables printable ASCII column. |
| Preload queue | `ocuns-io-queue` | Comma-separated values used automatically by traps. |

Critical flows:
1. Load Sumador preset → Assemble → Run → status `WAITING_INPUT` and focus moves to `ocuns-io-input`.
2. Submit `5`, `7`, `0` → the log shows the running total and final `12 (0x0C)`; CPU ends `HALTED`.
3. Write `0xFF` to the port → output row includes non-printable placeholder for ASCII.
4. Ports `0xFF`, `0xFE` or off are selectable in the control bar; with off, no trap is generated.
