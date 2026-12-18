import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const api = process.env.LYVELY_API ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [vue()],
  // vue-i18n compiles messages without `eval`, so the server's Content Security Policy needs no `unsafe-eval`.
  define: { __INTLIFY_JIT_COMPILATION__: true },
  resolve: {
    // class-validator pulls in libphonenumber-js; v1 replaced it with a stub to keep the bundle small.
    alias: [
      {
        find: '@/shared',
        replacement: fileURLToPath(
          new URL('../../packages/core/src/shared/index.ts', import.meta.url)
        ),
      },
      {
        find: '@',
        replacement: fileURLToPath(new URL('../../packages/web/src', import.meta.url)),
      },
      {
        find: 'libphonenumber-js/max',
        replacement: fileURLToPath(
          new URL('../../packages/web/src/stubs/libphonenumber.ts', import.meta.url)
        ),
      },
    ],
  },
  server: {
    port: 3000,
    strictPort: true,
    // Same origin for the app, /rpc and /ws, so the session cookie needs no CORS setup.
    proxy: {
      '/rpc': api,
      '/avatars': api,
      '/ws': { target: api, ws: true },
    },
  },
});
