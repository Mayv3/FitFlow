import { rateLimit } from 'express-rate-limit'

/**
 * Límite de intentos. Por defecto cuenta por IP; con `porUsuario` (después de
 * verifyToken) cuenta por cuenta, para no castigar a toda la red del gimnasio.
 */
export function limitar({ max, minutos = 15, porUsuario = false, soloFallidos = false, mensaje }) {
  return rateLimit({
    windowMs: minutos * 60_000,
    limit: max,
    skipSuccessfulRequests: soloFallidos,
    standardHeaders: true,
    legacyHeaders: false,
    ...(porUsuario ? { keyGenerator: (req) => `u:${req.user.id}` } : {}),
    message: { error: mensaje ?? `Demasiados intentos. Probá de nuevo en ${minutos} minutos.` },
  })
}
