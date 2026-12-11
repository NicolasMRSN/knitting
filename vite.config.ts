/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // « prompt » : on ne recharge jamais la page de force pendant qu'on tricote.
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Knitting — compagnon de tricot',
        short_name: 'Knitting',
        description: 'Suivi de rang, compteurs et grilles de tricot, hors ligne.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#faf6f0',
        theme_color: '#2f5d62',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tout ce qui sert à tricoter est précaché : l'application s'ouvre sans réseau (CLAUDE.md règle 3).
        // `mjs` : le worker pdf.js, indispensable pour lire le PDF du patron sans réseau.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    // Vitest vide le CSS par défaut ; les tests de rendu des marqueurs lisent la vraie feuille de style (`?raw`).
    css: { include: [/index\.css/] },
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'server/**/*.ts'],
      // Hors couverture : points d'entrée et adaptateurs sans logique (pdf.js, service worker),
      // vérifiés dans un vrai navigateur ; le faux moteur de test n'est pas du code livré.
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'server/**/*.test.ts',
        'server/worker.ts',
        'src/workers/detectGrid.worker.ts',
        'src/main.tsx',
        'src/test-setup.ts',
        'src/pwa/useServiceWorker.ts',
        'src/features/pdf-viewer/pdfjsEngine.ts',
        'src/features/pdf-viewer/fakePdfEngine.ts',
      ],
      // Règle du projet : ≥ 80 % global, 100 % sur le domaine (CLAUDE.md)
      thresholds: {
        lines: 80,
        statements: 80,
        branches: 80,
        functions: 80,
        'src/domain/**': { lines: 100, statements: 100, branches: 100, functions: 100 },
      },
    },
  },
})
