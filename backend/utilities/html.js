const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Escapa texto que se va a insertar en el HTML de un mail. */
export function escapeHtml(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (c) => ENTIDADES[c])
}

/** Solo colores hex o por nombre: va dentro de un atributo style. */
export function colorSeguro(valor, porDefecto) {
  const color = String(valor ?? '').trim()
  return /^(#[0-9a-f]{3,8}|[a-z]{3,30})$/i.test(color) ? color : porDefecto
}

/** URL https escapada para un atributo, o null. */
export function urlSegura(valor) {
  const url = String(valor ?? '').trim()
  return /^https:\/\/\S+$/i.test(url) ? escapeHtml(url) : null
}
