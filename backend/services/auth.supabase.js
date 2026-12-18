import { crearClienteAuth, supabaseAdmin } from '../config/supabaseClient.js'
import { cuentaActiva } from './cuentas.supabase.js'

export async function registerUser({ email, password, dni, gym_id, role_id, name }) {
  const { data: authList, error: listError } = await supabaseAdmin.auth.admin.listUsers()
  if (listError) throw listError

  const existingAuthUser = authList?.users?.find(u => u.email === email)

  if (existingAuthUser) {
    // Buscar en tabla users
    const { data: dbUser, error: dbError } = await supabaseAdmin
      .from("users")
      .select("*")
      .eq("auth_user_id", existingAuthUser.id)
      .single()

    if (dbError && dbError.code !== "PGRST116") throw dbError // salvo "no rows found"

    if (dbUser?.deleted_at) {
      const { data: updatedAuth, error: updateAuthError } =
        await supabaseAdmin.auth.admin.updateUserById(existingAuthUser.id, {
          password,
          ban_duration: 'none', // se bloqueó al eliminarlo
          user_metadata: { dni, gym_id, role_id, name },
          app_metadata: { gym_id, role_id }, // llave de inquilino para RLS (no manipulable)
        })
      if (updateAuthError) throw updateAuthError

      const { data: revived, error: reviveError } = await supabaseAdmin
        .from("users")
        .update({
          deleted_at: null,
          dni,
          gym_id,
          role_id,
          name,
        })
        .eq("id", dbUser.id)
        .select("*")
        .single()

      if (reviveError) throw reviveError
      return { user_id: existingAuthUser.id, ...revived }
    }

    throw new Error("Ya existe un usuario registrado con este correo electrónico")
  }

  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    user_metadata: { dni, gym_id, role_id, name },
    app_metadata: { gym_id, role_id }, // llave de inquilino para RLS (no manipulable)
    email_confirm: true,
  })
  if (authError) throw authError

  const auth_user_id = authData.user.id

  const { data: insertData, error: insertError } = await supabaseAdmin
    .from("users")
    .insert({ dni, gym_id, role_id, auth_user_id, name })
    .select("*")
    .single()

  if (insertError) throw insertError

  return { user_id: auth_user_id, ...insertData }
}



export async function loginUser({ email, password }) {
  const { data, error } = await crearClienteAuth().auth.signInWithPassword({ email, password })

  if (error) {
    let message = "Ocurrió un error inesperado. Intentalo de nuevo."

    if (error.message === "Invalid login credentials") {
      message = "Correo o contraseña incorrectos"
    } else if (error.message === "Email not confirmed") {
      message = "Tu correo aún no fue confirmado. Revisá tu bandeja de entrada."
    } else if (error.message === "User not found") {
      message = "El usuario no existe"
    } else if (error.message === "Invalid token") {
      message = "El enlace de verificación es inválido o ha expirado"
    } else if (error.message === "Token has expired or is invalid") {
      message = "El enlace de verificación ha expirado o no es válido"
    } else if (error.message === "User already registered") {
      message = "Este correo ya está registrado"
    } else if (error.message === "Email rate limit exceeded") {
      message = "Demasiados intentos. Esperá un momento antes de volver a intentar."
    } else if (error.message === "Password should be at least 6 characters") {
      message = "La contraseña debe tener al menos 6 caracteres"
    }

    throw new Error(message)
  }

  const { session, user } = data
  if (!session || !user) throw new Error("Error en la autenticación: sesión o usuario no disponibles")
  if (!(await cuentaActiva(user.id))) throw new Error("Correo o contraseña incorrectos")

  // supabaseAdmin (service_role) para que el fetch del perfil no dependa del RLS
  // ni de la sesion del cliente anon compartido (ver backend/sql/rls_multitenant.sql)
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("users")
    .select(`
      id,
      dni,
      gym_id,
      role_id,
      auth_user_id,
      name,
      gyms ( name, settings, logo_url )
    `)
    .eq("auth_user_id", user.id)
    .single()

  if (profileError) throw new Error("No se pudo obtener el perfil del usuario")

  return { session, profile }
}

export async function refreshTokenService(refresh_token) {
  const { data, error } = await crearClienteAuth().auth.refreshSession({ refresh_token })

  if (error || !data.session || !(await cuentaActiva(data.session.user.id))) {
    throw new Error("Sesión inválida o vencida. Iniciá sesión de nuevo.")
  }

  return { session: data.session }
}

/** Revoca la sesión a la que pertenece el token (no las de otros dispositivos). */
export async function logoutUser(accessToken) {
  const { error } = await supabaseAdmin.auth.admin.signOut(accessToken, 'local')
  if (error) throw error
}

export async function forgotPasswordService(email) {
  try {
    const { error } = await crearClienteAuth().auth.resetPasswordForEmail(email, {
      redirectTo: `${process.env.APP_URL}/reset-password`,
    })

    if (error) {
      console.error("Error al pedir el correo de recuperación:", error.message)
      return { success: false, error: "No se pudo enviar el correo de recuperación", status: 400 }
    }

    return { success: true, status: 200 }
  } catch (err) {
    console.error("Service error:", err)
    return { success: false, error: "Error en el servicio", status: 500 }
  }
}

// El enlace de recuperación entrega una sesión con método "otp" (según el flujo,
// "recovery" o "magiclink"). La app solo inicia sesión con contraseña.
const METODOS_DE_ENLACE = ['otp', 'recovery', 'magiclink']
const VIGENCIA_ENLACE_S = 3600

/** Solo llamar con un token que Supabase ya validó: acá no se revisa la firma. */
export function esDeRecuperacion(token, ahora = Date.now()) {
  try {
    const { amr } = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'))
    const ok = amr.some((m) => METODOS_DE_ENLACE.includes(m.method) && ahora / 1000 - m.timestamp <= VIGENCIA_ENLACE_S)
    if (!ok) console.warn('[reset] token rechazado; métodos:', amr.map((m) => m.method).join(','))
    return ok
  } catch {
    return false
  }
}

export async function resetPasswordService(access_token, newPassword) {
  try {
    const { data, error: tokenError } = await supabaseAdmin.auth.getUser(access_token)
    if (tokenError || !data?.user) {
      return { success: false, error: "Token de recuperación inválido o vencido", status: 401 }
    }

    // Un token de sesión común no alcanza: cambiar así la contraseña no pide la actual.
    if (!esDeRecuperacion(access_token)) {
      return { success: false, error: "Token de recuperación inválido o vencido", status: 401 }
    }

    if (String(newPassword).length < 6) {
      return { success: false, error: "La contraseña debe tener al menos 6 caracteres.", status: 400 }
    }

    // Por id del dueño del token: nunca a través de una sesión compartida.
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.user.id, { password: newPassword })
    if (error) {
      console.error("Error al restablecer contraseña:", error.message)
      return { success: false, error: "No se pudo actualizar la contraseña", status: 400 }
    }

    return { success: true, status: 200, message: "Contraseña actualizada correctamente" }
  } catch (err) {
    console.error("Service error:", err)
    return { success: false, error: "Error en el servicio", status: 500 }
  }
}
