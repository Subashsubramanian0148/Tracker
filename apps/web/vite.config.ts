import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Where the dev API runs; API_PORT moves it off 3000 when another app holds that port.
const apiTarget = `http://127.0.0.1:${process.env.API_PORT ?? 3000}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    strictPort: true,
    // Let an ngrok tunnel reach the dev server for sharing.
    allowedHosts: ['.ngrok-free.dev', '.ngrok-free.app'],
    proxy: {
      // Keep the Host header so the session cookie set by the API stays first-party.
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // The strict CSP forbids inline scripts; the polyfill would be injected inline.
    modulePreload: { polyfill: false },
    // Never inline assets as data: URIs for scripts/styles; fonts and images stay as files.
    assetsInlineLimit: 0,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
  },
});
