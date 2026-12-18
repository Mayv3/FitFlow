import axios from 'axios'

/**
 * Cliente del portal del alumno. Separado de `api` a propósito: ese agrega el
 * token del personal y renueva su sesión, y acá solo vale el token del alumno.
 */
export const PORTAL_TOKEN_KEY = 'gym_alumno_token'

export const portalApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_URL,
})

/** Datos públicos (gimnasio): sin ningún token. */
export const publicApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_URL,
})

portalApi.interceptors.request.use((config) => {
  const token = localStorage.getItem(PORTAL_TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export function cerrarSesionPortal() {
  localStorage.removeItem(PORTAL_TOKEN_KEY)
  localStorage.removeItem('gym_id')
  localStorage.removeItem('gym_slug')
  localStorage.removeItem('gym_alumno') // ficha que guardaba la versión anterior
}
