import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The UI is loaded from disk by Electron in production, so asset paths must be relative.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
