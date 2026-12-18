// Portal del alumno. Se entra con un código enviado al mail cargado en la ficha;
// desde ahí, el alumno y el gimnasio salen SIEMPRE del token, nunca de la URL
// ni del body.
import { createHash } from 'node:crypto'
import { Router } from 'express'
import { ipKeyGenerator } from 'express-rate-limit'
import { crearPortalAuth } from '../utilities/portalAuth.js'
import { escapeHtml } from '../utilities/html.js'
import { limitar } from '../utilities/limites.js'
import { sendBrevoEmail, ASUNTO_CODIGO_PORTAL } from '../services/mailing.brevo.fitnessflow.js'
import { getAlumnoCompleteInfo } from '../services/gymLogin.supabase.js'
import { inscribirAlumnoSesion, assertInscripcionEnGym } from '../services/sesiones.supabase.js'
import {
  buscarAlumnoPortal,
  sesionVigente,
  clasesDelGym,
  sesionesParaAlumno,
  cancelarInscripcion,
} from '../services/portal.supabase.js'

// Sin variable propia, se deriva de la clave de servicio (ya es secreta y larga).
const secreto = () =>
  process.env.PORTAL_TOKEN_SECRET ||
  createHash('sha256').update(`portal-alumno:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest('hex')

function enviarCodigo({ email, gymNombre, codigo, minutos }) {
  const gym = escapeHtml(gymNombre || 'tu gimnasio')
  return sendBrevoEmail({
    to: email,
    subject: ASUNTO_CODIGO_PORTAL,
    text: `Tu código para entrar al portal de ${gymNombre || 'tu gimnasio'} es ${codigo}. Vence en ${minutos} minutos. Si no lo pediste, ignorá este correo.`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;text-align:center;padding:24px">
  <p>Tu código para entrar al portal de <strong>${gym}</strong>:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:6px">${codigo}</p>
  <p style="color:#666;font-size:13px">Vence en ${minutos} minutos. Si no lo pediste, ignorá este correo.</p>
</div>`,
  })
}

const auth = crearPortalAuth({
  buscarAlumno: buscarAlumnoPortal,
  enviarCodigo,
  secreto,
  topeDiario: Number(process.env.PORTAL_CODIGOS_POR_DIA) || 150,
})

const router = Router()

// Postgres acepta un mismo uuid escrito de varias formas y los límites se cuentan
// por texto: solo se admite la forma canónica.
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const DNI = /^[0-9A-Za-z][0-9A-Za-z. -]{0,19}$/ // hay fichas viejas con puntos o pasaporte
const leerCredenciales = (body) => {
  const gymId = String(body?.gym_id ?? '').trim().toLowerCase()
  const dni = String(body?.dni ?? '').trim()
  return UUID.test(gymId) && DNI.test(dni) ? { gymId, dni } : null
}

// Quién pide, para los límites (en IPv6 agrupa la subred, como express-rate-limit).
const origen = (req) => ipKeyGenerator(req.ip ?? '')

// Los alumnos de un gimnasio suelen compartir IP (el wifi del local).
router.post('/codigo', limitar({ max: 30 }), (req, res) => {
  const datos = leerCredenciales(req.body)
  if (!datos) return res.status(400).json({ error: 'DNI y gimnasio son requeridos' })

  // Sin await: la respuesta es idéntica y tarda lo mismo exista o no el alumno.
  auth.pedirCodigo(datos.gymId, datos.dni, origen(req)).catch((e) => console.error('[portal] no se pudo enviar el código:', e.message))
  res.json({ message: 'Si el DNI está registrado y tiene un email cargado, te enviamos un código.' })
})

router.post('/verificar', limitar({ max: 30, soloFallidos: true }), (req, res) => {
  const datos = leerCredenciales(req.body)
  const codigo = String(req.body?.codigo ?? '').trim()
  if (!datos || !/^\d{6}$/.test(codigo)) return res.status(400).json({ error: 'Datos incompletos' })

  const sesion = auth.verificar(datos.gymId, datos.dni, codigo, origen(req))
  if (!sesion) return res.status(401).json({ error: 'Código incorrecto o vencido. Si se repite, esperá 10 minutos y pedí otro.' })
  res.json(sesion)
})

// ---------- Desde acá, solo con token de alumno ----------
async function requiereAlumno(req, res, next) {
  const header = req.headers.authorization || ''
  const alumno = header.startsWith('Bearer ') ? auth.leerToken(header.slice(7)) : null
  if (!alumno || !(await sesionVigente(alumno))) {
    return res.status(401).json({ error: 'Tu sesión venció. Ingresá de nuevo.' })
  }
  req.alumno = alumno
  res.set('Cache-Control', 'private, no-store')
  next()
}

function fallar(res, error, mensaje) {
  if (error.status === 404) return res.status(404).json({ error: 'No encontrado' })
  console.error('[portal]', error)
  res.status(500).json({ error: mensaje })
}

router.get('/me', requiereAlumno, async (req, res) => {
  try {
    res.json(await getAlumnoCompleteInfo(req.alumno.alumnoId, req.alumno.gymId))
  } catch (error) {
    fallar(res, error, 'Error obteniendo tu información')
  }
})

router.get('/clases', requiereAlumno, async (req, res) => {
  try {
    res.json(await clasesDelGym(req.alumno.gymId))
  } catch (error) {
    fallar(res, error, 'Error obteniendo servicios')
  }
})

router.get('/clases/:clase_id/sesiones', requiereAlumno, async (req, res) => {
  try {
    res.json(await sesionesParaAlumno(req.params.clase_id, req.alumno))
  } catch (error) {
    fallar(res, error, 'Error obteniendo sesiones')
  }
})

router.post('/sesiones/:session_id/inscribir', requiereAlumno, async (req, res) => {
  try {
    const datos = {
      sesion_id: req.params.session_id,
      alumno_id: req.alumno.alumnoId,
      gym_id: req.alumno.gymId,
    }
    await assertInscripcionEnGym(datos)
    // Cupo + duplicado + insert en una sola transacción (ver inscribirAlumnoSesion)
    const inscripcion = await inscribirAlumnoSesion({ ...datos, es_fija: req.body?.es_fija === true })
    res.json({ success: true, message: 'Inscripción exitosa', inscripcion })
  } catch (error) {
    if (error.code === 'SESION_NO_ENCONTRADA') return res.status(404).json({ error: 'Sesión no encontrada' })
    if (error.code === 'SESION_LLENA') return res.status(400).json({ error: 'No hay cupos disponibles' })
    if (error.code === 'YA_INSCRIPTO') return res.status(400).json({ error: 'Ya estás inscrito en esta sesión' })
    fallar(res, error, 'Error en la inscripción')
  }
})

router.post('/sesiones/:session_id/cancelar', requiereAlumno, async (req, res) => {
  try {
    const r = await cancelarInscripcion(req.params.session_id, req.alumno)
    if (r === 'no_encontrada') return res.status(404).json({ error: 'Inscripción no encontrada' })
    if (r === 'ya_asistio') return res.status(400).json({ error: 'No puedes cancelar una clase a la que ya asististe' })
    res.json({ success: true, message: 'Inscripción cancelada exitosamente' })
  } catch (error) {
    fallar(res, error, 'Error cancelando inscripción')
  }
})

export default router
