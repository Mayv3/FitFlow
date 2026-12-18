// src/routes/suscriptions.routes.js
import { Router } from 'express'
import {
  handleGetSuscriptions,
  handleGetSuscriptionById,
  handleGetSuscriptionsByGymId,
  handleGetActiveSuscriptionByGymId,
  handleGetGymPlan,
  handleCreateSuscription,
  handleUpdateSuscription,
  handleDeleteSuscription,
} from '../controllers/suscriptions.controller.js'
import { supaPerRequest } from '../middleware/supaPerRequest.js'
import { requireRole, requireOwnGym } from '../middleware/requireRole.js'

// Las suscripciones son la facturación del SaaS: solo el OWNER las escribe.
const ownerOnly = requireRole(1)
const gymPropio = requireOwnGym('gymId')

const router = Router()
router.use(supaPerRequest)

router.get('/', ownerOnly, handleGetSuscriptions)

router.get('/gym/:gymId', gymPropio, handleGetSuscriptionsByGymId)
router.get('/gym/:gymId/active', gymPropio, handleGetActiveSuscriptionByGymId)
router.get('/gym/:gymId/plan', gymPropio, handleGetGymPlan)

router.get('/:id', ownerOnly, handleGetSuscriptionById)
router.post('/', ownerOnly, handleCreateSuscription)
router.put('/:id', ownerOnly, handleUpdateSuscription)
router.delete('/:id', ownerOnly, handleDeleteSuscription)

export default router
