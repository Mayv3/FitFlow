import express from 'express'
import {
  enviarEmailsPorVencer,
  previewVencimientoGymPlans,
  enviarEmailsVencimientoGymPlans,
  getGymEmailLogs,
  backfillBrevoLogs
} from '../services/mailing.brevo.fitnessflow.js'
import { workerEnvios } from '../services/cola/worker.js'
import { verifyToken } from '../middleware/auth.js'
import { requireRole } from '../middleware/requireRole.js'
import { requireCronOrOwner } from '../middleware/cronAuth.js'

const router = express.Router()

// Ninguna ruta de este router es pública: envían correo o devuelven datos de
// todos los gimnasios. El cron manda `x-cron-secret`; el panel, el JWT del owner.
const soloOwner = [verifyToken, requireRole(1)]

/**
 * POST /api/emails/preview-vencimientos
 * Modo prueba - muestra en consola quiénes recibirían los emails sin enviar nada
 * Body (opcional): { gymIds: ['gym-id-1', 'gym-id-2'] }
 */
router.post('/preview-vencimientos', requireCronOrOwner, async (req, res) => {
  try {
    const gymIds = (req.body && req.body.gymIds) ? req.body.gymIds : []
    const resultado = await enviarEmailsPorVencer({ previewOnly: true, gymIds })
    res.json({ 
      success: true, 
      message: 'Preview completado. Revisa los detalles a continuación.',
      data: resultado
    })
  } catch (error) {
    console.error('❌ Error en preview:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

/**
 * POST /api/emails/enviar-vencimientos
 * Encola los emails reales de vencimiento (hoy y en 3 días); el worker de la
 * cola los envía de a uno por segundo. Responde en segundos.
 * Body (opcional): { gymIds: ['gym-id-1', 'gym-id-2'] }
 * CUIDADO: Esto realmente envía correos
 */
router.post('/enviar-vencimientos', requireCronOrOwner, async (req, res) => {
  try {
    const gymIds = (req.body && req.body.gymIds) ? req.body.gymIds : []
    const resultado = await enviarEmailsPorVencer({ previewOnly: false, gymIds })
    workerEnvios.revisarAhora()
    res.json({
      success: true,
      message: 'Emails encolados: se envían en segundo plano',
      data: resultado
    })
  } catch (error) {
    console.error('❌ Error al enviar vencimientos:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

// ===================================================================
//  VENCIMIENTO DE PLANES DE GIMNASIOS (Suscripciones a FitnessFlow)
// ===================================================================

/**
 * GET /api/emails/preview-vencimiento-gym-plans
 * Preview: muestra qué gimnasios tienen el plan vencido o por vencer,
 * con todos sus datos, sin enviar ningún mail.
 */
router.get('/preview-vencimiento-gym-plans', requireCronOrOwner, async (req, res) => {
  try {
    const resultado = await previewVencimientoGymPlans()
    res.json({
      success: true,
      message: 'Preview de vencimiento de planes de gimnasios.',
      data: resultado
    })
  } catch (error) {
    console.error('❌ Error en preview gym plans:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

/**
 * POST /api/emails/enviar-vencimiento-gym-plans
 * Envía los mails reales de vencimiento al administrador con los datos
 * de cada gimnasio cuyo plan venció o está por vencer.
 * CUIDADO: Esto realmente envía correos.
 */
router.post('/enviar-vencimiento-gym-plans', requireCronOrOwner, async (req, res) => {
  try {
    const resultado = await enviarEmailsVencimientoGymPlans()
    res.json({
      success: true,
      message: 'Emails de vencimiento de planes enviados al administrador.',
      data: resultado
    })
  } catch (error) {
    console.error('❌ Error al enviar vencimiento gym plans:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

/**
 * GET /api/emails/logs
 * Devuelve historial de emails enviados a gimnasios, agrupados por gimnasio.
 */
router.get('/logs', soloOwner, async (req, res) => {
  try {
    const limit = req.query.limit ? Math.min(parseInt(req.query.limit, 10) || 500, 2000) : 500
    let backfill = null
    if (req.query.sync === 'true' || req.query.sync === '1') {
      try {
        backfill = await backfillBrevoLogs({})
      } catch (e) {
        console.error('⚠️ Backfill on /logs failed:', e.message)
        backfill = { error: 'No se pudo sincronizar con Brevo' }
      }
    }
    const data = await getGymEmailLogs({ limit })
    res.json({ success: true, data, backfill })
  } catch (error) {
    console.error('❌ Error obteniendo logs de emails:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

/**
 * POST /api/emails/backfill-brevo
 * Trae eventos "sent" desde Brevo y los inserta en gym_email_logs.
 * Body opcional: { fecha: 'YYYY-MM-DD' }. Default: hoy (America/Argentina/Cordoba).
 */
router.post('/backfill-brevo', requireCronOrOwner, async (req, res) => {
  try {
    const fecha = req.body?.fecha || null
    const data = await backfillBrevoLogs({ fecha })
    res.json({ success: true, data })
  } catch (error) {
    console.error('❌ Error backfill Brevo:', error)
    res.status(500).json({ error: 'No se pudo completar la operación de correo' })
  }
})

export default router
