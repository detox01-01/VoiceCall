import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@voicecall/protocol': path.resolve(__dirname, '../protocol/src/index.ts'),
      '@voicecall/sdk': path.resolve(__dirname, '../sdk/src/index.ts'),
    },
  },
  server: {
    host: true,
    port: 5173,
    // Allow ngrok / tunnel hostnames seamlessly
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
