import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: 'webroot',
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, './src/shared'),
      '@mock': path.resolve(__dirname, './mock'),
    },
  },
  build: {
    outDir: '../dist/webroot',
    emptyOutDir: true,
  },
});
