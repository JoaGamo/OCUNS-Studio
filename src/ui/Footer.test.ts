// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Footer, {
  AUTHOR,
  FOOTER_PREFIX,
  FOOTER_SUFFIX,
  FOOTER_TEXT,
  GITHUB_URL,
} from './Footer';

function renderFooterDocument(): Document {
  const html = renderToStaticMarkup(createElement(Footer));
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('OCUNS Studio attribution footer constants', () => {
  it('exports the exact attribution copy composed from shared parts', () => {
    expect(FOOTER_TEXT).toBe(`${FOOTER_PREFIX}${AUTHOR}${FOOTER_SUFFIX}`);
    expect(FOOTER_TEXT).toBe(
      'Hecho por Joaquín Gamonal, Est. Ing. Sistemas (UNS) · CACIC 2011 · 2026',
    );
  });

  it('exports the expected GitHub profile URL', () => {
    expect(GITHUB_URL).toBe('https://github.com/JoaGamo');
  });

  it('includes the author name, degree program, university, and CACIC/year metadata', () => {
    expect(FOOTER_TEXT).toContain('Joaquín Gamonal');
    expect(FOOTER_TEXT).toContain('Est. Ing. Sistemas');
    expect(FOOTER_TEXT).toContain('UNS');
    expect(FOOTER_TEXT).toContain('CACIC 2011');
    expect(FOOTER_TEXT).toContain('2026');
  });
});

describe('OCUNS Studio attribution footer rendered markup', () => {
  it('renders the footer element with textContent matching FOOTER_TEXT', () => {
    const doc = renderFooterDocument();
    const footer = doc.querySelector('[data-testid="ocuns-footer"]');

    expect(footer).not.toBeNull();
    expect(footer?.tagName).toBe('FOOTER');
    expect(footer?.textContent).toBe(FOOTER_TEXT);
  });

  it('renders the GitHub link with expected attributes and accessible label', () => {
    const doc = renderFooterDocument();
    const link = doc.querySelector('[data-testid="ocuns-footer-github"]');

    expect(link).not.toBeNull();
    expect(link?.tagName).toBe('A');
    expect(link?.textContent).toBe(AUTHOR);
    expect(link?.getAttribute('href')).toBe(GITHUB_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');

    const ariaLabel = link?.getAttribute('aria-label') ?? '';
    expect(ariaLabel.trim().length).toBeGreaterThan(0);
    expect(ariaLabel).toContain('GitHub');
  });

  it('renders the decorative inline Companion Cube SVG with a viewBox', () => {
    const doc = renderFooterDocument();
    const cube = doc.querySelector('[data-testid="ocuns-footer-cube"]');

    expect(cube).not.toBeNull();
    expect(cube?.tagName.toLowerCase()).toBe('svg');
    expect(cube?.getAttribute('aria-hidden')).toBe('true');

    const viewBox = cube?.getAttribute('viewBox') ?? '';
    expect(viewBox.trim().length).toBeGreaterThan(0);
  });
});
