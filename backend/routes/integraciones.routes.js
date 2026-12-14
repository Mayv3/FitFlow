import { Router } from 'express'
import { getActiveSuscriptionByGymId, updateSuscription } from '../services/suscriptions.supabase.js'
import { createRenovar } from '../utilities/renovacion.js'
import * as cache from '../utilities/cache.js'

const router = Router()

// Sin sesión de usuario: la llama el servidor del mini ERP con la clave compartida FITFLOW_CLAVE.
router.post('/renovar', createRenovar({
  getClave: () => process.env.FITFLOW_CLAVE,
  getActiva: getActiveSuscriptionByGymId,
  actualizar: updateSuscription,
  limpiarCache: cache.delPattern,
}))

export default router
