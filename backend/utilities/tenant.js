// Los servicios que usan service_role saltean el RLS: el aislamiento entre
// gimnasios se garantiza con estas comprobaciones y filtrando por gym_id.

export class NoEncontradoError extends Error {
  constructor(mensaje = 'No encontrado') {
    super(mensaje)
    this.status = 404
  }
}

export function exigirGym(gymId) {
  if (!gymId) throw new NoEncontradoError()
}

/** Falla salvo que la fila `id` de `tabla` sea del gimnasio `gymId`. */
export async function assertEnGym(db, tabla, id, gymId, { soloVigentes = true } = {}) {
  exigirGym(gymId)
  if (id === undefined || id === null || id === '') throw new NoEncontradoError()
  let q = db.from(tabla).select('id').eq('id', id).eq('gym_id', gymId)
  if (soloVigentes) q = q.is('deleted_at', null)
  const { data, error } = await q.maybeSingle()
  if (error) throw error
  if (!data) throw new NoEncontradoError()
}
