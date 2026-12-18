'use client'

import { useRouter } from 'next/navigation'
import Cookies from 'js-cookie'

export const useLogout = () => {
  const router = useRouter()

  const logout = () => {
    // Revocar la sesión en el servidor antes de borrar el token. No se espera la
    // respuesta: `keepalive` la deja terminar aunque se cambie de pantalla.
    const token = Cookies.get('token')
    if (token) {
      fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        keepalive: true,
      })?.catch(() => {})
    }

    document.cookie = 'rol=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'refresh_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'dni=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'gym_id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'name=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'gym_name=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'
    document.cookie = 'email=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC;'

    if (typeof window !== 'undefined') {
      localStorage.clear()
      sessionStorage.clear()
    }

    router.replace('/login')
  }

  return logout
}
