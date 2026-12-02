import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Served from https://<account>.github.io/app-mj-cof/ in production (AD-13).
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/app-mj-cof/' : '/',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
}))
