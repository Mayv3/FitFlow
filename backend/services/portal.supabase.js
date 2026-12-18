import { supabaseAdmin } from '../config/supabaseClient.js'
import { fechaArgentina } from '../utilities/moment.js'
import { assertEnGym } from '../utilities/tenant.js'

async function gymVigente(gymId) {
  const { data, error } = await supabaseAdmin
    .from('gyms')
    .select('id, name')
    .eq('id', gymId)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Para mandar el código: null si el gym o el alumno no existen. */
export async function buscarAlumnoPortal(gymId, dni) {
  const gym = await gymVigente(gymId)
  if (!gym) return null
  const { data, error } = await supabaseAdmin
    .from('alumnos')
    .select('id, email')
    .eq('gym_id', gymId)
    .eq('dni', dni)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data ? { id: data.id, email: data.email, gymNombre: gym.name } : null
}

/** El token sigue valiendo solo si el alumno y su gimnasio siguen activos. */
export async function sesionVigente({ alumnoId, gymId }) {
  if (!(await gymVigente(gymId))) return false
  const { data, error } = await supabaseAdmin
    .from('alumnos')
    .select('id')
    .eq('id', alumnoId)
    .eq('gym_id', gymId)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return !!data
}

export async function clasesDelGym(gymId) {
  const { data, error } = await supabaseAdmin
    .from('clases')
    .select('id, nombre, descripcion, capacidad_default, gym_id')
    .eq('gym_id', gymId)
    .is('deleted_at', null)
    .order('nombre')
  if (error) throw error
  return data ?? []
}

/** Sesiones de una clase del gym, con cupos y la inscripción propia. */
export async function sesionesParaAlumno(claseId, { alumnoId, gymId }) {
  await assertEnGym(supabaseAdmin, 'clases', claseId, gymId)

  const { data, error } = await supabaseAdmin
    .from('clases_sesiones')
    .select('id, clase_id, dia_semana, hora_inicio, capacidad, gym_id, fecha_proxima')
    .eq('clase_id', claseId)
    .eq('gym_id', gymId)
    .is('deleted_at', null)
    .order('fecha_proxima', { ascending: true, nullsLast: true })
    .order('hora_inicio', { ascending: true })
  if (error) throw error
  if (!data?.length) return []

  // Una sola query para todas las sesiones.
  const { data: inscripciones, error: insError } = await supabaseAdmin
    .from('clases_inscripciones')
    .select('sesion_id, alumno_id, es_fija, alumno:alumnos(fecha_de_vencimiento)')
    .in('sesion_id', data.map((s) => s.id))
    .in('estado', ['inscripto', 'asistio'])
  if (insError) throw insError

  // Ocupan cupo: inscriptos/asistidos, excluyendo fijas con el plan vencido
  const today = fechaArgentina()
  const ocupados = new Map()
  const propias = new Map()
  for (const i of inscripciones ?? []) {
    if (!i.es_fija || (i.alumno?.fecha_de_vencimiento ?? '') >= today) {
      ocupados.set(i.sesion_id, (ocupados.get(i.sesion_id) ?? 0) + 1)
    }
    if (String(i.alumno_id) === String(alumnoId)) propias.set(i.sesion_id, i)
  }

  return data.map((sesion) => ({
    ...sesion,
    inscrito: propias.has(sesion.id),
    es_fija: propias.get(sesion.id)?.es_fija || false,
    cupos_disponibles: sesion.capacidad - (ocupados.get(sesion.id) ?? 0),
  }))
}

/** Borra la inscripción propia. 'no_encontrada' | 'ya_asistio' | 'ok' */
export async function cancelarInscripcion(sesionId, { alumnoId, gymId }) {
  await assertEnGym(supabaseAdmin, 'clases_sesiones', sesionId, gymId)

  const { data, error } = await supabaseAdmin
    .from('clases_inscripciones')
    .select('id, sesion_id, estado')
    .eq('sesion_id', sesionId)
    .eq('alumno_id', alumnoId)
    .in('estado', ['inscripto', 'asistio'])
    .maybeSingle()
  if (error) throw error
  if (!data) return 'no_encontrada'
  if (data.estado === 'asistio') return 'ya_asistio'

  const { error: deleteError } = await supabaseAdmin
    .from('clases_inscripciones')
    .delete()
    .eq('id', data.id)
  if (deleteError) throw deleteError
  return 'ok'
}
