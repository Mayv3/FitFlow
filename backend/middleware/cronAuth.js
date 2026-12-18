import { createHash, timingSafeEqual } from 'node:crypto'
import { verifyToken } from './auth.js'
import { requireRole } from './requireRole.js'

const hash = (v) => createHash('sha256').update(String(v ?? '')).digest()

/** Compara el header `x-cron-secret` con CRON_SECRET en tiempo constante. */
export function hasCronSecret(req) {
  const secret = process.env.CRON_SECRET
  const recibido = req.headers['x-cron-secret']
  if (!secret || typeof recibido !== 'string') return false
  return timingSafeEqual(hash(recibido), hash(secret))
}

export function requireCron(req, res, next) {
  if (!hasCronSecret(req)) return res.status(401).json({ error: 'unauthorized' })
  next()
}

const soloOwner = requireRole(1)

/** Para tareas que dispara el cron o el owner desde el panel. */
export function requireCronOrOwner(req, res, next) {
  if (req.headers['x-cron-secret'] !== undefined) return requireCron(req, res, next)
  return verifyToken(req, res, () => soloOwner(req, res, next))
}
