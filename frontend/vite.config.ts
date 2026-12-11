import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function isHttpUrl(value: string) {
  return /^https?:\/\/[^/\s]+(?:\/.*)?$/i.test(value)
}

function isSocketUrl(value: string) {
  return /^(?:https?|wss?):\/\/[^/\s]+(?:\/.*)?$/i.test(value)
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const apiBaseUrl = env.VITE_API_BASE_URL?.trim()
  const socketUrl = env.VITE_SOCKET_URL?.trim()
  const demoMode = env.VITE_ENABLE_DEMO_MODE?.trim()
  const isSameOriginPath =
    apiBaseUrl !== undefined && apiBaseUrl.startsWith('/') && !apiBaseUrl.startsWith('//')

  if (!apiBaseUrl || (!isSameOriginPath && !isHttpUrl(apiBaseUrl))) {
    throw new Error('Set VITE_API_BASE_URL to an absolute HTTP(S) URL or a same-origin path in frontend/.env.')
  }
  if (!socketUrl || !isSocketUrl(socketUrl)) {
    throw new Error('Set VITE_SOCKET_URL to an absolute HTTP(S) or WS(S) URL in frontend/.env.')
  }
  if (demoMode !== 'true' && demoMode !== 'false') {
    throw new Error('Set VITE_ENABLE_DEMO_MODE to true or false in frontend/.env.')
  }
  if (mode === 'production' && demoMode === 'true') {
    throw new Error('Disable VITE_ENABLE_DEMO_MODE before building for production.')
  }

  return {
    plugins: [react(), tailwindcss()],
  }
})
