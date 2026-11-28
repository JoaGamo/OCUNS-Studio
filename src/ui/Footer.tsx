/// <reference types="vite/client" />
import { useCallback, useRef, useState } from 'react';
import { useDismissablePopover } from '../hooks/usePrivacyPopover';

export const GITHUB_URL = 'https://github.com/JoaGamo';
export const PAPER_URL = 'https://sedici.unlp.edu.ar/handle/10915/18714';
export const FOOTER_PREFIX = 'Hecho por ';
export const AUTHOR = 'Joaquín Gamonal';
export const FOOTER_SUFFIX = ', Estudiante de Ing. Sistemas (UNS)';
export const FOOTER_SEPARATOR = ' · ';
export const PAPER_LABEL = 'CACIC 2011';
export const YEAR = '2026';
export const FOOTER_TEXT = `${FOOTER_PREFIX}${AUTHOR}${FOOTER_SUFFIX}${FOOTER_SEPARATOR}${PAPER_LABEL}${FOOTER_SEPARATOR}${YEAR}`;

const ANALYTICS_ENABLED = !!(
  import.meta.env.VITE_UMAMI_SCRIPT_URL && import.meta.env.VITE_UMAMI_ID
);

export default function Footer() {
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const closePrivacy = useCallback(() => {
    setPrivacyOpen(false);
  }, []);

  const togglePrivacy = useCallback(() => {
    setPrivacyOpen((prev) => !prev);
  }, []);

  useDismissablePopover(
    ANALYTICS_ENABLED && privacyOpen,
    closePrivacy,
    buttonRef,
    popoverRef,
  );

  return (
    <footer data-testid="ocuns-footer" className="ocuns-footer">
      {ANALYTICS_ENABLED && (
        <div
          ref={popoverRef}
          id="ocuns-privacy-popover"
          role="note"
          data-testid="ocuns-privacy-popover"
          className="ocuns-footnote-popover"
          hidden={!privacyOpen}
        >
          Este sitio cuenta visitas de forma anónima, sin cookies ni datos personales. Las estadísticas se guardan en un servidor propio y no se comparten con terceros.
        </div>
      )}
      <p className="ocuns-footer__copy">
        <svg
          data-testid="ocuns-footer-cube"
          className="ocuns-footer__cube"
          width={18}
          height={18}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          {/* Top isometric face */}
          <polygon
            points="3,8 8,3 21,3 16,8"
            fill="var(--bus-ctrl-bright)"
            fillOpacity="0.22"
            stroke="var(--ink-secondary)"
            strokeOpacity="0.8"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Right isometric face */}
          <polygon
            points="16,8 21,3 21,16 16,21"
            fill="var(--bus-ctrl-tint)"
            fillOpacity="0.7"
            stroke="var(--ink-secondary)"
            strokeOpacity="0.8"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Front face */}
          <polygon
            points="3,8 16,8 16,21 3,21"
            fill="var(--bus-ctrl-tint)"
            stroke="var(--ink-secondary)"
            strokeOpacity="0.85"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Subtle Companion Cube edge grooves on front face */}
          <line
            x1="9.5"
            y1="8.5"
            x2="9.5"
            y2="10.4"
            stroke="var(--bus-ctrl-bright)"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
          <line
            x1="9.5"
            y1="18.6"
            x2="9.5"
            y2="20.5"
            stroke="var(--bus-ctrl-bright)"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
          <line
            x1="3.5"
            y1="14.5"
            x2="5.4"
            y2="14.5"
            stroke="var(--bus-ctrl-bright)"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
          <line
            x1="13.6"
            y1="14.5"
            x2="15.5"
            y2="14.5"
            stroke="var(--bus-ctrl-bright)"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
          {/* Center emblem plate */}
          <circle
            cx="9.5"
            cy="14.5"
            r="4.1"
            fill="var(--bench-recess)"
            fillOpacity="0.65"
            stroke="var(--line-hairline)"
            strokeWidth="1"
          />
          {/* Heart on front face */}
          <path
            d="M9.5 16.9 C7.9 15.8 7 14.8 7 13.7 C7 12.85 7.65 12.3 8.35 12.3 C8.85 12.3 9.25 12.6 9.5 13 C9.75 12.6 10.15 12.3 10.65 12.3 C11.35 12.3 12 12.85 12 13.7 C12 14.8 11.1 15.8 9.5 16.9 Z"
            fill="var(--bus-ctrl-bright)"
          />
        </svg>
        {FOOTER_PREFIX}
        <a
          data-testid="ocuns-footer-github"
          className="ocuns-footer__link"
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${AUTHOR} en GitHub (se abre en una nueva pestaña)`}
        >
          {AUTHOR}
        </a>
        {FOOTER_SUFFIX}
        {FOOTER_SEPARATOR}
        <a
          data-testid="ocuns-footer-paper"
          className="ocuns-footer__link"
          href={PAPER_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Artículo OCUNS en ${PAPER_LABEL} (se abre en una nueva pestaña)`}
        >
          {PAPER_LABEL}
        </a>
        {FOOTER_SEPARATOR}
        {YEAR}
        {ANALYTICS_ENABLED && (
          <>
            {FOOTER_SEPARATOR}
            <button
              ref={buttonRef}
              type="button"
              data-testid="ocuns-privacy-button"
              aria-expanded={privacyOpen}
              aria-controls="ocuns-privacy-popover"
              className="ocuns-footnote-button"
              onClick={togglePrivacy}
            >
              Privacidad
            </button>
          </>
        )}
      </p>
    </footer>
  );
}
