import express from 'express'
import { verifyToken } from '../middleware/auth.js'
import { requireRole } from '../middleware/requireRole.js'
import { requireCron } from '../middleware/cronAuth.js'
import { limitar } from '../utilities/limites.js'
import {
  postConnect,
  getStatus,
  getQr,
  postDisconnect,
  postTest,
  postTestAlert,
  postSimulate,
  postTriggerGym,
  postTriggerAll,
  postTriggerAllOwner,
  postCancelGym,
  postCancelAll,
  getRuns,
  getGymRun,
  getDryRunAll,
  getMensajes,
  getMensajesCalendar,
  getOwnerMensajes,
  patchConfig,
  getConfig
} from '../controllers/whatsapp.controller.js'

const router = express.Router()

// El WhatsApp del gimnasio habla en su nombre: lo maneja solo quien administra.
const admin = [verifyToken, requireRole(1, 2)]
const limiteEnvios = limitar({ max: 10, porUsuario: true, mensaje: 'Demasiados envíos seguidos. Esperá unos minutos.' })

// Cron público con header secret
router.post('/trigger-all', requireCron, postTriggerAll)
router.get('/dry-run-all', verifyToken, requireRole(1), getDryRunAll)

// Owner: mensajes de WhatsApp de todos los gimnasios (rol OWNER = 1)
router.get('/owner/mensajes', verifyToken, requireRole(1), getOwnerMensajes)
// Owner: envío REAL manual de todos los gyms (el del cron usa CRON_SECRET)
router.post('/owner/trigger-all', verifyToken, requireRole(1), postTriggerAllOwner)
// Owner: frenar los envíos en curso y ver el progreso mientras corren.
router.post('/owner/cancel-all', verifyToken, requireRole(1), postCancelAll)
router.get('/owner/runs', verifyToken, requireRole(1), getRuns)

// Operaciones por gym (rol administrador; el controller comprueba que sea el suyo)
router.post('/gyms/:gymId/connect', admin, postConnect)
router.get('/gyms/:gymId/status', admin, getStatus)
router.get('/gyms/:gymId/qr', admin, getQr)
router.post('/gyms/:gymId/disconnect', admin, postDisconnect)
router.post('/gyms/:gymId/test', admin, limiteEnvios, postTest)
// Prueba de alerta: sin JWT, con el secreto del cron en el header.
router.post('/gyms/:gymId/test-alert', requireCron, postTestAlert)
router.post('/gyms/:gymId/simulate', admin, postSimulate)
router.post('/gyms/:gymId/trigger', admin, limiteEnvios, postTriggerGym)
router.post('/gyms/:gymId/cancel', admin, postCancelGym)
router.get('/gyms/:gymId/run', admin, getGymRun)
router.get('/gyms/:gymId/mensajes', admin, getMensajes)
router.get('/gyms/:gymId/mensajes/calendar', admin, getMensajesCalendar)
router.get('/gyms/:gymId/config', admin, getConfig)
router.patch('/gyms/:gymId/config', admin, patchConfig)

export default router
