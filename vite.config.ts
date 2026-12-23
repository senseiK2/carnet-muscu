import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// Le chemin de base doit correspondre au nom du dépôt GitHub (GitHub Pages sert
// l'appli sous https://<utilisateur>.github.io/<dépôt>/). La CI le fournit via
// BASE_PATH, calculé à partir du nom réel du dépôt ; la valeur par défaut sert en local.
const base = process.env.BASE_PATH ?? '/carnet-muscu/';

export default defineConfig({
  base,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Carnet Muscu',
        short_name: 'Muscu',
        description: 'Carnet de musculation hors-ligne : séances, séries, progression.',
        lang: 'fr',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1b1a19',
        theme_color: '#1b1a19',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Notre service worker (src/sw.ts) : mêmes caches que Workbox, mais huit téléchargements à la fois.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // Mise en cache complète : code, styles, icônes et toutes les images d'exercices.
        globPatterns: ['**/*.{js,css,html,svg,png,webp,json,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
