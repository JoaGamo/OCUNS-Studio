import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const scriptUrl = env.VITE_UMAMI_SCRIPT_URL?.trim() ?? ''
  const id = env.VITE_UMAMI_ID?.trim() ?? ''
  const analyticsEnabled = Boolean(scriptUrl && id)

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'ocuns-analytics',
        transformIndexHtml(html) {
          if (!analyticsEnabled) {
            return html
          }

          if (!scriptUrl.startsWith('https://')) {
            throw new Error(
              `VITE_UMAMI_SCRIPT_URL must start with "https://" (received "${scriptUrl}")`,
            )
          }

          const scriptTag = `<script defer src="${scriptUrl}" data-website-id="${id}" data-domains="ocuns.gamopc.com.ar" data-do-not-track="true"></script>` // lint-allow-internal-url
          const noticeTag =
            '<p class="ocuns-analytics-notice" data-testid="ocuns-analytics-notice">Esta instancia usa estadísticas anónimas de visitas (Umami, sin cookies).</p>'

          return html
            .replace('</head>', () => `  ${scriptTag}\n  </head>`)
            .replace('<div id="root"></div>', () => `<div id="root"></div>\n    ${noticeTag}`)
        },
      },
    ],
    test: { environment: 'node', include: ['src/**/*.test.ts'] },
  }
})
