import {
  getGymPlans,
  getGymPlanById,
  createGymPlan,
  updateGymPlan,
  deleteGymPlan,
} from '../services/gymPlans.supabase.js'
import { pick } from '../utilities/pick.js'

const COLUMNAS = ['name', 'price', 'max_alumnos', 'stats', 'classes', 'services', 'appointments', 'portal', 'settings', 'products']

export const handleGetGymPlans = async (req, res) => {
  try {
    const plans = await getGymPlans()
    res.json(plans)
  } catch (err) {
    console.error('Error al obtener planes de gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export const handleGetGymPlanById = async (req, res) => {
  try {
    const { id } = req.params
    const plan = await getGymPlanById(id)
    res.json(plan)
  } catch (err) {
    console.error('Error al obtener plan de gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export const handleCreateGymPlan = async (req, res) => {
  try {
    const plan = await createGymPlan(pick(req.body, COLUMNAS))
    res.status(201).json(plan)
  } catch (err) {
    console.error('Error al crear plan de gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export const handleUpdateGymPlan = async (req, res) => {
  try {
    const { id } = req.params
    const plan = await updateGymPlan(id, pick(req.body, COLUMNAS))
    res.json(plan)
  } catch (err) {
    console.error('Error al actualizar plan de gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export const handleDeleteGymPlan = async (req, res) => {
  try {
    const { id } = req.params
    await deleteGymPlan(id)
    res.status(204).end()
  } catch (err) {
    console.error('Error al eliminar plan de gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}
