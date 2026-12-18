import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: [
        'icons/icon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
        'offline.html',
      ],
      manifest: {
        name: 'KisanSathi',
        short_name: 'KisanSathi',
        description:
          'KisanSathi – AI Crop Doctor, Verified Treatment Guidance, Smart Agri Marketplace, and Weather Intelligence',
        theme_color: '#1B5E20',
        background_color: '#FAF9F6',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Never cache authenticated user endpoints, diagnoses, voice, or admin APIs in Service Worker.
            urlPattern:
              /^\/api\/v1\/(me|users|diagnoses|stt|admin|treatments\/recommendations|marketplace\/recommendations)/i,
            handler: 'NetworkOnly',
          },
          {
            // Never cache external Firebase authentication or identity requests.
            urlPattern: /^https:\/\/.*(googleapis\.com|firebaseapp\.com|firebaseio\.com)/i,
            handler: 'NetworkOnly',
          },
          {
            // Health check must reflect live server reachability.
            urlPattern: /^\/api\/health/i,
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  envDir: '..',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
