// Segundo factor del portal del alumno: código de un solo uso por mail y, al
// verificarlo, un token firmado. Sin imports de Supabase para poder probarlo
// sin base (las dependencias entran por parámetro).
//
// Los códigos viven en memoria: el backend corre en un solo proceso y, si se
// reinicia, el alumno simplemente pide otro.
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { LRUCache } from 'lru-cache'

export const CODIGO_MINUTOS = 10
export const MAX_INTENTOS = 5           // por origen (IP) y código
export const MAX_INTENTOS_CODIGO = 10   // entre todos los orígenes
export const TOKEN_DIAS = 7
const ESPERA_ENTRE_CODIGOS_MS = 60_000
// Lo que puede pedir un origen para un DNI es menos que lo que puede recibir el
// alumno: así un tercero no le consume todo el cupo.
const LIMITE_ORIGEN = { hora: 3, dia: 5 }
const LIMITE_ALUMNO = { hora: 5, dia: 10 }

const HORA = 3_600_000
const DIA = 24 * HORA
const sha = (v) => createHash('sha256').update(v).digest()

export function crearPortalAuth({
  buscarAlumno,      // (gymId, dni) => { id, email, gymNombre } | null
  enviarCodigo,      // ({ email, gymNombre, codigo, minutos }) => Promise
  secreto,           // () => string
  topeDiario = 150,  // mails del portal por día, para no agotar la cuota de envío
  ahora = Date.now,
  generarCodigo = () => String(randomInt(0, 1_000_000)).padStart(6, '0'),
}) {
  const codigos = new LRUCache({ max: 20_000 })  // gym|dni -> código vigente
  const pedidos = new LRUCache({ max: 50_000 })  // origen|gym|dni -> [timestamps del último día]
  const envios = new LRUCache({ max: 20_000 })   // alumno -> idem; solo alumnos que existen
  let enviosDelDia = []

  const clave = (gymId, dni) => `${gymId}|${dni}`

  /** Anota el evento si entra en el límite, y dice si entró. */
  function anotar(mapa, k, { hora, dia }) {
    const t = ahora()
    const previos = (mapa.get(k) ?? []).filter((p) => t - p < DIA)
    const ultimo = previos.at(-1)
    if (ultimo !== undefined && t - ultimo < ESPERA_ENTRE_CODIGOS_MS) return false
    if (previos.filter((p) => t - p < HORA).length >= hora) return false
    if (previos.length >= dia) return false
    mapa.set(k, [...previos, t])
    return true
  }

  return {
    /**
     * No devuelve nada sobre el alumno. Quien la llama no debe esperarla antes
     * de responder: así el tiempo de respuesta no revela si el DNI existe.
     * Mientras haya un código vigente se reenvía ese mismo: un pedido ajeno no
     * le invalida el suyo al alumno.
     */
    async pedirCodigo(gymId, dni, origen = '') {
      const k = clave(gymId, dni)
      if (!anotar(pedidos, `${origen}|${k}`, LIMITE_ORIGEN)) return
      const alumno = await buscarAlumno(gymId, dni)
      if (!alumno?.email) return

      const t = ahora()
      enviosDelDia = enviosDelDia.filter((p) => t - p < DIA)
      if (enviosDelDia.length >= topeDiario) {
        console.warn('[portal] se alcanzó el tope diario de códigos por mail')
        return
      }
      // Por alumno encontrado, escriba como escriba el DNI quien pide.
      if (!anotar(envios, String(alumno.id), LIMITE_ALUMNO)) return
      enviosDelDia.push(t)

      let pendiente = codigos.get(k)
      if (!pendiente || t >= pendiente.vence || pendiente.alumnoId !== alumno.id) {
        pendiente = { codigo: generarCodigo(), vence: t + CODIGO_MINUTOS * 60_000, intentos: 0, porOrigen: new Map(), alumnoId: alumno.id }
        codigos.set(k, pendiente)
      }
      const minutos = Math.ceil((pendiente.vence - t) / 60_000)
      await enviarCodigo({ email: alumno.email, gymNombre: alumno.gymNombre, codigo: pendiente.codigo, minutos })
    },

    /** Devuelve `{ token, expira }` o null. Cada código sirve una sola vez. */
    verificar(gymId, dni, codigo, origen = '') {
      const k = clave(gymId, dni)
      const pendiente = codigos.get(k)
      if (!pendiente) return null
      if (ahora() >= pendiente.vence) {
        codigos.delete(k)
        return null
      }
      const usados = pendiente.porOrigen.get(origen) ?? 0
      if (usados >= MAX_INTENTOS) return null
      pendiente.porOrigen.set(origen, usados + 1)
      pendiente.intentos += 1
      const ok = timingSafeEqual(sha(pendiente.codigo), sha(String(codigo)))
      if (ok || pendiente.intentos >= MAX_INTENTOS_CODIGO) codigos.delete(k)
      if (!ok) return null

      const expira = ahora() + TOKEN_DIAS * DIA
      return { token: firmar({ a: pendiente.alumnoId, g: gymId, exp: expira }, secreto()), expira }
    },

    /** Devuelve `{ alumnoId, gymId }` si el token es nuestro y no venció. */
    leerToken(token) {
      const [cuerpo, firma, sobra] = String(token ?? '').split('.')
      if (!cuerpo || !firma || sobra !== undefined) return null
      const esperada = hmac(cuerpo, secreto())
      const recibida = Buffer.from(firma, 'base64url')
      if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null
      try {
        const { a, g, exp } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'))
        if (!a || !g || !(exp > ahora())) return null
        return { alumnoId: a, gymId: g }
      } catch {
        return null
      }
    },
  }
}

const hmac = (cuerpo, secreto) => createHmac('sha256', secreto).update(cuerpo).digest()

function firmar(datos, secreto) {
  const cuerpo = Buffer.from(JSON.stringify(datos)).toString('base64url')
  return `${cuerpo}.${hmac(cuerpo, secreto).toString('base64url')}`
}
