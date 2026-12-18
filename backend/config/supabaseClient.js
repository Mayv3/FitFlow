import { createClient } from '@supabase/supabase-js'

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' }) // local dev (tiene prioridad)
dotenv.config()                        // fallback a .env (producción)

// El servidor no guarda sesiones: un cliente compartido con la sesión de un
// usuario mezclaría pedidos de personas distintas.
const SIN_SESION = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

export const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  SIN_SESION
)

export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY,
  SIN_SESION
)

/** Cliente anon desechable para login y refresh: la sesión queda solo en él. */
export function crearClienteAuth() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, SIN_SESION)
}
