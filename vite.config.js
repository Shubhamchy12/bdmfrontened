import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Where the dev server sends /api. Defaults to the Render backend. To test backend
// changes before they are pushed, run the backend locally (npm run dev, port 5000) and
// put API_PROXY_TARGET=http://localhost:5000 in .env.local (not committed).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.API_PROXY_TARGET || 'https://bdmbackened.onrender.com';
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          // The browser sends Origin: http://localhost:5173, which the Render backend's
          // CORS allow-list (FRONTEND_URL) rejects with a 500. Through this proxy the
          // request is same-origin for the browser, so the header is not needed.
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
          },
        },
        // Uploaded files (attendance selfies, product images...) come from the same
        // backend that saved them.
        '/uploads': { target, changeOrigin: true },
      },
    },
  };
});
