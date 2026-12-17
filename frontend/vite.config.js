import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* npm run dev     the screens on :5173, with /api sent to the Python backend on :8000
   npm run build   the finished files in dist/, which the Python backend serves
   npm run single  everything in one file, dist-single/index.html, for use without a backend */
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: single ? './' : '/',
    plugins: [react(), single && viteSingleFile()],
    build: { outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 900 },
    server: { proxy: { '/api': 'http://127.0.0.1:8000' } }
  };
});
