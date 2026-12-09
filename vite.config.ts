import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Empire Syndicate',
        short_name: 'Empire',
        description: 'Build and manage a local industrial empire.',
        theme_color: '#0c131b',
        background_color: '#0c131b',
        display: 'standalone',
        icons: [192, 512].map(size => ({
          src: `icons/empire-${size}.png`,
          sizes: `${size}x${size}`,
          type: 'image/png',
        })),
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png}'] },
    }),
  ],
})
