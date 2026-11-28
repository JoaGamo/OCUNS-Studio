# Feature Map: Control Bar & Clock

Owner state: `src/App.tsx` (machine instance, clock interval). Owner view: `src/ui/ControlBar.tsx`.

Visible controls and stable selectors:

| Control | `data-testid` | Observable effect |
| --- | --- | --- |
| Assemble & Load | `ocuns-btn-assemble` | Assembles editor source; on success loads 256B image, sets PC to `.org` or 0, status RUNNING; on failure shows inline diagnostics and does not modify machine. |
| Preset select | `ocuns-preset-select` | Replaces editor text with one of 5 verified presets. |
| Reset | `ocuns-btn-reset` | Restores initial loaded image and state; cycles = 0. |
| Step back micro | `ocuns-btn-step-back-micro` | Restores previous snapshot; PC/IR/registers/RAM/buses update consistently. Disabled at snapshot 0. |
| Step back inst | `ocuns-btn-step-back-inst` | Rewinds to the micro-phase before the current instruction's FETCH_LOW. |
| Step micro | `ocuns-btn-step-micro` | Advances exactly one micro-phase and emits a `MicroStepTrace`. |
| Step inst | `ocuns-btn-step-inst` | Advances until the next FETCH_LOW (5 phases or until HALTED/WAITING_INPUT). |
| Run / Pause | `ocuns-btn-run` | Toggles continuous stepping at the selected frequency. Label changes Run ↔ Pause; `aria-pressed` reflects state. |
| Clock select | `ocuns-clock-select` | Values 1, 2, 5, 10, 50, 100, 500, 1000, instant. |
| Phase indicator | `ocuns-phase` | Text one of FETCH_L, FETCH_H, DECODE, EXEC, WB; active segment highlighted. |
| Cycle counter | `ocuns-cycle-count` | Integer number of completed instructions (incremented once per 5 micro-phases). |
| Status | `ocuns-status` | RUNNING, HALTED, WAITING_INPUT or ERROR. |
| I/O port select | `ocuns-io-port` | `0xFF`, `0xFE`, `off`. |

Critical flows:
1. Select preset → click Assemble & Load → status RUNNING, cycle 0, RAM shows code bytes.
2. Click Step micro five times → phase cycles FETCH_L→FETCH_H→DECODE→EXEC→WB and PC increments by 2 during FETCH_H.
3. Click Step back micro twice → PC/IR/RAM/phase equal the state after three steps.
4. Select 1000 Hz → Run → cycle counter increases; Pause → stops. No `useEffect` in components; the interval lives in `src/App.tsx` event handlers/hooks only.
