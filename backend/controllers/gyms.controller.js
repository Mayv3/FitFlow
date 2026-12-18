import { supabaseAdmin } from '../config/supabaseClient.js'
import { createGym, listGyms, updateGym, softDeleteGym, listDeletedGyms, restoreGym } from '../services/gyms.supabase.js'
import { isOwner } from '../middleware/requireRole.js'
import { fusionarTema, gymPublico } from '../utilities/gymSettings.js'

// La respuesta cambia según quién pide: que ninguna caché compartida la guarde.
const noCompartir = (req, res) => {
  res.vary('Authorization')
  if (req.user) res.set('Cache-Control', 'private, no-store')
}

export async function handleCreateGym(req, res) {
  try {
    const { name, settings, logo_url } = req.body
    if (!name) {
      return res.status(400).json({ error: 'El nombre del gimnasio es requerido' })
    }

    const gym = await createGym({
      name,
      settings: settings ?? {},
      logo_url: logo_url ?? null
    })

    return res.status(201).json(gym)
  } catch (err) {
    console.error('Error al crear gimnasio:', err)
    return res.status(500).json({ error: err.message })
  }
}

export async function handleListGyms(req, res) {
  try {
    const gyms = await listGyms()
    noCompartir(req, res)
    res.json(req.user && isOwner(req) ? gyms : gyms.map(gymPublico))
  } catch (err) {
    console.error('Error al listar gimnasios:', err)
    res.status(500).json({ error: err.message })
  }
}

export async function handleGetGym(req, res) {
  try {
    const { id } = req.params
    const includeSettings = String(req.query.include_settings || "").toLowerCase() === "true"
    const fields = includeSettings ? "id, name, logo_url, settings" : "id, name, logo_url"

    const { data, error } = await supabaseAdmin
      .from("gyms")
      .select(fields)
      .eq("id", id)
      .single()

    if (error) throw error
    if (!data) return res.status(404).json({ error: "Gimnasio no encontrado" })

    // Configuración completa solo para el owner y el personal de ese gimnasio.
    const completo = req.user && (isOwner(req) || String(req.gymId) === String(data.id))
    noCompartir(req, res)
    res.json(completo ? data : gymPublico(data))
  } catch (err) {
    console.error("Error al obtener gimnasio:", err)
    res.status(500).json({ error: err.message })
  }
}

export const handleUpdateGymSettings = async (req, res) => {
  try {
    const gymId = req.user.app_metadata.gym_id;
    if (!gymId) {
      return res.status(400).json({ error: "No se encontró gym_id en el token" })
    }

    const { data: actual, error: errorActual } = await supabaseAdmin
      .from("gyms")
      .select("settings")
      .eq("id", gymId)
      .single()
    if (errorActual) throw errorActual

    const { data, error } = await supabaseAdmin
      .from("gyms")
      .update({ settings: fusionarTema(actual?.settings, req.body) })
      .eq("id", gymId)
      .select()
      .single()

    if (error) throw error

    res.json(data)
  } catch (err) {
    console.error("Error al actualizar settings:", err)
    res.status(500).json({ error: "No se pudo actualizar el tema del gym" })
  }
}

export async function handleSoftDeleteGym(req, res) {
  try {
    const { id } = req.params
    const gym = await softDeleteGym(id)
    res.json(gym)
  } catch (err) {
    console.error('Error al eliminar gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export async function handleListDeletedGyms(req, res) {
  try {
    const gyms = await listDeletedGyms()
    res.json(gyms)
  } catch (err) {
    console.error('Error al listar gimnasios eliminados:', err)
    res.status(500).json({ error: err.message })
  }
}

export async function handleRestoreGym(req, res) {
  try {
    const { id } = req.params
    const gym = await restoreGym(id)
    res.json(gym)
  } catch (err) {
    console.error('Error al restaurar gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}

export const handleUpdateGym = async (req, res) => {
  try {
    const { id } = req.params
    const updates = req.body

    if (!id) {
      return res.status(400).json({ error: 'ID de gimnasio requerido' })
    }

    const gym = await updateGym(id, updates)
    res.json(gym)
  } catch (err) {
    console.error('Error al actualizar gimnasio:', err)
    res.status(500).json({ error: err.message })
  }
}
