import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Chỉ được dùng trong phần 3D tải sau, khai báo trước để lúc phát triển khỏi phải tải lại trang.
  optimizeDeps: { include: ['three/examples/jsm/geometries/RoundedBoxGeometry.js'] },
})
