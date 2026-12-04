import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ isSsrBuild }) => ({
  ...(isSsrBuild ? { publicDir: false, build: { rollupOptions: { output: { entryFileNames: 'personal-usage.mjs' } } } } : {}),
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4319'
    }
  }
}));
