import { supabaseAdmin, crearClienteAuth } from "../config/supabaseClient.js"
import { bloquearCuenta } from "./cuentas.supabase.js"

export async function listUsers(gymId) {
  let query = supabaseAdmin
    .from("users")
    .select("id, name, dni, role_id, gym_id, auth_user_id")
    .is("deleted_at", null)
    .order("id", { ascending: true })

  if (gymId) {
    query = query.eq("gym_id", gymId)
  }

  const { data: users, error } = await query
  if (error) throw error

  const { data: allAuth } = await supabaseAdmin.auth.admin.listUsers()

  const enriched = users.map(u => {
    const authUser = allAuth.users.find(a => a.id === u.auth_user_id)
    return {
      ...u,
      email: authUser?.email ?? null,
    }
  })

  return enriched
}

export async function changePasswordService(email, currentPassword, newPassword) {
  try {
    // 1. Verificar contraseña actual (login controlado)
    const { data: loginData, error: loginError } =
      await crearClienteAuth().auth.signInWithPassword({
        email,
        password: currentPassword,
      })

    if (loginError || !loginData.user) {
      return {
        success: false,
        status: 401,
        error: "Contraseña actual incorrecta",
      }
    }

    const userId = loginData.user.id

    // 2. Cambiar contraseña con ADMIN (sin sesión)
    const { error: updateError } =
      await supabaseAdmin.auth.admin.updateUserById(userId, {
        password: newPassword,
      })

    if (updateError) {
      console.error(updateError)
      return {
        success: false,
        status: 500,
        error: "No se pudo actualizar la contraseña",
      }
    }

    return { success: true, status: 200 }
  } catch (err) {
    console.error("Service error:", err)
    return {
      success: false,
      status: 500,
      error: "Error en el servicio",
    }
  }
}

// gymId: null para no filtrar (owner); cualquier otro valor limita a ese gym
// y deja afuera a las cuentas owner, aunque figuren en ese gym.
const OWNER = 1

export async function updateUserRole(userId, newRoleId, gymId = null) {
  let query = supabaseAdmin
    .from("users")
    .update({ role_id: newRoleId })
    .eq("id", userId)
    .is("deleted_at", null)
  if (gymId !== null) query = query.eq("gym_id", gymId).neq("role_id", OWNER)

  const { data, error } = await query.select("*").single()

  if (error) throw error

  // Sincronizar app_metadata.role_id en auth (es la llave que usa el RLS)
  if (data?.auth_user_id) {
    try {
      await supabaseAdmin.auth.admin.updateUserById(data.auth_user_id, {
        app_metadata: { gym_id: data.gym_id, role_id: newRoleId },
      })
    } catch (e) {
      console.error("No se pudo sincronizar app_metadata.role_id:", e?.message)
    }
  }

  return data
}

export async function deleteUser(userId, gymId = null) {
  let query = supabaseAdmin
    .from("users")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", userId)
  if (gymId !== null) query = query.eq("gym_id", gymId).neq("role_id", OWNER)

  const { data, error } = await query.select("*").single()

  if (error) throw error

  // Sin esto la cuenta de Auth seguía pudiendo iniciar sesión. Si falla, se
  // avisa: el backend igual la rechaza por deleted_at.
  if (data?.auth_user_id) await bloquearCuenta(data.auth_user_id)
  return data
}