import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// En Docker dev el backend corre en otro contenedor (p. ej. http://backend:3000).
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000';

function serviceWorkerPlugin(): Plugin {
  return {
    name: 'generate-service-worker',
    apply: 'build',
    closeBundle() {
      const outDir = 'public';
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(outDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
        .filter((file) => file !== 'sw.js')
        .map((file) => `/${file}`)
        .sort();
      const version = createHash('sha256')
        .update(files.join('\n'))
        .update(readFileSync(join(outDir, 'index.html')))
        .digest('hex')
        .slice(0, 12);
      const template = readFileSync('src/client/pwa/service-worker.js', 'utf8');
      const sw = template
        .replace('__CACHE_VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(files));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerPlugin()],
  // Vercel y Express sirven los archivos estáticos desde `public/` (salida del
  // build). `pwa/` contiene manifest e íconos con nombres estables y se copia ahí.
  publicDir: 'pwa',
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'public',
    emptyOutDir: true,
  },
});
