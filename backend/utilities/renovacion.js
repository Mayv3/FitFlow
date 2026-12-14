// Renovación automática: el mini ERP de cobros avisa qué gym pagó y qué mes.
// Sin imports de Supabase para poder probarlo sin base (las dependencias entran por parámetro).
import { createHash, timingSafeEqual } from 'node:crypto'

const hash = (v) => createHash('sha256').update(String(v ?? '')).digest()

export function createRenovar({ getClave, getActiva, actualizar, limpiarCache }) {
  return async function renovar(req, res) {
    const clave = getClave()
    if (!clave || clave.length < 32) {
      return res.status(503).json({ error: 'La renovación automática no está configurada en FitFlow' })
    }
    if (!timingSafeEqual(hash(req.headers['x-clave']), hash(clave))) {
      return res.status(401).json({ error: 'Clave de integración incorrecta' })
    }

    const { gymId, periodo } = req.body ?? {}
    if (typeof gymId !== 'string' || !gymId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) {
      return res.status(400).json({ error: 'Faltan el gimnasio o el mes' })
    }

    try {
      const sub = await getActiva(gymId)
      if (!sub) return res.status(404).json({ error: 'El gimnasio no tiene una suscripción activa' })

      // Pagado el mes, vence el 1 del siguiente a las 12:00 de Argentina.
      const [anio, mes] = periodo.split('-').map(Number)
      const hasta = new Date(Date.UTC(anio, mes, 1, 15))

      // Solo alarga: no acorta ni le pone fecha a una suscripción que no vence.
      if (!sub.end_at || new Date(sub.end_at) >= hasta) {
        return res.json({ cambiado: false, hasta: sub.end_at ?? null })
      }
      const nueva = await actualizar(sub.id, { end_at: hasta.toISOString() })
      await limpiarCache(`suscription:plan:${sub.gym_id}`)
      res.json({ cambiado: true, hasta: nueva.end_at })
    } catch (err) {
      console.error('Error en la renovación automática:', err)
      res.status(500).json({ error: 'FitFlow no pudo actualizar la suscripción' })
    }
  }
}
