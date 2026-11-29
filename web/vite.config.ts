import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' so the build works from any path (GitHub Pages, IPFS, Vercel)
export default defineConfig({
  base: './',
  plugins: [react()],
})
