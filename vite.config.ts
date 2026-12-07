import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' so the build works on GitHub Pages project sites (https://<user>.github.io/<repo>/)
// and when served from the LAN server later. Use hash-based routing in the app.
export default defineConfig({
  base: './',
  plugins: [react()],
})
