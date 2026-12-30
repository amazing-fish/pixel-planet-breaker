import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname, 'web'),
  publicDir: false,
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'entry/src/main/ets/core'),
      '@render': resolve(__dirname, 'entry/src/main/ets/render'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 4173,
    host: '127.0.0.1',
  },
});
