import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      // Second HTML entry so /award gets its own link-preview metadata (nginx serves award.html for /award)
      input: {
        main: path.resolve(__dirname, 'index.html'),
        award: path.resolve(__dirname, 'award.html'),
        article_two_architects: path.resolve(__dirname, 'article-two-architects-one-code.html'),
      },
    },
  },
  server: {
    proxy: {
      // Gala registration + admin dashboard API (server/ in this repo)
      '/api/gala': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/admin': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/health': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/questions': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/feedback': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/community': { target: 'http://localhost:5091', changeOrigin: true },
      '/api/guest-prefill': { target: 'http://localhost:5091', changeOrigin: true },
      // Server-rendered pages: personal invitations, guest link and Youth Leader applications
      '/invite/': { target: 'http://localhost:5091', changeOrigin: true },
      '/rsvp/': { target: 'http://localhost:5091', changeOrigin: true },
      '/youthleaders': { target: 'http://localhost:5091', changeOrigin: true },
      '^/ask(/|$)': { target: 'http://localhost:5091', changeOrigin: true },
      '/screen': { target: 'http://localhost:5091', changeOrigin: true },
      // Proxy API requests to local backend
      '/api': {
        target: 'http://localhost:5500/api/v1',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      // Proxy media requests to local backend API
      '/media': {
        target: 'http://localhost:5500/api/v1',
        changeOrigin: true,
      },
      // Proxy uploads (images) - these are served from root, not /api/v1
      '/uploads': {
        target: 'http://localhost:5500',
        changeOrigin: true,
        secure: false,
      },
      // Proxy events endpoint
      '/events': {
        target: 'http://localhost:5500/api/v1',
        changeOrigin: true,
      },
    },
    port: 5046,
  },
})
