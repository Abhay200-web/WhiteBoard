import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

import webPackage from './package.json' with { type: 'json' };

const HOST = process.env.WB_DEV_HOST_URL ?? 'http://127.0.0.1:47800';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The release this build belongs to; compared with the Host's version (see lib/version.ts).
  define: { __APP_VERSION__: JSON.stringify(webPackage.version) },
  server: {
    port: 5173,
    // In dev and E2E the browser talks to the Host through the dev server, so no CORS is needed.
    // Page navigations (Accept: text/html, e.g. reloading /setup) must get the app, not the Host.
    proxy: Object.fromEntries(
      [
        '/host',
        '/setup',
        '/auth',
        '/members',
        '/invites',
        '/files',
        '/drive',
        '/backups',
        '/projects',
        '/boards',
        '/board-templates',
        '/collab',
        '/search',
        '/saved-filters',
        '/people',
        '/tasks',
        '/subtasks',
        '/deliverables',
        '/versions',
        '/pins',
        '/me/',
        '/comments',
        '/notifications',
        '/events',
      ].map((p) => [
        p,
        {
          target: HOST,
          changeOrigin: true,
          ws: p === '/events' || p === '/collab', // live connections are WebSockets

          bypass: (req: { headers: { accept?: string } }) =>
            req.headers.accept?.includes('text/html') ? '/index.html' : undefined,
        },
      ]),
    ),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
