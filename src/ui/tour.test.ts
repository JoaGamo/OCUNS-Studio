import { afterEach, describe, expect, it, vi } from 'vitest';
import { GUIDE_STEPS, createOcunsGuide } from './tour';

const KNOWN_TESTID_SELECTORS = new Set<string>([
  '[data-testid="ocuns-editor"]',
  '[data-testid="ocuns-btn-assemble"]',
  '[data-testid="ocuns-btn-step-micro"]',
  '[data-testid="ocuns-io-output"]',
]);

function countWords(text: string): number {
  return text
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0).length;
}

describe('OCUNS Studio onboarding guide (GUIDE_STEPS)', () => {
  it('defines exactly 4 onboarding steps', () => {
    expect(GUIDE_STEPS).toHaveLength(4);
  });

  it('targets unique selectors that all belong to the four known OCUNS testids', () => {
    const selectors = GUIDE_STEPS.map((step) => step.element);
    for (const selector of selectors) {
      expect(typeof selector).toBe('string');
      expect(KNOWN_TESTID_SELECTORS.has(selector as string)).toBe(true);
    }
    expect(new Set(selectors).size).toBe(GUIDE_STEPS.length);
  });

  it('starts the tour on the assembly editor', () => {
    expect(GUIDE_STEPS[0].element).toBe('[data-testid="ocuns-editor"]');
    expect(GUIDE_STEPS[0].popover?.side).toBe('right');
  });

  it('provides non-empty Spanish titles and concrete descriptions with at least 4 words', () => {
    const spanishMarker = /[áéíóúñÁÉÍÓÚÑ]|\b(tu|el|la|en|con|para|de|los|las|y|es)\b/i;

    for (const step of GUIDE_STEPS) {
      const title = step.popover?.title ?? '';
      const description = step.popover?.description ?? '';

      expect(title.trim().length).toBeGreaterThan(0);
      expect(description.trim().length).toBeGreaterThan(0);
      expect(countWords(description)).toBeGreaterThanOrEqual(4);
      expect(countWords(`${title} ${description}`)).toBeGreaterThanOrEqual(4);
      expect(spanishMarker.test(title)).toBe(true);
      expect(spanishMarker.test(description)).toBe(true);
    }
  });

  it('creates a configured driver instance safely without a browser window', () => {
    const instance = createOcunsGuide();
    const cfg = instance.getConfig();

    expect(cfg.steps).toHaveLength(4);
    expect(cfg.showProgress).toBe(true);
    expect(cfg.progressText).toBe('{{current}} de {{total}}');
    expect(cfg.nextBtnText).toBe('Siguiente');
    expect(cfg.prevBtnText).toBe('Anterior');
    expect(cfg.doneBtnText).toBe('Listo');
    expect(cfg.closeBtnLabel).toBe('Cerrar');
    expect(cfg.allowClose).toBe(true);
    expect(cfg.overlayClickBehavior).toBe('close');
    expect(cfg.allowKeyboardControl).toBe(true);
    expect(cfg.smoothScroll).toBe(true);
    expect(cfg.animate).toBe(true);
    expect(cfg.popoverClass).toBe('ocuns-tour');
    expect(cfg.stagePadding).toBe(8);
    expect(cfg.stageRadius).toBe(2);
  });

  describe('reduced-motion and lifecycle config', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('disables both animate and smoothScroll when prefers-reduced-motion matches', () => {
      const matchMedia = vi.fn().mockReturnValue({ matches: true });
      vi.stubGlobal('window', { matchMedia });

      const cfg = createOcunsGuide().getConfig();

      expect(matchMedia).toHaveBeenCalledTimes(1);
      expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
      expect(cfg.animate).toBe(false);
      expect(cfg.smoothScroll).toBe(false);
    });

    it('enables both animate and smoothScroll when prefers-reduced-motion does not match', () => {
      const matchMedia = vi.fn().mockReturnValue({ matches: false });
      vi.stubGlobal('window', { matchMedia });

      const cfg = createOcunsGuide().getConfig();

      expect(matchMedia).toHaveBeenCalledTimes(1);
      expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
      expect(cfg.animate).toBe(true);
      expect(cfg.smoothScroll).toBe(true);
    });

    it('forwards onDestroyed callback and allows invoking it', () => {
      const onDestroyed = vi.fn();
      const instance = createOcunsGuide({ onDestroyed });
      const cfg = instance.getConfig();

      expect(cfg.onDestroyed).toBe(onDestroyed);
      cfg.onDestroyed?.(undefined, GUIDE_STEPS[0], {
        config: cfg,
        state: {},
        driver: instance,
        index: 0,
      });
      expect(onDestroyed).toHaveBeenCalledTimes(1);
    });
  });
});
