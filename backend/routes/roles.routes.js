import { Router } from 'express'
import {
  listRoles,
  getRole,
  addRole,
  editRole,
  removeRole
} from '../controllers/roles.controller.js'
import { requireRole } from '../middleware/requireRole.js'

// roles es global: solo el OWNER la modifica.
const ownerOnly = requireRole(1)

const router = Router()
router.get('/', listRoles)
router.get('/:id', getRole)
router.post('/', ownerOnly, addRole)
router.put('/:id', ownerOnly, editRole)
router.delete('/:id', ownerOnly, removeRole)

export default router
