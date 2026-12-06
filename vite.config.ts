import preact from '@preact/preset-vite';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';

// `npm run dev` beside `python3 server.py --no-open`: the server's own address and port.
const SERVER = 'http://127.0.0.1:8765';

// The server lets in only its own page: a request from this dev page is sent as from it.
const toServer: ProxyOptions = {
  target: SERVER,
  configure: (proxy) => {
    proxy.on('proxyReq', (outgoing, incoming) => {
      if (incoming.headers.origin === `http://${incoming.headers.host}`) {
        outgoing.setHeader('origin', SERVER);
      }
    });
  },
};

const config = defineConfig({
  root: 'src/web',
  plugins: [preact()],
  resolve: { tsconfigPaths: true },
  build: {
    outDir: '../../build/web',
    emptyOutDir: true,
    target: 'safari15',
  },
  server: {
    proxy: { '/api': toServer, '/scans': toServer },
  },
  test: {
    environment: 'jsdom',
    include: ['../../tests/web/**/*.test.{ts,tsx}', '../../tests/eslint/**/*.test.js'],
    setupFiles: ['../../tests/web/support/setup.ts'],
  },
});

export default config;
