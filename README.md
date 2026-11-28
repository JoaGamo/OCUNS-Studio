# OCUNS Studio

OCUNS Studio es un simulador interactivo de Organización y Arquitectura de Computadoras, 100% client-side, creado para ayudar a estudiantes de la UNS (Universidad Nacional del Sur) a estudiar la arquitectura educativa OCUNS directamente desde el navegador.

Permite escribir código ensamblador, ensamblarlo en memoria, ejecutar cada instrucción paso a paso por micro-fase, inspeccionar registros y RAM en tiempo real, y observar la actividad de los buses en el camino de datos.

![OCUNS Studio: simulador, ensamblador y debugger para Arquitectura de Computadoras](public/og-image.png)

## Base teórica

El simulador implementa la arquitectura propuesta en el artículo:

> Pablo M. Davicino, Alejandro G. Stankevicius y Rafael B. García, *"OCUNS: una arquitectura para la enseñanza de tópicos de Organización y Arquitectura de Computadoras"*, CACIC 2011, Universidad Nacional del Sur.
> Disponible en: https://sedici.unlp.edu.ar/handle/10915/18714

### Correcciones respecto del paper

Para mantener consistencia entre la especificación, el ensamblador y la simulación, OCUNS Studio aplica tres precisiones documentadas:

- **`jg` y `rsh` con operando de 8 bits con signo**: las evaluaciones de signo en `jg` y el desplazamiento aritmético en `rsh` operan sobre valores de 8 bits en complemento a dos.
- **Asimetría del operando en `store`**: a diferencia de `load Rd, off(Rs)` (donde el primer operando es el destino y el registro base va entre paréntesis), en `store Rs, off(Rd)` el primer operando es el registro con el valor a guardar y el registro base va entre paréntesis.
- **Sintaxis hexadecimal sin prefijo en el código fuente**: todos los literales numéricos del ensamblador se escriben en hexadecimal pelado (`FF`, `0A`, `-2`), nunca con prefijo `0x`.

## Funcionalidades

### CPU y arquitectura simulada

- **Memoria RAM**: 256 bytes direccionados por byte (`00` a `FF`).
- **Banco de registros**: 16 registros de 8 bits (`R0` a `RF`), con `RF` cableado a cero.
- **Formato de instrucciones**: instrucciones de 16 bits almacenadas en memoria en orden little-endian, con 16 opcodes (`add`, `sub`, `and`, `xor`, `lsh`, `rsh`, `load`, `store`, `lda`, `jz`, `jg`, `call`, `jmp`, `inc`, `dec`, `hlt`).
- **Ejecución por micro-fases**: ciclo dividido en 5 micro-fases (`FETCH_LOW`, `FETCH_HIGH`, `DECODE`, `EXECUTE`, `WRITEBACK`) con telemetría de buses de dirección, datos y control mediante `MicroStepTrace`.
- **Viaje en el tiempo**: historial de hasta 2000 snapshots para retroceder tanto por micro-fase como por instrucción completa.
- **E/S mapeada en memoria**: puerto configurable en `0xFF`, `0xFE` o desactivado.

### Ensamblador, depuración e interfaz

- **Ensamblador de dos pasadas**: soporte para literales hex sin prefijo, etiquetas, comentarios con `;`, directivas `.org`, `.byte` y `.word`, tabla de símbolos y mapa de fuente (línea a dirección y viceversa).
- **Herramientas de análisis**: relocador de código objeto y desensamblador integrado.
- **Depuración interactiva**: breakpoints por línea del editor y edición en caliente de celdas de RAM y registros.
- **Presets verificados**: 5 programas listos para cargar y probar (*Adder*, *Shift-and-Add Multiply*, *Stack Subroutine*, *Recursive Countdown* y *Relocation Demo*).
- **Interfaz y guía**: interfaz oscura tipo banco de instrumentos con una guía integrada de 4 pasos en español construida con Driver.js.

## Arquitectura del proyecto

Stack técnico: **Vite 7**, **React 19**, **TypeScript strict**, **Tailwind v4**, **Vitest 3** y **Driver.js 1.14**.

El código fuente en `src/` se organiza en cinco capas con separación entre lógica de simulación e interfaz:

- `src/core`: definición de la ISA (`isa.ts`), tipos (`types.ts`), unidad aritmético-lógica (`alu.ts`) y núcleo de CPU con micro-fases, snapshots y trazas (`cpu.ts`).
- `src/assembler`: ensamblador de dos pasadas (`assembler.ts`), desensamblador (`disassembler.ts`) y relocador (`relocator.ts`).
- `src/presets`: catálogo de los 5 programas verificados (`index.ts`) y sus pruebas de integración.
- `src/hooks`: hooks de React para el reloj de ejecución (`useCpuClock.ts`) y la guía interactiva (`useOcunsGuide.ts`).
- `src/ui`: componentes del banco de instrumentos (barra de control, editor, camino de datos, registros, grilla de RAM, consola de E/S, tabla de símbolos, código objeto, relocador, pie de página y configuración del tour con Driver.js).

## Cómo ejecutarlo

Requiere Node.js (versión 22 en CI) y npm. Desde la raíz del repositorio:

```bash
npm ci
```

Comandos disponibles:

- `npm run dev`: inicia el servidor de desarrollo de Vite.
- `npm test`: ejecuta la suite completa de tests con Vitest (83 tests en 8 archivos).
- `npm run build`: verifica tipos con TypeScript (`tsc -b`) y genera el bundle de producción en `dist/`.
- `npm run preview`: previsualiza localmente el contenido compilado en `dist/`.

## Uso básico

1. Seleccioná uno de los 5 presets desde el selector de programa o escribí tu propio código en el editor. Si necesitás un recorrido inicial, abrí la guía integrada de 4 pasos desde la barra de control.
2. Presioná **Ensamblar y cargar** para traducir el código a bytes en la RAM de 256 bytes, poblar la tabla de símbolos y ubicar el `PC` al inicio. Si hay errores de sintaxis, se reportan con línea y columna.
3. Ejecutá el programa con paso por micro-fase (`FETCH_LOW` a `WRITEBACK`), paso por instrucción o ejecución continua a la frecuencia elegida. Podés colocar breakpoints y retroceder pasos con el historial de snapshots.
4. Inspeccioná y editá en caliente registros o posiciones de RAM según necesites. Cuando el programa lea del puerto configurado (`0xFF` o `0xFE`), la CPU queda en estado `WAITING_INPUT` hasta ingresar un valor en la consola de E/S.

## Sintaxis del ensamblador

Reglas principales aceptadas por el ensamblador de dos pasadas:

- **Comentarios**: todo texto desde `;` hasta el final de la línea se ignora.
- **Etiquetas**: identificadores terminados en `:` (por ejemplo, `BUCLE:`). No distinguen mayúsculas de minúsculas al resolverse.
- **Registros**: `R0` a `RF` (`R10` a `R15` también se aceptan como alias de `RA` a `RF`). El registro `RF` está cableado a cero; escribir en él no altera su valor y puede usarse con `jz RF, ETIQUETA` para saltos incondicionales.
- **Literales numéricos**: siempre en hexadecimal sin prefijo (`00`, `0A`, `FF`, `-2`). No uses prefijo `0x` ni `0b`; el ensamblador rechaza `0xFF` y exige `FF`.
- **Directivas**:
  - `.org <dir>`: posiciona el contador de ensamblado en una dirección de `00` a `FF`.
  - `.byte <v1>, <v2>, ...`: emite uno o más bytes en memoria.
  - `.word <v1>, <v2>, ...`: emite uno o más valores de 16 bits en formato little-endian (byte bajo primero, byte alto después).
- **Acceso a memoria**: `load Rd, off(Rs)` carga desde `Rs + off` hacia `Rd`; `store Rs, off(Rd)` escribe `Rs` en la dirección `Rd + off` (desplazamiento `off` de 4 bits con signo, de `-8` a `7`).

Ejemplo válido completo:

```asm
; Suma dos bytes en memoria y envía el resultado al puerto FF
.org 00
INICIO:
    lda R2, DATOS       ; R2 = dirección de la etiqueta DATOS (20)
    lda RE, FF          ; RE = dirección del puerto de E/S mapeado
    load R0, 0(R2)      ; R0 = primer byte (0A)
    load R1, 1(R2)      ; R1 = segundo byte (14)
    add R0, R0, R1      ; R0 = R0 + R1 (1E)
    jz RF, SALIDA       ; salto incondicional usando RF cableado a cero

SALIDA:
    store R0, 0(RE)     ; escribe R0 en el puerto apuntado por RE
    hlt                 ; detiene la ejecución

.org 20
DATOS:
    .byte 0A, 14        ; bytes en direcciones 20 y 21
PALABRA:
    .word 1234          ; 16 bits little-endian: 34 en 22, 12 en 23
```

## Verificación

La verificación local y en integración continua cubre la ISA, la ALU, la CPU, el ensamblador, los presets y los componentes críticos de interfaz:

- **Suite de tests**: `npm test` ejecuta 83 tests distribuidos en 8 archivos (`src/core/alu.test.ts`, `src/core/isa.test.ts`, `src/core/cpu.test.ts`, `src/assembler/assembler.test.ts`, `src/presets/presets.test.ts`, `src/ui/Datapath.test.ts`, `src/ui/Footer.test.ts`, `src/ui/tour.test.ts`).
- **Compilación estricta**: `npm run build` valida el tipado estricto de TypeScript y empaqueta la aplicación.
- **Integración continua**: el workflow `.github/workflows/ci.yml` ejecuta `npm ci`, `npm test` y `npm run build` en cada `push` a `main`, `feat/**` y `fix/**`, así como en `pull_request` hacia `main`.

## Deploy

La instancia pública se encuentra disponible en:

https://ocuns.gamopc.com.ar/

Al ser una aplicación 100% client-side sin backend, el despliegue consiste en servir los archivos estáticos generados por `npm run build` dentro de `dist/`. Los releases del proyecto publican los artefactos compilados de `dist/`.

## Analítica opcional (Umami)

La analítica de visitas es completamente opcional y viene **desactivada por defecto**.

- Para habilitarla en tiempo de compilación es necesario definir **ambas** variables de entorno: `VITE_UMAMI_SCRIPT_URL` (solo URL `https://`) y `VITE_UMAMI_ID`.
- Si falta cualquiera de las dos variables, el build generado en `dist/` no contiene ningún código de seguimiento ni el aviso de analítica.
- Cuando está habilitada, solo registra vistas de página de forma anónima, sin cookies y respetando `Do Not Track`.
- Los builds de producción los realiza Cloudflare con estas variables configuradas en su panel de control.

Ejemplo de build con analítica habilitada:

```bash
VITE_UMAMI_SCRIPT_URL="https://analytics.example.com/script.js" \
VITE_UMAMI_ID="00000000-0000-0000-0000-000000000000" \
npm run build
```

## Créditos

Desarrollado por **Joaquín Gamonal**, estudiante de Ingeniería en Sistemas de la Universidad Nacional del Sur (UNS).

Basado en la arquitectura educativa OCUNS creada por Pablo M. Davicino, Alejandro G. Stankevicius y Rafael B. García (CACIC 2011, UNS).

## Licencia

Licensed under MIT, including all previous versions of this repository.
