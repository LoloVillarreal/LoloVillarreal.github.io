import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { workoutDays } from './src/data/training'
import { routineGifs } from './src/data/routine-gifs'

const routinePhotos = new Set([
  ...workoutDays.flatMap(day=>day.exercises.map(exercise=>exercise.hevyId)),
  ...Object.keys(routineGifs),
].map(id=>'hevy/'+id+'.jpg'))

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['plan-la-apple-touch.png', 'offline.html', 'movimientos/CREDITOS.txt'],
      manifest: {
        name: 'PLAN Lolo & alexia',
        short_name: 'Lolo & alexia',
        description: 'Tu guía de entrenamiento, ideas para comer y progreso privado.',
        theme_color: '#F7F4EC',
        background_color: '#F7F4EC',
        display: 'standalone',
        orientation: 'any',
        scope: './',
        start_url: './',
        lang: 'es',
        categories: ['fitness', 'health', 'lifestyle'],
        icons: [
          { src: 'plan-la-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'plan-la-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'plan-la-icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,webp,svg,woff2}'],
        manifestTransforms: [async entries => ({
          manifest: entries.filter(entry => !entry.url.startsWith('hevy/') || routinePhotos.has(entry.url)),
          warnings: [],
        })],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, request, url }) => sameOrigin && request.destination === 'image' && /\/hevy\/[A-Z0-9]{8}\.jpg$/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'hevy-catalog-photos',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 160, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'document',
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 3 }
          },
          {
            urlPattern: ({ request }) => ['style', 'script', 'worker'].includes(request.destination),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'assets' }
          }
        ]
      }
    })
  ],
  base: './',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          icons: ['lucide-react'],
          storage: ['idb'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
})
