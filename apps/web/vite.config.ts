import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { ServerResponse } from 'node:http';
import { defineConfig } from 'vite-plus';

const API_SERVER = 'http://127.0.0.1:4710';
const UNREACHABLE_HEADER = 'x-devyard-api-unreachable';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: API_SERVER,
        configure: (proxy) => {
          proxy.on('error', (_error, _request, response) => {
            if (response instanceof ServerResponse && !response.headersSent) {
              response.writeHead(503, { [UNREACHABLE_HEADER]: '1', 'content-type': 'text/plain' }).end('The Devyard API is not running.');
            }
          });
        },
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
