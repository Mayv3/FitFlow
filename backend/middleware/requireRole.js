// Roles: OWNER=1, ADMINISTRADOR=2, RECEPCIONISTA=3
// Must be used after verifyToken (depends on req.user)

export const isOwner = (req) => Number(req.user?.app_metadata?.role_id) === 1

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const roleId = Number(req.user?.app_metadata?.role_id)
    if (!roleId || !allowedRoles.includes(roleId)) {
      return res.status(403).json({ error: 'Acceso denegado: rol insuficiente' })
    }
    next()
  }
}

/** El owner ve cualquier gimnasio; el resto, solo el de su token. */
export function requireOwnGym(param) {
  return (req, res, next) => {
    if (isOwner(req) || (req.gymId && String(req.params[param]) === String(req.gymId))) return next()
    return res.status(403).json({ error: 'Acceso denegado' })
  }
}
