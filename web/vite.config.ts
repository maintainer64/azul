import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    fs: { allow: ['.', '../docs/rules.md'] },
    proxy: { '/api': { target: 'http://localhost:8080', ws: true } },
  },
});
