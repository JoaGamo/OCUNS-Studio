export interface Preset {
  id: string;
  title: string;
  description: string;
  source: string;
  ioPort: 0xFF | 0xFE | null;
}

export const PRESETS: Preset[] = [
  {
    id: 'adder',
    title: 'Sumador (Fig. 2 del artículo)',
    description:
      'Lee enteros desde el puerto de E/S 0xFF hasta recibir 0, acumula la suma en R0, emite el total y se detiene.',
    ioPort: 0xFF,
    source: `; Sumador (Fig. 2 del artículo OCUNS)
; Lee enteros desde el puerto FF hasta 0, suma en R0 y emite el resultado.
.org 00
START:
    lda R0, 00          ; R0 = 0 (acumulador)
    lda RE, FF          ; RE = FF (puerto de E/S mapeado en memoria)
LOOP:
    load R1, 0(RE)      ; lee el siguiente entero desde el puerto FF
    jz R1, DONE         ; detiene al leer 0
    add R0, R0, R1      ; R0 = R0 + R1
    jz RF, LOOP         ; salto incondicional (RF está cableado a 0)
DONE:
    store R0, 0(RE)     ; emite la suma final al puerto FF
    hlt
`,
  },
  {
    id: 'multiply',
    title: 'Multiplicación por desplazamiento y suma',
    description:
      'Lee dos enteros positivos desde el puerto 0xFF y los multiplica por desplazamiento y suma sin instrucción de multiplicación.',
    ioPort: 0xFF,
    source: `; Multiplicador por desplazamiento y suma
; Lee dos enteros positivos desde el puerto FF, calcula el producto en R0 y emite el resultado.
.org 00
START:
    lda RE, FF          ; RE = FF (puerto de E/S)
    lda R1, 01          ; R1 = 01 (constante de desplazamiento y prueba de bit)
    lda R0, 00          ; R0 = 0 (acumulador del producto)
    load R2, 0(RE)      ; R2 = multiplicando
    load R3, 0(RE)      ; R3 = multiplicador
LOOP:
    jz R3, DONE         ; termina cuando el multiplicador llega a 0
    and R4, R3, R1      ; prueba el bit 0 del multiplicador
    jz R4, SKIP_ADD     ; omite la suma si el bit 0 es 0
    add R0, R0, R2      ; producto += multiplicando
SKIP_ADD:
    lsh R2, R2, R1      ; multiplicando <<= 1
    rsh R3, R3, R1      ; multiplicador >>= 1
    jz RF, LOOP         ; siguiente bit
DONE:
    store R0, 0(RE)     ; emite el producto al puerto FF
    hlt
`,
  },
  {
    id: 'stack-subroutine',
    title: 'Subrutina con pila',
    description:
      'Mantiene una pila por software descendente en RE desde 0xFE (puerto 0xFF libre para E/S) y llama dos veces a una subrutina que duplica el valor.',
    ioPort: 0xFF,
    source: `; Demo de subrutina con pila
; Usa RE como puntero de pila descendente en FE; el puerto FF maneja la E/S.
; Llama a DOUBLE dos veces sobre R0 = 5 -> 10 -> 20 y luego emite 20.
.org 00
MAIN:
    lda RE, FE          ; RE = puntero de pila (FE es RAM libre)
    lda RD, FF          ; RD = dirección del puerto de E/S
    lda R0, 05          ; R0 = valor inicial (5)
    call R1, DOUBLE     ; 1.ª llamada -> R0 = 10
    call R1, DOUBLE     ; 2.ª llamada -> R0 = 20
    store R0, 0(RD)     ; emite el resultado final (20) al puerto FF
    hlt

DOUBLE:
    store R1, 0(RE)     ; apila la dirección de retorno en SP
    dec RE              ; SP--
    add R0, R0, R0      ; R0 = R0 * 2
    inc RE              ; SP++
    load R1, 0(RE)      ; desapila la dirección de retorno desde SP
    jmp R1              ; retorna al llamador
`,
  },
  {
    id: 'recursive-countdown',
    title: 'Cuenta regresiva recursiva',
    description:
      'Cuenta hacia atrás de forma recursiva apilando direcciones de retorno en la pila RE, carga un valor marcador en el caso base y desenrolla la pila.',
    ioPort: 0xFF,
    source: `; Cuenta regresiva recursiva
; Hace recursión desde R2 = 4 hasta 0, guardando las direcciones de retorno en la pila RE.
; Emite 4, 3, 2, 1 al descender, carga el marcador 42 en el caso base, desenrolla y emite 42.
.org 00
MAIN:
    lda RE, FE          ; RE = puntero de pila
    lda RD, FF          ; RD = dirección del puerto de E/S
    lda R2, 04          ; R2 = profundidad inicial de la cuenta regresiva
    call R1, COUNTDOWN  ; inicia la recursión
    store R0, 0(RD)     ; emite el marcador del caso base (42)
    hlt

COUNTDOWN:
    store R1, 0(RE)     ; apila la dirección de retorno
    dec RE              ; SP--
    jz R2, BASE         ; caso base cuando R2 == 0
    store R2, 0(RD)     ; emite la profundidad actual
    dec R2              ; profundidad - 1
    call R1, COUNTDOWN  ; llamada recursiva
    jz RF, RETURN       ; desenrolla el marco

BASE:
    lda R0, 42          ; valor marcador del caso base

RETURN:
    inc RE              ; SP++
    load R1, 0(RE)      ; desapila la dirección de retorno
    jmp R1              ; retorna al llamador
`,
  },
  {
    id: 'relocation-demo',
    title: 'Demo de relocalización',
    description:
      'Usa un call absoluto en 0x00 y una referencia absoluta de etiqueta con lda para que relocalizar a la base 0x40 produzca una salida idéntica.',
    ioPort: 0xFF,
    source: `; Demo de relocalización
; Coloca un call absoluto en 00 y carga una etiqueta de datos con lda.
; Relocalizar a la base 40 y ejecutar desde PC = 40 produce una salida idéntica (42).
.org 00
START:
    call R1, COMPUTE    ; 00: call absoluto (relocalizable)
    lda RE, FF          ; 02: constante de puerto de E/S (no relocalizada)
    store R0, 0(RE)     ; 04: emite la suma calculada (42)
    hlt                 ; 06: detener

COMPUTE:
    lda R2, DATA        ; 08: puntero de datos absoluto (relocalizable)
    load R3, 0(R2)      ; 0A: carga el primer byte (19)
    load R4, 1(R2)      ; 0C: carga el segundo byte (23)
    add R0, R3, R4      ; 0E: R0 = 19 + 23 = 42
    jmp R1              ; 10: retorna al llamador

DATA:
    .byte 13, 17        ; 12..13: operandos (19, 23 dec)
`,
  },
];
