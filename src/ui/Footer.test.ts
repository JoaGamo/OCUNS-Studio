import { describe, expect, it } from 'vitest';
import { FOOTER_TEXT, GITHUB_URL } from './Footer';

describe('OCUNS Studio attribution footer constants', () => {
  it('exports the exact attribution copy', () => {
    expect(FOOTER_TEXT).toBe(
      'Hecho por Joaquín Gamonal, Estudiante de Ing. Sistemas (UNS)',
    );
  });

  it('exports the expected GitHub profile URL', () => {
    expect(GITHUB_URL).toBe('https://github.com/JoaGamo');
  });

  it('includes the author name, degree program, and university', () => {
    expect(FOOTER_TEXT).toContain('Joaquín Gamonal');
    expect(FOOTER_TEXT).toContain('Estudiante de Ing. Sistemas');
    expect(FOOTER_TEXT).toContain('UNS');
  });
});
