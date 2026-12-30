import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(__dirname, 'web'),
  publicDir: false,
  plugins: [viteSingleFile()],
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'entry/src/main/ets/core'),
      '@render': resolve(__dirname, 'entry/src/main/ets/render'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist-single'),
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
