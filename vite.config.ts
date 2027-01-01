import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Relative base: works on GitHub Pages and on a custom domain.
export default defineConfig({ base: './', plugins: [react()], test: { include: ['tests/**/*.test.ts'] } })
