/* Configure the Vite build and forward local API requests to Express. */

import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

/**
 * Set up the frontend build and keep API requests on the same browser origin.
 * Use the same proxy in development and built preview.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'API_PROXY_')
  const proxy = { '/api': env.API_PROXY_TARGET || 'http://127.0.0.1:3000' }
  return {
    plugins: [react(), tailwindcss(), viteSingleFile()],
    server: {
        host: '127.0.0.1',
        proxy
    },
    preview: { proxy },
    build: { assetsInlineLimit: 1_000_000 },
  }
})
