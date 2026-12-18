import { supabaseAdmin } from '../config/supabaseClient.js'

// Una cuenta de Supabase Auth sigue existiendo aunque el usuario se haya dado de
// baja en FitFlow: el estado real está en public.users y en su gimnasio.

export function cuentaHabilitada(fila) {
  if (!fila || fila.deleted_at) return false
  if (Number(fila.role_id) === 1) return true // el OWNER no depende de un gimnasio
  return !fila.gyms?.deleted_at
}

export async function cuentaActiva(authUserId) {
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('role_id, deleted_at, gyms ( deleted_at )')
    .eq('auth_user_id', authUserId)
  if (error) throw error
  return (data ?? []).some(cuentaHabilitada)
}

// ~100 años: Supabase no tiene "para siempre".
const BLOQUEO = '876000h'

/** Bloquea el login y la renovación, y saca la llave de gimnasio y rol. */
export async function bloquearCuenta(authUserId) {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(authUserId, {
    ban_duration: BLOQUEO,
    app_metadata: { gym_id: null, role_id: null },
  })
  if (error) throw error
}
