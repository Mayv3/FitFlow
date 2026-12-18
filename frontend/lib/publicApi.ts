import axios from 'axios'

/**
 * Datos públicos (gimnasio), sin token: una sesión del personal vencida en este
 * navegador no tiene que afectar al portal del alumno.
 */
export const publicApi = axios.create({
  baseURL: process.env.NEXT_PUBLIC_BACKEND_URL,
})
