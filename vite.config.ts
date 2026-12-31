import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      injectRegister: false,
      includeManifestIcons: false,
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
        globPatterns: ['**/*.{js,css,html,png,jpg,jpeg,svg,wav,mp3}'],
        globIgnores: ['assets/audio/backgrounds/**'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        dontCacheBustURLsMatching: /^assets\/.*\.(?:js|css)$/,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
