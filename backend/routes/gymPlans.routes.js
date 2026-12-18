import { Router } from 'express'
import {
  handleGetGymPlans,
  handleGetGymPlanById,
  handleCreateGymPlan,
  handleUpdateGymPlan,
  handleDeleteGymPlan,
} from '../controllers/gymPlans.controller.js'
import { supaPerRequest } from '../middleware/supaPerRequest.js'
import { requireRole } from '../middleware/requireRole.js'

// gym_plans es global (los planes del SaaS): solo el OWNER los modifica.
const ownerOnly = requireRole(1)

const router = Router()
router.use(supaPerRequest)

router.get('/', handleGetGymPlans)
router.get('/:id', handleGetGymPlanById)
router.post('/', ownerOnly, handleCreateGymPlan)
router.put('/:id', ownerOnly, handleUpdateGymPlan)
router.delete('/:id', ownerOnly, handleDeleteGymPlan)

export default router
