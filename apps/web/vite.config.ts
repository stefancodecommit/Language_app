import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The local server serves the UI over http from the same origin as the API (research R2), and
// the UI has client-side routes such as /chapters/…: asset paths must be absolute, or a reload on a
// deeper route would look for /chapters/assets/… and show an empty page.
export default defineConfig({
  base: '/',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
