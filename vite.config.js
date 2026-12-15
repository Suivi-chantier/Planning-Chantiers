import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  pageEntreeEspaceClient, MANIFESTE_ESPACE_CLIENT,
  PAGE_ENTREE_ESPACE_CLIENT, FICHIER_MANIFESTE_ESPACE_CLIENT,
} from './src/Portail/raccourciEspaceClient.mjs'

// Espace client Profero Invest : sa propre page d'entrée (dist/espace-client.html) et son
// propre manifeste, pour que « Ajouter à l'écran d'accueil » depuis /espace-client donne
// l'icône « Profero Invest » qui ouvre /espace-client (jamais la connexion du bureau).
// Même page que le bureau (même filet anti-écran-blanc, même code), seules les balises du
// raccourci changent. vercel.json sert ce fichier pour /espace-client. Le bureau est inchangé.
function pageEspaceClient() {
  let dossier = 'dist'
  return {
    name: 'profero-page-espace-client',
    apply: 'build',
    enforce: 'post',
    configResolved(config) { dossier = resolve(config.root, config.build.outDir) },
    closeBundle() {
      const bureau = readFileSync(resolve(dossier, 'index.html'), 'utf8')
      writeFileSync(resolve(dossier, PAGE_ENTREE_ESPACE_CLIENT), pageEntreeEspaceClient(bureau))
      writeFileSync(resolve(dossier, FICHIER_MANIFESTE_ESPACE_CLIENT), JSON.stringify(MANIFESTE_ESPACE_CLIENT))
    },
  }
}

export default defineConfig({
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        // Découpe les grosses dépendances en chunks séparés : téléchargement en
        // parallèle, cache indépendant, et les libs lourdes (recharts, xlsx) ne
        // chargent qu'avec les pages lazy qui les utilisent.
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'react';
          if (id.includes('recharts') || id.includes('/d3-') || id.includes('victory')) return 'charts';
          // Export Excel mis en forme (tableau d'avancement des situations) :
          // chargé seulement au clic sur « Exporter en Excel ».
          if (id.includes('/exceljs/')) return 'exceljs';
          if (id.includes('xlsx')) return 'xlsx';
          if (id.includes('@supabase')) return 'supabase';
          if (id.includes('lucide-react')) return 'icons';
          // Dessin du plan (page Plan v2) : chargé seulement avec cette page.
          if (id.includes('/konva/') || id.includes('react-konva') || id.includes('react-reconciler') || id.includes('its-fine')) return 'konva';
          if (id.includes('html2pdf') || id.includes('jspdf') || id.includes('html2canvas')) return 'pdf';
          return 'vendor';
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      // On enregistre le service worker nous-mêmes (src/pwa.js) pour contrôler
      // le MOMENT du rechargement (auto-reload différé jusqu'à un instant sûr).
      // → pas d'injection auto, type "prompt" (pas de skipWaiting automatique).
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['apple-touch-icon.png', 'favicon-32.png', 'icon.svg'],
      manifest: {
        name: 'Profero · Planning Chantiers',
        short_name: 'Profero Planning',
        description: 'Planning et suivi des chantiers Profero',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#080a0d',
        theme_color: '#080a0d',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Fichiers de build (JS/CSS hashés par Vite) → précache sûr : leur nom
        // change à chaque build, donc aucun risque de version coincée.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // La page d'entrée de l'espace client n'est jamais mise en mémoire par le service
        // worker du bureau (qui la servirait sinon pour /espace-client, sans passer par le
        // réseau). Première valeur = valeur par défaut de Workbox, conservée.
        globIgnores: ['**/node_modules/**/*', 'espace-client.html'],
        // Le bundle principal dépasse 2 Mo (limite par défaut). On relève la limite
        // pour qu'il soit précaché (fichier hashé → cache sûr).
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // index.html toujours servi via le réseau d'abord (filet de secours hors-ligne).
        navigateFallback: '/index.html',
        // Navigations que l'app collaborateurs ne doit JAMAIS intercepter :
        //  - /espace-client : futur portail client, servi par sa propre page.
        //    Sans cette exclusion, un appareil ayant l'app installée recevrait
        //    l'app collaborateurs à la place du portail. Diffusée avant
        //    l'ouverture du portail pour que le parc ait le temps de se mettre
        //    à jour (registerType 'prompt' : la mise à jour n'est pas immédiate).
        //  - /espace-sous-traitant : espace des sous-traitants (chantiers
        //    sous-traités, tâche 12), sa propre page, même raison.
        //  - /o/ : page publique d'une opportunité Invest (tâche 17), servie par sa
        //    propre page ; l'app collaborateurs ne doit pas la remplacer.
        //  - /api/ : une navigation directe vers une route serveur (lien de
        //    téléchargement…) doit atteindre le serveur, pas index.html.
        navigateFallbackDenylist: [/^\/espace-client/, /^\/espace-sous-traitant/, /^\/o\//, /^\/api\//],
        clientsClaim: true,
        skipWaiting: false, // c'est NOUS qui décidons quand activer la MAJ
        // Notifications sur téléphone : écouteurs « push » et « notificationclick »
        // ajoutés au service worker généré (public/push-sw.js). On reste en
        // generateSW ; rien ne change pour le précache ni la mise à jour différée.
        importScripts: ['push-sw.js'],
        runtimeCaching: [
          {
            // Images Supabase Storage : URLs uniques (chemins versionnés) → cache sûr,
            // gros gain en data mobile et en hors-ligne.
            urlPattern: /\/storage\/v1\/(object|render)\/(public|image)\//i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'supabase-storage',
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Tout le reste de Supabase (REST, auth, realtime) → JAMAIS en cache.
            // Les données métier restent toujours en direct.
            urlPattern: /^https:\/\/[^/]+\.supabase\.co\//i,
            handler: 'NetworkOnly',
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\//i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\//i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: {
        // Pas de SW en dev (évite les surprises de cache pendant le développement).
        enabled: false,
      },
    }),
    pageEspaceClient(),
  ],
})
