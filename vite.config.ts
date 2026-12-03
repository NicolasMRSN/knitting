/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/main.tsx', 'src/test-setup.ts'],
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
