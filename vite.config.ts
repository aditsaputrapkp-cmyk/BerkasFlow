import { defineConfig } from 'vite'
export default defineConfig({
  build: { manifest: true, target: 'es2022' },
  server: { host: '0.0.0.0' }
})
