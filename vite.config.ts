import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// Served from https://<account>.github.io/app-mj-cof/ in production (AD-13).
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/app-mj-cof/' : '/',
  plugins: [
    react(),
    // AD-8: the service worker caches the application itself (HTML, JS, CSS) so
    // that it starts offline. It never caches Drive or Google responses: the
    // vault goes through FileCache (IndexedDB), hence no runtime caching at all.
    VitePWA({
      strategies: 'generateSW',
      // 'prompt' and no reload on need-refresh: a new deploy never reloads the page mid-session
      // (which would drop the in-memory Google token); it applies at the next natural reload.
      registerType: 'prompt',
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg}'],
        // Relative to the service worker scope, i.e. `/app-mj-cof/index.html`.
        navigateFallback: 'index.html',
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
  },
}))
