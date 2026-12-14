import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import port from '../dev-port.js';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
  },
  server: {
    port,
    strictPort: true,
    host: '127.0.0.1',
  },
});
