import { defineConfig } from 'vite';

// npm run build:serveur → dist-serveur/partie.js, un seul fichier à déposer dans le Worker « cubaterre-parties ».
export default defineConfig({
  publicDir: false,
  build: { target: 'es2022', outDir: 'dist-serveur', minify: true, lib: { entry: 'serveur/partie.ts', formats: ['es'], fileName: () => 'partie.js' }, rolldownOptions: { external: ['cloudflare:workers'] } },
});
