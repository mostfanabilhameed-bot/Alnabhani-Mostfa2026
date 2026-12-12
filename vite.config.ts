import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  // The WebDev Preview proxy serves HTTP but does not expose the Vite HMR socket.
  // Keep HMR opt-in so the browser never receives a client that cannot connect.
  const hmrEnabled = process.env.DISABLE_HMR === 'false';

  return {
    plugins: [
      react(),
      tailwindcss(),
      !hmrEnabled && {
        name: 'webdev-preview-no-hmr-client',
        transformIndexHtml: {
          order: 'post' as const,
          handler(html: string) {
            return html.replace(
              /<script[^>]+src=["'][^"']*\/\@vite\/client[^"']*["'][^>]*><\/script>\s*/g,
              ''
            );
          },
        },
      },
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      hmr: hmrEnabled ? { protocol: 'wss', clientPort: 443 } : false,
      watch: hmrEnabled ? {} : null,
    },
  };
});
