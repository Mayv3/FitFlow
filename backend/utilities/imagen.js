// El mimetype lo declara el cliente: hay que mirar los primeros bytes antes de
// pasarle el archivo a sharp/libvips, que además sabe leer SVG, HEIF y otros.
const empiezaCon = (b, bytes, desde = 0) => bytes.every((v, i) => b[desde + i] === v)

export function tipoDeImagen(buffer) {
  if (!buffer || buffer.length < 12) return null
  if (empiezaCon(buffer, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (empiezaCon(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (empiezaCon(buffer, [0x52, 0x49, 0x46, 0x46]) && empiezaCon(buffer, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp'
  return null
}
