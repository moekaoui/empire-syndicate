import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readOnlineConfig } from './src/online/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_SUPABASE_', 'VITE_PRIVATE_ALPHA', 'VITE_COMPETITIVE_API_URL'])
  const endpoint = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (Object.keys(env).some(name => name.startsWith('VITE_SUPABASE_') && !['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'].includes(name)) ||
      ((endpoint || key) && !readOnlineConfig(endpoint, key))) {
    throw new Error('Online setup requires a Supabase API URL and a publishable or legacy anon key. Do not use privileged keys in Vite.')
  }

  if (process.env.VERCEL === '1' && (!endpoint?.startsWith('https://') || env.VITE_PRIVATE_ALPHA !== 'true' ||
      env.VITE_COMPETITIVE_API_URL !== 'same-origin')) {
    throw new Error('Hosted builds require HTTPS Supabase and private alpha on the application origin.')
  }

  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Empire Syndicate',
          short_name: 'Empire',
          description: 'Build and manage an industrial estate in solo or private competitive worlds.',
          theme_color: '#101d29',
          background_color: '#0b151f',
          id: '/',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          icons: [192, 512].map(size => ({
            src: `icons/empire-${size}.png`,
            sizes: `${size}x${size}`,
            type: 'image/png',
          })),
        },
        workbox: { globPatterns: ['**/*.{js,css,html,png,woff2}'], navigateFallbackDenylist: [/^\/(?:api\/)?v1\//] },
      }),
    ],
  }
})
