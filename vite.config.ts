import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  resolve: {
    alias: {
      '@shared': path.resolve(import.meta.dirname, './src/shared'),
      '@mock': path.resolve(import.meta.dirname, './mock'),
    },
  },
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        splash: path.resolve(import.meta.dirname, 'src/client/splash.html'),
        game: path.resolve(import.meta.dirname, 'src/client/game.html'),
      },
    },
  },
  server: {
    port: 3000,
  },
});
