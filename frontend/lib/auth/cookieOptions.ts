/**
 * Atributos de las cookies de sesión. `secure` solo sobre HTTPS para no romper
 * el desarrollo en http://localhost. Siguen siendo legibles desde JavaScript.
 */
export function cookieOptions() {
  return {
    sameSite: 'lax' as const,
    secure: typeof window !== 'undefined' && window.location.protocol === 'https:',
  }
}
