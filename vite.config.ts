import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import type { Plugin } from 'vite';

/** Writes assets.json: the complete file list the in-app "Ready for offline" check compares with Cache Storage. */
const assetList = (): Plugin => ({
  name: 'asset-list',
  apply: 'build',
  generateBundle(_, bundle) {
    const pub = (d: string): string[] => readdirSync(`public/${d}`, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pub(`${d}${e.name}/`) : [`${d}${e.name}`]));
    const all = [...Object.keys(bundle), ...pub('')].filter((f) => /\.(js|css|html|svg|png|ico|json|woff2)$/.test(f) && !/^(sw|workbox-)/.test(f));
    this.emitFile({ type: 'asset', fileName: 'assets.json', source: JSON.stringify([...new Set([...all, 'index.html', 'assets.json'])]) });
  },
});

// base './' keeps every URL relative, so the same build works at
// https://<user>.github.io/<repo>/, on a root domain, or via drag-and-drop hosting.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  worker: { format: 'es' },
  build: {
    target: 'es2021',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'zustand'],
          motion: ['framer-motion'],
          charts: ['recharts'],
          dnd: ['@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities'],
        },
      },
    },
  },
  plugins: [
    react(),
    assetList(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'logos/*', 'favicon.svg'],
      manifest: {
        name: 'NFL GM',
        short_name: 'NFL GM',
        description: 'Head coach + general manager career. Fully offline.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0a0e14',
        theme_color: '#0a0e14',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json,woff2,webmanifest}'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: false,
      },
    }),
  ],
  test: {
    include: ['tests/unit/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
