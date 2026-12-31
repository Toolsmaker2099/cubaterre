import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Balises d'installation, seulement pour le site. */
const TAGS = `<link rel="manifest" href="./manifest.webmanifest">
<link rel="icon" type="image/png" href="./icon-192.png">
<link rel="apple-touch-icon" href="./apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Cubaterre">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`;
const installTags = (on: boolean): Plugin => ({ name: 'cubaterre-tags', transformIndexHtml: { order: 'pre', handler: h => h.replace('%PWA%', on ? TAGS : '') } });

/** Écrit sw.js avec la liste exacte des fichiers à garder pour jouer hors ligne. */
function serviceWorker(): Plugin {
  return {
    name: 'cubaterre-sw', apply: 'build', enforce: 'post',
    generateBundle(_, bundle) {
      const pub = readdirSync('public'), hash = createHash('sha256'), template = readFileSync('sw.template.js', 'utf8');
      const built = Object.keys(bundle).filter(f => f !== 'index.html').sort();
      for (const f of Object.keys(bundle).sort()) { const b = bundle[f]; hash.update(f).update(b.type === 'chunk' ? b.code : b.source); }
      for (const f of pub) hash.update(f).update(readFileSync(`public/${f}`));
      hash.update(template);
      const files = ['./', ...[...built, ...pub].map(f => './' + f)];
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: template.replace("'__VERSION__'", `'${hash.digest('hex').slice(0, 12)}'`).replace('= __FILES__', `= ${JSON.stringify(files)}`) });
    },
  };
}

// Site (GitHub Pages) : npm run build → dist/
// Lien de test en un seul fichier : npm run build:lien → dist-lien/
export default defineConfig(({ mode }) => {
  const single = mode === 'lien';
  return {
    base: './', // chemins relatifs : fonctionne à la racine comme sous /nom-du-depot/
    define: { __PWA__: JSON.stringify(!single), __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
    publicDir: single ? false : 'public',
    plugins: single ? [installTags(false), viteSingleFile()] : [installTags(true), serviceWorker()],
    build: { target: 'es2022', outDir: single ? 'dist-lien' : 'dist', chunkSizeWarningLimit: 900 },
  };
});
