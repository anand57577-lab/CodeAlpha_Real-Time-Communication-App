import { useAppStore } from '../store/useAppStore'
import type { User } from '../types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
const DEMO = import.meta.env.VITE_ENABLE_DEMO_MODE === 'true'

if (!API_BASE_URL) {
  throw new Error('VITE_API_BASE_URL is required. Set it in frontend/.env before building.')
}

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

let refreshPromise: Promise<string | null> | null = null

export async function refreshAccessToken(): Promise<string | null> {
  if (DEMO) return null
  if (refreshPromise) return refreshPromise

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!response.ok) {
        useAppStore.getState().clearAuth()
        return null
      }
      const json = await response.json()
      const data = json.data as { accessToken: string; user: User }
      useAppStore.getState().setAuth(data.user, data.accessToken)
      return data.accessToken
    } catch {
      return null
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  if (DEMO) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    return {} as T
  }

  const { skipAuthRefresh, headers, ...rest } = options
  const token = useAppStore.getState().accessToken

  const makeRequest = (bearer: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: 'include',
      headers: {
        ...(rest.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...headers,
      },
    })

  let response = await makeRequest(token)

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/')) {
    const newToken = await refreshAccessToken()
    if (newToken) {
      response = await makeRequest(newToken)
    }
  }

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new ApiError(
      body.message || `Request failed (${response.status})`,
      response.status,
      body.code,
      body.details
    )
  }

  return (body && typeof body === 'object' && 'data' in body ? body.data : body) as T
}

export function apiUpload<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const send = (token: string | null, retried: boolean) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${API_BASE_URL}${path}`, true)
      xhr.withCredentials = true
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`)
      }
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100))
        }
      }
      xhr.onload = async () => {
        if (xhr.status === 401 && !retried) {
          const fresh = await refreshAccessToken()
          if (fresh) {
            send(fresh, true)
            return
          }
        }
        try {
          const json = JSON.parse(xhr.responseText || '{}')
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve((json.data ?? json) as T)
          } else {
            reject(new ApiError(json.message || 'Upload failed', xhr.status, json.code))
          }
        } catch {
          reject(new ApiError('Upload failed', xhr.status))
        }
      }
      xhr.onerror = () => reject(new ApiError('Network error during upload', 0))
      xhr.send(formData)
    }

    send(useAppStore.getState().accessToken, false)
  })
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

export const isDemoMode = DEMO
