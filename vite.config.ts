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
  server: {
    port: 3000,
    open: '/game.html',
  },
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, 'src/client/index.html'),
        splash: path.resolve(import.meta.dirname, 'src/client/splash.html'),
        game: path.resolve(import.meta.dirname, 'src/client/game.html'),
        spotlight: path.resolve(import.meta.dirname, 'src/client/spotlight.html'),
      },
    },
  },
});
