import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'app-dist', copyPublicDir: false, chunkSizeWarningLimit: 1800 },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
