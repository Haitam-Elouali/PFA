import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * The client is a single entry point served by the Hono process at
 * /build/main.js and /build/main.css, so the output names are fixed.
 */
export default defineConfig({
  plugins: [react()],
  // `public/` is served directly by Hono; Vite must not copy it into the build output.
  publicDir: false,
  build: {
    outDir: 'public/build',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      input: fileURLToPath(new URL('./src/client/main.tsx', import.meta.url)),
      output: {
        format: 'es',
        entryFileNames: 'main.js',
        chunkFileNames: 'main-[hash].js',
        assetFileNames: (asset) => (asset.name?.endsWith('.css') ? 'main.css' : 'assets/[name][extname]'),
      },
    },
  },
})
