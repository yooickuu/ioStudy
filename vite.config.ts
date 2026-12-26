import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
const base =
  process.env.BASE_PATH ||
  (process.env.GITHUB_ACTIONS && process.env.GITHUB_REPOSITORY
    ? '/' + process.env.GITHUB_REPOSITORY.split('/')[1] + '/'
    : '/')
export default defineConfig({
  base,
  build: {
    target: 'safari16',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/src/maps/')) return 'plans-' + id.split('C1_').pop()?.charAt(0)
        },
      },
    },
  },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      devOptions: { enabled: true, type: 'module' },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,txt,webmanifest}'],
        globIgnores: ['assets/plans-*.js', 'assets/Campus-*.js'],
      },
      manifest: {
        lang: 'ru',
        id: base,
        scope: base,
        start_url: base,
        name: 'ioStudy',
        short_name: 'ioStudy',
        display: 'standalone',
        theme_color: '#1764eb',
        background_color: '#f5f7fb',
        icons: [192, 512]
          .map((n) => ({
            src: base + 'iostudy-v2-' + n + '.png',
            sizes: n + 'x' + n,
            type: 'image/png',
            purpose: 'any',
          }))
          .concat([
            {
              src: base + 'iostudy-v2-maskable.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ]),
      },
    }),
  ],
})
