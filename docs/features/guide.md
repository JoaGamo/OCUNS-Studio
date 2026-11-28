# Feature Map: Onboarding Guide (`¿Cómo usar?`)

Owner state: `src/hooks/useOcunsGuide.ts` (holds active `driver.js` instance in a ref and destroys it on unmount), wired in `src/App.tsx`. Tour step definitions and driver factory: `src/ui/tour.ts`. Trigger view: `src/ui/ControlBar.tsx`. Theme: `.ocuns-tour` in `src/ui/styles.css`.

Visible control and stable selector:

| Control | `data-testid` | Observable effect |
| --- | --- | --- |
| `¿Cómo usar?` button | `ocuns-btn-guide` | Located in the left control group immediately after Reset (`ocuns-btn-reset`); opens the 4-step interactive onboarding tour (`popoverClass: 'ocuns-tour'`). Destroys any prior tour instance before starting a fresh run. |

Tour steps (all copy in Spanish, progress indicator `{{current}} de {{total}}`):

| Step | Target selector | Side | Title | Copy summary |
| --- | --- | --- | --- | --- |
| 1 | `[data-testid="ocuns-editor"]` | `right` | Escribí tu programa | Explains the OCUNS assembly editor (mnemonics, labels ending in `:`, comments with `;`) and loading starting examples with the preset selector. |
| 2 | `[data-testid="ocuns-btn-assemble"]` | `bottom` | Ensamblá y cargá | Explains assembling source into 256 bytes in RAM, building the symbol/source map, setting PC, and reporting inline diagnostics when invalid. |
| 3 | `[data-testid="ocuns-btn-step-micro"]` | `bottom` | Recorré la ejecución | Explains Step Micro, Step Inst, and Run controls, PC advancing during fetch, datapath address/data/control pulses, and stepping backwards. |
| 4 | `[data-testid="ocuns-io-output"]` | `left` | Entrada, salida y memoria | Explains memory-mapped I/O on port `0xFF`, multi-format output inspection, input entry when status is `WAITING_INPUT`, and byte inspection in the RAM grid. |

Critical flow:
1. Click `¿Cómo usar?` (`ocuns-btn-guide`) → tour opens highlighting `[data-testid="ocuns-editor"]` with progress `1 de 4`.
2. Navigate through all 4 steps via `Siguiente` / `Anterior` buttons or keyboard arrows (`ArrowRight` / `ArrowLeft`).
3. Finish with `Listo` on step 4, or close at any step via the close button, clicking the overlay, or pressing `ESC` → tour closes cleanly, `onDestroyed` clears the ref, and unmounting destroys any active instance.
