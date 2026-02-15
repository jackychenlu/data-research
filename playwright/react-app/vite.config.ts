import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react'
          if (id.includes('react-router-dom')) return 'vendor-router'
          if (id.includes('framer-motion')) return 'vendor-motion'
          if (id.includes('recharts')) return 'vendor-recharts'
          if (id.includes('@radix-ui')) return 'vendor-radix'
          if (id.includes('@tanstack/react-virtual')) return 'vendor-virtual'
        },
      },
    },
  },
})
