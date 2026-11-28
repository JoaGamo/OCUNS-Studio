import { driver } from 'driver.js';
import type { Config, DriveStep, Driver } from 'driver.js';

export const GUIDE_STEPS: readonly DriveStep[] = [
  {
    element: '[data-testid="ocuns-editor"]',
    popover: {
      title: 'Escribí tu programa',
      description:
        'Acá escribís código ensamblador OCUNS: mnemónicos, etiquetas terminadas en ":" y comentarios con ";". También podés cargar un ejemplo inicial con el selector de Programa.',
      side: 'right',
    },
  },
  {
    element: '[data-testid="ocuns-btn-assemble"]',
    popover: {
      title: 'Ensamblá y cargá',
      description:
        'Traduce tu código fuente a 256 bytes en RAM, construye el mapa de símbolos y líneas, inicializa el PC y muestra errores en línea si el código es inválido.',
      side: 'bottom',
    },
  },
  {
    element: '[data-testid="ocuns-btn-step-micro"]',
    popover: {
      title: 'Recorré la ejecución',
      description:
        'Usá Step Micro (+1 Micro), Step Inst (+1 Inst) o Run para ejecutar. El PC avanza durante el fetch, el camino de datos muestra pulsos de dirección, datos y control, y podés retroceder pasos.',
      side: 'bottom',
    },
  },
  {
    element: '[data-testid="ocuns-io-output"]',
    popover: {
      title: 'Entrada, salida y memoria',
      description:
        'El puerto 0xFF es E/S mapeada en memoria: la salida aparece acá en varios formatos, la entrada se habilita cuando el estado es WAITING_INPUT y la grilla de RAM muestra cada byte.',
      side: 'left',
    },
  },
] as const;

export type OcunsGuideOptions = Pick<Config, 'onDestroyed'>;

function shouldAnimateTour(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function createOcunsGuide(options?: OcunsGuideOptions): Driver {
  const allowMotion = shouldAnimateTour();
  const config: Config = {
    steps: [...GUIDE_STEPS],
    showProgress: true,
    progressText: '{{current}} de {{total}}',
    nextBtnText: 'Siguiente',
    prevBtnText: 'Anterior',
    doneBtnText: 'Listo',
    closeBtnLabel: 'Cerrar',
    allowClose: true,
    overlayClickBehavior: 'close',
    allowKeyboardControl: true,
    smoothScroll: allowMotion,
    animate: allowMotion,
    popoverClass: 'ocuns-tour',
    stagePadding: 8,
    stageRadius: 2,
    overlayColor: '#05070a',
    overlayOpacity: 0.72,
    ...(options?.onDestroyed ? { onDestroyed: options.onDestroyed } : {}),
  };

  return driver(config);
}
