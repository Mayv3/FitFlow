// gyms.settings mezcla el tema (lo edita el gimnasio) con datos de operación:
// módulos pagos (los prende el OWNER) y la vinculación de WhatsApp (la maneja
// el backend). Acá se decide qué se puede ver y escribir desde afuera.

const TEMA = ['colors', 'typography', 'shape']
const VALOR_SEGURO = /^[#a-zA-Z0-9(),.%'"\s_-]{0,120}$/

const limpiar = (grupo) => {
  if (!grupo || typeof grupo !== 'object' || Array.isArray(grupo)) return undefined
  return Object.fromEntries(
    Object.entries(grupo).filter(([, v]) =>
      (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && VALOR_SEGURO.test(v)))
  )
}

/** Fusiona el tema que mandó el gimnasio sin tocar el resto de la configuración. */
export function fusionarTema(actual, recibido) {
  const salida = { ...(actual ?? {}) }
  for (const k of TEMA) {
    const limpio = limpiar(recibido?.[k])
    if (limpio) salida[k] = limpio
  }
  return salida
}

/** Vista sin autenticación: nombre, logo y colores. */
export function gymPublico(gym) {
  const salida = { id: gym.id, name: gym.name, logo_url: gym.logo_url }
  if (gym.settings !== undefined) salida.settings = { colors: gym.settings?.colors ?? {} }
  return salida
}
