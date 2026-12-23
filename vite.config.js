import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://bdmbackened.onrender.com',
        changeOrigin: true,
        // The browser sends Origin: http://localhost:5173, which the Render backend's
        // CORS allow-list (FRONTEND_URL) rejects with a 500. Through this proxy the
        // request is same-origin for the browser, so the header is not needed.
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
        },
      },
    },
  },
});
