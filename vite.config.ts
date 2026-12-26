import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      injectRegister: false,
      includeAssets: [
        'assets/icons/favicon.svg',
        'assets/icons/apple-touch-icon.png',
      ],
      manifest: {
        id: './',
        name: 'Soundbox · Loups-Garous de Thiercelieux',
        short_name: 'Soundbox',
        description:
          'Ambiances, rôles et événements sonores pour Loups-Garous de Thiercelieux.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0c1320',
        theme_color: '#101827',
        icons: [
          {
            src: 'assets/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'assets/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,jpg,jpeg,svg,wav,mp3,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
