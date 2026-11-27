import { defineConfig } from 'vite';
import path from 'path';
import { devvit } from '@devvit/start/vite';

const alias = {
  '@shared': path.resolve(import.meta.dirname, './src/shared'),
  '@mock': path.resolve(import.meta.dirname, './mock'),
};

export default defineConfig(({ command }) => {
  // `vite build` (npm run build / devvit playtest / devvit upload):
  // the Devvit plugin builds BOTH bundles from devvit.json —
  //   client -> dist/client (splash.html, game.html entrypoints)
  //   server -> dist/server/index.cjs (from src/server/index.ts)
  // Don't set root / outDir / rollupOptions.input here; the plugin owns them.
  if (command === 'build') {
    return {
      resolve: { alias },
      plugins: [devvit()],
    };
  }

  // `vite` (npm run dev:ui): browser-only UI work against /mock data.
  // The Devvit plugin doesn't support the dev server, so it's left out here.
  return {
    root: 'src/client',
    publicDir: '../../public',
    resolve: { alias },
    server: {
      port: 5173, // not 3000: Windows reserves ports 2992-3191 on some machines (EACCES)
      open: '/game.html',
    },
  };
});
