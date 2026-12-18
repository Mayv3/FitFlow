export const ERROR_INTERNO = 'Error interno del servidor'

// Textos que delatan tablas, columnas, consultas o el propio código.
const TECNICO = /violates|constraint|relation "|column |syntax error|invalid input|out of range|PGRST|JSON object requested|schema cache|row-level security|permission denied|does not exist|Could not find|fetch failed|ECONN|ETIMEDOUT|Cannot (read|set) propert|is not a function|is not defined|Unexpected token/i

const CAMPOS = ['error', 'message', 'details', 'hint', 'code', 'stack']

/**
 * Último filtro antes de responder: un 5xx nunca lleva el motivo interno, y un
 * 4xx solo conserva mensajes pensados para la persona. El detalle va al log.
 */
export function limpiarError(status, body) {
  if (status < 400 || !body || typeof body !== 'object' || Array.isArray(body)) return body

  const esInterno = status >= 500
  const delata = (v) => v !== undefined && v !== null && (esInterno || typeof v !== 'string' || TECNICO.test(v))
  const sucios = CAMPOS.filter((c) => {
    // Los códigos propios (ej. 'whatsapp_module_disabled') pasan en los 4xx.
    if (c === 'code' || c === 'hint') return body[c] !== undefined && (esInterno || TECNICO.test(String(body[c])) || /^[0-9A-Z]{5}$/.test(body[c]))
    return delata(body[c])
  })
  if (sucios.length === 0) return body

  const limpio = { ...body }
  for (const campo of sucios) delete limpio[campo]
  limpio.error = esInterno ? ERROR_INTERNO : 'No se pudo completar la operación'
  return limpio
}

export function ocultarErroresInternos(req, res, next) {
  const json = res.json.bind(res)
  res.json = (body) => {
    const limpio = limpiarError(res.statusCode, body)
    if (limpio !== body) console.error(`[error] ${req.method} ${req.baseUrl}${req.path} ${res.statusCode}:`, body)
    return json(limpio)
  }
  next()
}

/** Reemplaza al manejador de Express, que fuera de producción devuelve el stack. */
export function manejadorDeErrores(error, req, res, next) {
  if (res.headersSent) return next(error)
  const status = Number(error.status ?? error.statusCode) || 500
  console.error(`[error] ${req.method} ${req.originalUrl.split('?')[0]}:`, error)
  res.status(status).json({ error: status >= 500 ? ERROR_INTERNO : 'Solicitud inválida' })
}
