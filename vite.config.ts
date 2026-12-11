import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const BUILD_ID = String(Date.now())

/** Writes version.json next to the build so open pages can tell a newer version went live. */
const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) })
  },
})

// base './' so the build works on GitHub Pages project sites (https://<user>.github.io/<repo>/)
// and when served from the LAN server later. Use hash-based routing in the app.
export default defineConfig({ base: './', plugins: [react(), versionFile()], define: { __BUILD_ID__: JSON.stringify(BUILD_ID) } })
