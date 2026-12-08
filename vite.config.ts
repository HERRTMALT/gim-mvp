import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// En Docker dev el backend corre en otro contenedor (p. ej. http://backend:3000).
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Vercel sirve los archivos estáticos desde `public/` (los que genera el
  // build del cliente). Desactivamos el `publicDir` de Vite para evitar que
  // intente copiar `public/` sobre sí mismo.
  publicDir: false,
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
