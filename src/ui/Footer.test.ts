// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Footer, {
  AUTHOR,
  FOOTER_PREFIX,
  FOOTER_SEPARATOR,
  FOOTER_SUFFIX,
  FOOTER_TEXT,
  GITHUB_URL,
  PAPER_LABEL,
  PAPER_URL,
  YEAR,
} from './Footer';

function renderFooterDocument(): Document {
  const html = renderToStaticMarkup(createElement(Footer));
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('OCUNS Studio attribution footer constants', () => {
  it('exports the exact attribution copy composed from shared parts', () => {
    expect(FOOTER_TEXT).toBe(
      `${FOOTER_PREFIX}${AUTHOR}${FOOTER_SUFFIX}${FOOTER_SEPARATOR}${PAPER_LABEL}${FOOTER_SEPARATOR}${YEAR}`,
    );
    expect(FOOTER_TEXT).toBe(
      'Hecho por Joaquín Gamonal, Estudiante de Ing. Sistemas (UNS) · CACIC 2011 · 2026',
    );
    expect(PAPER_LABEL).toBe('CACIC 2011');
    expect(YEAR).toBe('2026');
  });

  it('exports the expected external profile and paper URLs', () => {
    expect(GITHUB_URL).toBe('https://github.com/JoaGamo');
    expect(PAPER_URL).toBe('https://sedici.unlp.edu.ar/handle/10915/18714');
  });

  it('includes the author name, degree program, university, and CACIC/year metadata', () => {
    expect(FOOTER_TEXT).toContain('Joaquín Gamonal');
    expect(FOOTER_TEXT).toContain('Estudiante de Ing. Sistemas');
    expect(FOOTER_TEXT).not.toContain('Est. Ing.');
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

  it('renders the GitHub and CACIC 2011 links with expected attributes and accessible labels', () => {
    const doc = renderFooterDocument();
    const links = doc.querySelectorAll('a');
    expect(links).toHaveLength(2);

    const githubLink = doc.querySelector('[data-testid="ocuns-footer-github"]');
    expect(githubLink).not.toBeNull();
    expect(githubLink?.tagName).toBe('A');
    expect(githubLink?.textContent).toBe(AUTHOR);
    expect(githubLink?.getAttribute('href')).toBe(GITHUB_URL);
    expect(githubLink?.getAttribute('target')).toBe('_blank');
    expect(githubLink?.getAttribute('rel')).toBe('noopener noreferrer');

    const githubAriaLabel = githubLink?.getAttribute('aria-label') ?? '';
    expect(githubAriaLabel.trim().length).toBeGreaterThan(0);
    expect(githubAriaLabel).toContain(AUTHOR);
    expect(githubAriaLabel).toContain('GitHub');
    expect(githubAriaLabel).toContain('nueva pestaña');

    const paperLink = doc.querySelector('[data-testid="ocuns-footer-paper"]');
    expect(paperLink).not.toBeNull();
    expect(paperLink?.tagName).toBe('A');
    expect(paperLink?.textContent).toBe(PAPER_LABEL);
    expect(paperLink?.getAttribute('href')).toBe(PAPER_URL);
    expect(paperLink?.getAttribute('target')).toBe('_blank');
    expect(paperLink?.getAttribute('rel')).toBe('noopener noreferrer');

    const paperAriaLabel = paperLink?.getAttribute('aria-label') ?? '';
    expect(paperAriaLabel.trim().length).toBeGreaterThan(0);
    expect(paperAriaLabel).toContain(PAPER_LABEL);
    expect(paperAriaLabel).toContain('nueva pestaña');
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
