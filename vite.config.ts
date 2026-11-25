import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  root: 'src/client',
  publicDir: '../../public',
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, './src/shared'),
      '@mock': path.resolve(__dirname, './mock'),
    },
  },
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        splash: path.resolve(__dirname, 'src/client/splash.html'),
        game: path.resolve(__dirname, 'src/client/game.html'),
      },
    },
  },
  server: {
    port: 3000,
  },
});
