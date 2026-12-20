import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (id.includes('/node_modules/zxcvbn/')) {
            return 'crypto';
          }
          if (id.includes('/node_modules/exifr/')) {
            return 'exif';
          }
          if (id.includes('/src/data/arsenalPart')) {
            return 'arsenal-data';
          }
          if (id.includes('/src/data/mcpClients')) {
            return 'mcp-clients-data';
          }
          return undefined;
        },
      },
    },
  },
});
