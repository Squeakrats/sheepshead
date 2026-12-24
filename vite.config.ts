import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// Files in public/ that the offline cache needs (they aren't part of the bundle).
const PUBLIC_FILES = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

/** Emits sw.js with every built file listed, and a version that changes whenever any of them does. */
function serviceWorker(): Plugin {
  return {
    name: 'sheepshead-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const hash = createHash('sha256');
      const files = ['./'];
      for (const [name, out] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        files.push('./' + name);
        hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
      }
      for (const f of PUBLIC_FILES) { files.push('./' + f); hash.update(readFileSync(`public/${f}`)); }
      const sw = readFileSync('pwa/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  base: './', // works at /sheepshead/ on GitHub Pages, or anywhere else
  plugins: [serviceWorker()],
});
