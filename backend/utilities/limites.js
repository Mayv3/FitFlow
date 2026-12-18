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

// Portal del alumno. Muchos alumnos salen por la misma IP (el wifi del gimnasio).

/**
 * Ingreso por DNI: solo cuentan los intentos fallidos. Las dos rutas que reciben
 * un DNI comparten el contador.
 */
export const limiteIngresoPortal = limitar({ max: 10, soloFallidos: true })

/** Clases y turnos públicos: tope amplio sobre todos los pedidos. */
export const limiteTurnosPublicos = limitar({ max: 900 })
