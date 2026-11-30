import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ['mediainfo.js', 'mediabunny', '@zip.js/zip.js'] },
  worker: { format: 'es' },
  build: { target: 'es2022' },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/playwright-report/**', '**/test-results/**', '**/tests/fixtures/**', '**/*.tsbuildinfo'] },
  },
});
