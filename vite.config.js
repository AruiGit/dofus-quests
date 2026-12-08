import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /<repo-name>/. Override with BASE_PATH if the repo is renamed.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Appended to data URLs so every deploy fetches fresh JSON instead of a cached copy.
  define: { __DATA_VERSION__: JSON.stringify(String(Date.now())) },
  base: command === 'build' ? process.env.BASE_PATH ?? '/dofus-quests/' : '/',
}));
