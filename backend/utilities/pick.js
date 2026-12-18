/** Copia solo las columnas permitidas que vengan en `origen`. */
export function pick(origen, columnas) {
  const salida = {}
  for (const c of columnas) {
    if (origen && Object.prototype.hasOwnProperty.call(origen, c) && origen[c] !== undefined) salida[c] = origen[c]
  }
  return salida
}
