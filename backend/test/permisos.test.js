// Permisos de punta a punta: el server.js real contra un Supabase falso con dos
// gimnasios (A y B). No sale de 127.0.0.1.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
import { after, before, describe, test } from 'node:test'
import { crearFakeSupabase } from './helpers/fakeSupabase.js'

const GYM_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const GYM_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ANON = 'anon-de-prueba'
const SERVICE = 'service-de-prueba'
const CRON = 'cron-de-prueba'

const usuario = (id, gym_id, role_id) => ({ id, email: `${id}@ejemplo.test`, aud: 'authenticated', app_metadata: { gym_id, role_id } })
const usuarios = {
  owner: usuario('u-owner', GYM_A, 1),
  adminA: usuario('u-admin-a', GYM_A, 2),
  recepA: usuario('u-recep-a', GYM_A, 3),
  adminB: usuario('u-admin-b', GYM_B, 2),
  bajaA: usuario('u-baja-a', GYM_A, 2),
  gymBorrado: usuario('u-gym-borrado', 'gym-x', 2),
}
// Tokens con la forma de los de Supabase: `amr` dice cómo se inició la sesión.
const jwt = (method, haceSegundos = 0) => {
  const parte = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')
  const timestamp = Math.floor(Date.now() / 1000) - haceSegundos
  return `${parte({ alg: 'HS256' })}.${parte({ amr: [{ method, timestamp }] })}.firma`
}
const DE_SESION = jwt('password')
const DE_ENLACE = jwt('otp')
const DE_ENLACE_VIEJO = jwt('otp', 7200)
// La API de administración de Auth exige que el id sea un uuid.
const conEnlace = usuario('cccccccc-cccc-4ccc-8ccc-cccccccccccc', GYM_A, 3)
for (const t of [DE_SESION, DE_ENLACE, DE_ENLACE_VIEJO]) usuarios[t] = conEnlace
const fila = (id, u, extra = {}) => ({
  id, auth_user_id: u.id, gym_id: u.app_metadata.gym_id, role_id: u.app_metadata.role_id,
  name: u.id, deleted_at: null, gyms: { deleted_at: null }, ...extra,
})

const gym = (id, extra = {}) => ({
  id, name: `Gimnasio ${id}`, logo_url: null, deleted_at: null,
  settings: { colors: { primary: '#000000' }, whatsapp_module_enabled: true, whatsapp: { admin_jid: `interno-${id}` } },
  ...extra,
})

const tablas = () => ({
  users: [
    fila(1, usuarios.owner), fila(2, usuarios.adminA), fila(3, usuarios.recepA), fila(4, usuarios.adminB),
    fila(5, usuarios.bajaA, { deleted_at: '2026-01-01' }),
    fila(6, usuarios.gymBorrado, { gyms: { deleted_at: '2026-01-01' } }),
  ],
  gyms: [gym(GYM_A), gym(GYM_B)],
  clases: [
    { id: 10, gym_id: GYM_A, nombre: 'Clase A', deleted_at: null },
    { id: 20, gym_id: GYM_B, nombre: 'Clase B', deleted_at: null },
  ],
  clases_sesiones: [
    { id: 11, clase_id: 10, gym_id: GYM_A, dia_semana: 1, hora_inicio: '10:00', capacidad: 5, deleted_at: null },
    { id: 21, clase_id: 20, gym_id: GYM_B, dia_semana: 1, hora_inicio: '10:00', capacidad: 5, deleted_at: null },
  ],
  clases_inscripciones: [{ id: 1, sesion_id: 21, alumno_id: 200, estado: 'inscripto', es_fija: false }],
  alumnos: [
    { id: 100, gym_id: GYM_A, dni: '11111111', nombre: 'Alumno A', email: null, deleted_at: null },
    { id: 200, gym_id: GYM_B, dni: '22222222', nombre: 'Alumno B', email: null, deleted_at: null },
  ],
  pagos: [
    { id: 501, gym_id: GYM_A, alumno_id: 100, monto_total: 1, deleted_at: null },
    { id: 502, gym_id: GYM_B, alumno_id: 100, monto_total: 1, deleted_at: null },
  ],
  productos: [{ id: 7, gym_id: GYM_A, nombre: 'Producto A', deleted_at: null }],
})

let fake
let server
let base
let salida = ''

const puertoLibre = () => new Promise((ok) => {
  const s = net.createServer().listen(0, () => {
    const { port } = s.address()
    s.close(() => ok(port))
  })
})

before(async () => {
  fake = await crearFakeSupabase({ anonKey: ANON, usuarios, tablas: tablas() })
  const puerto = await puertoLibre()
  server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      ...process.env,
      PORT: String(puerto),
      NODE_ENV: 'development',
      SUPABASE_URL: fake.url,
      SUPABASE_ANON_KEY: ANON,
      SUPABASE_SERVICE_ROLE_KEY: SERVICE,
      BREVO_API_KEY: 'brevo-de-prueba',
      CRON_SECRET: CRON,
      WHATSAPP_WORKER: 'false',
    },
  })
  server.stdout.on('data', (d) => (salida += d))
  server.stderr.on('data', (d) => (salida += d))
  base = `http://127.0.0.1:${puerto}`
  for (let i = 0; i < 200; i++) {
    if (server.exitCode !== null) break
    try {
      if ((await fetch(`${base}/ping`)).ok) return
    } catch { /* todavía no escucha */ }
    await new Promise((ok) => setTimeout(ok, 100))
  }
  throw new Error(`el servidor no arrancó:\n${salida}`)
})

after(async () => {
  server?.kill()
  await fake?.cerrar()
})

async function pedir(method, ruta, { token, body, headers } = {}) {
  const res = await fetch(base + ruta, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body && JSON.stringify(body),
  })
  const texto = await res.text()
  let json
  try { json = JSON.parse(texto) } catch { /* sin JSON */ }
  return { status: res.status, texto, json, headers: res.headers }
}

const buscar = (tabla, id) => fake.tablas[tabla].find((f) => f.id === id)
const escrituras = () => fake.pedidos.filter((p) => p.method !== 'GET' && p.method !== 'HEAD' && p.path.startsWith('/rest/'))

describe('correos', () => {
  test('sin credenciales no se puede disparar ni consultar', async () => {
    for (const ruta of ['/api/emails/enviar-vencimientos', '/api/emails/enviar-vencimiento-gym-plans', '/api/emails/preview-vencimientos', '/api/emails/backfill-brevo']) {
      assert.equal((await pedir('POST', ruta)).status, 401, ruta)
      assert.equal((await pedir('POST', ruta, { headers: { 'x-cron-secret': 'otro' } })).status, 401, ruta)
      assert.equal((await pedir('POST', ruta, { token: 'adminA' })).status, 403, ruta)
    }
    assert.equal((await pedir('GET', '/api/emails/logs', { token: 'adminA' })).status, 403)
  })

  test('el secreto del cron habilita la tarea', async () => {
    const r = await pedir('GET', '/api/emails/preview-vencimiento-gym-plans', { headers: { 'x-cron-secret': CRON } })
    assert.equal(r.status, 200, r.texto)
  })
})

describe('facturación y datos globales: solo owner', () => {
  test('un admin no puede tocar suscripciones, planes SaaS ni roles', async () => {
    const intentos = [
      ['GET', '/api/suscriptions'],
      ['POST', '/api/suscriptions'],
      ['PUT', '/api/suscriptions/1'],
      ['DELETE', '/api/suscriptions/1'],
      ['GET', `/api/suscriptions/gym/${GYM_B}/active`],
      ['POST', '/api/gym-plans'],
      ['PUT', '/api/gym-plans/1'],
      ['DELETE', '/api/gym-plans/1'],
      ['POST', '/api/roles'],
      ['POST', '/api/novedades'],
      ['DELETE', '/api/novedades/1'],
    ]
    const antes = escrituras().length
    for (const [method, ruta] of intentos) {
      const r = await pedir(method, ruta, { token: 'adminA', body: method === 'GET' ? undefined : { name: 'x' } })
      assert.equal(r.status, 403, `${method} ${ruta}`)
    }
    assert.equal(escrituras().length, antes)
  })
})

describe('clases y sesiones de otro gimnasio', () => {
  test('no se leen, editan ni borran', async () => {
    assert.equal((await pedir('GET', '/api/clases/20', { token: 'adminA' })).status, 404)
    assert.equal((await pedir('PUT', '/api/clases/20', { token: 'adminA', body: { nombre: 'cambiada' } })).status, 404)
    assert.equal((await pedir('DELETE', '/api/clases/20', { token: 'adminA' })).status, 404)
    assert.equal((await pedir('GET', '/api/sesiones/clase/20', { token: 'adminA' })).status, 404)
    assert.equal((await pedir('PUT', '/api/sesiones/21', { token: 'adminA', body: { capacidad: 99 } })).status, 404)
    assert.equal((await pedir('DELETE', '/api/sesiones/21', { token: 'adminA' })).status, 404)
    assert.equal((await pedir('POST', '/api/sesiones', { token: 'adminA', body: { clase_id: 20, capacidad: 1 } })).status, 404)

    assert.equal(buscar('clases', 20).nombre, 'Clase B')
    assert.equal(buscar('clases', 20).deleted_at, null)
    assert.equal(buscar('clases_sesiones', 21).capacidad, 5)
    assert.equal(buscar('clases_sesiones', 21).deleted_at, null)
  })

  test('no se inscribe ni desinscribe cruzando gimnasios', async () => {
    const casos = [
      { sesion_id: 21, alumno_id: 100 },
      { sesion_id: 11, alumno_id: 200 },
    ]
    for (const body of casos) {
      assert.equal((await pedir('POST', '/api/sesiones/inscribir', { token: 'adminA', body })).status, 404)
    }
    assert.ok(!fake.pedidos.some((p) => p.path.endsWith('/rpc/inscribir_alumno_sesion')))
    assert.equal((await pedir('POST', '/api/sesiones/desinscribir', { token: 'adminA', body: { sesion_id: 21, alumno_id: 200 } })).status, 404)
    assert.equal(fake.tablas.clases_inscripciones.length, 1)
    assert.equal((await pedir('GET', '/api/sesiones/alumno/200', { token: 'adminA' })).status, 404)
  })

  test('el gimnasio propio sigue funcionando y gym_id del body se ignora', async () => {
    const r = await pedir('PUT', '/api/clases/10', { token: 'adminA', body: { nombre: 'Funcional', gym_id: GYM_B } })
    assert.equal(r.status, 200, r.texto)
    assert.equal(buscar('clases', 10).nombre, 'Funcional')
    assert.equal(buscar('clases', 10).gym_id, GYM_A)
  })
})

describe('cuentas', () => {
  test('usuario dado de baja o gimnasio borrado: su token deja de servir', async () => {
    for (const token of ['bajaA', 'gymBorrado']) {
      const r = await pedir('GET', '/api/clases', { token })
      assert.equal(r.status, 403, token)
      assert.equal(r.json.error, 'Cuenta deshabilitada')
    }
  })

  test('un admin no degrada ni borra al owner, ni toca otro gimnasio', async () => {
    assert.equal((await pedir('PUT', '/api/users/1', { token: 'adminA', body: { role_id: 3 } })).status, 404)
    assert.equal((await pedir('DELETE', '/api/users/1', { token: 'adminA' })).status, 404)
    assert.equal((await pedir('DELETE', '/api/users/4', { token: 'adminA' })).status, 404)
    assert.equal(buscar('users', 1).role_id, 1)
    assert.equal(buscar('users', 1).deleted_at, null)
    assert.equal(buscar('users', 4).deleted_at, null)
  })
})

describe('restablecer contraseña', () => {
  const restablecer = (access_token) => pedir('POST', '/api/auth/reset-password', { body: { access_token, newPassword: 'nueva-clave' } })
  const cambios = () => fake.pedidos.filter((p) => p.method === 'PUT' && p.path.startsWith('/auth/v1/admin/users/'))

  test('solo con el token de un enlace reciente, no con el de una sesión', async () => {
    assert.equal((await restablecer(DE_SESION)).status, 401)
    assert.equal((await restablecer(DE_ENLACE_VIEJO)).status, 401)
    assert.equal(cambios().length, 0)
    const r = await restablecer(DE_ENLACE)
    assert.equal(r.status, 200, r.texto)
    assert.equal(cambios().length, 1)
  })
})

describe('pagos y caché', () => {
  test('un pago no puede apuntar a un alumno de otro gimnasio', async () => {
    const r = await pedir('POST', '/api/pagos', { token: 'adminA', body: { alumno_id: 200, monto_total: 1 } })
    assert.equal(r.status, 404, r.texto)
    assert.ok(!fake.pedidos.some((p) => p.path.endsWith('/rpc/create_pago')))
  })

  test('lo cacheado por un gimnasio no se le sirve a otro', async () => {
    const propio = await pedir('GET', '/api/productos/7', { token: 'adminA' })
    assert.equal(propio.json.nombre, 'Producto A')
    const ajeno = await pedir('GET', '/api/productos/7', { token: 'adminB' })
    assert.notEqual(ajeno.status, 200)
    assert.ok(!ajeno.texto.includes('Producto A'))
  })

  test('los errores de la base no llegan al cliente', async () => {
    const r = await pedir('GET', '/api/productos/999', { token: 'adminA' })
    assert.equal(r.status, 500)
    assert.doesNotMatch(r.texto, /PGRST|JSON object|rows/)
  })

  test('un JSON roto no devuelve el stack', async () => {
    const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
    const texto = await res.text()
    assert.equal(res.status, 400)
    assert.doesNotMatch(texto, /SyntaxError|node_modules|at /)
  })
})

describe('gimnasios', () => {
  test('sin sesión, o desde otro gimnasio, solo se ven datos públicos', async () => {
    for (const token of [undefined, 'adminB']) {
      const uno = await pedir('GET', `/api/gyms/${GYM_A}?include_settings=true`, { token })
      assert.equal(uno.status, 200, uno.texto)
      assert.deepEqual(uno.json.settings, { colors: { primary: '#000000' } })
      const todos = await pedir('GET', '/api/gyms', { token })
      assert.ok(!todos.texto.includes('interno-'))
    }
  })

  test('el personal del gimnasio ve su configuración, sin caché compartida', async () => {
    const r = await pedir('GET', `/api/gyms/${GYM_A}?include_settings=true`, { token: 'adminA' })
    assert.equal(r.json.settings.whatsapp.admin_jid, `interno-${GYM_A}`)
    assert.match(r.headers.get('cache-control'), /no-store/)
  })

  test('cambiar el tema no pisa módulos ni datos internos', async () => {
    assert.equal((await pedir('PUT', '/api/gyms/settings', { token: 'recepA', body: {} })).status, 403)
    const r = await pedir('PUT', '/api/gyms/settings', {
      token: 'adminA',
      body: { colors: { primary: '#ff0000' }, whatsapp_module_enabled: false, whatsapp: {} },
    })
    assert.equal(r.status, 200, r.texto)
    const { settings } = fake.tablas.gyms[0]
    assert.equal(settings.colors.primary, '#ff0000')
    assert.equal(settings.whatsapp_module_enabled, true)
    assert.equal(settings.whatsapp.admin_jid, `interno-${GYM_A}`)
  })

  test('las rutas retiradas ya no existen', async () => {
    for (const ruta of [`/api/gyms/owner/gyms/${GYM_A}/overview`, `/api/servicios/gym/${GYM_A}/public`, '/api/test/dataloader-test']) {
      const r = await pedir('GET', ruta)
      assert.ok(!r.texto.includes('Alumno A'), ruta)
      assert.notEqual(r.status, 200, ruta)
    }
  })
})

describe('whatsapp', () => {
  test('exige rol de administración y gimnasio propio', async () => {
    assert.equal((await pedir('GET', `/api/whatsapp/gyms/${GYM_A}/config`, { token: 'recepA' })).status, 403)
    assert.equal((await pedir('POST', `/api/whatsapp/gyms/${GYM_A}/test`, { token: 'recepA', body: { jid: '1', text: 'x' } })).status, 403)
    assert.equal((await pedir('GET', `/api/whatsapp/gyms/${GYM_B}/config`, { token: 'adminA' })).status, 403)
    assert.equal((await pedir('GET', `/api/whatsapp/gyms/${GYM_A}/config`, { token: 'adminA' })).status, 200)
  })

  test('el secreto del cron no se acepta por URL', async () => {
    assert.equal((await pedir('POST', `/api/whatsapp/gyms/${GYM_A}/test-alert?secret=${CRON}`)).status, 401)
    assert.equal((await pedir('GET', `/api/whatsapp/gyms/${GYM_A}/test-alert?secret=${CRON}`)).status, 404)
    assert.equal((await pedir('POST', '/api/whatsapp/trigger-all')).status, 401)
  })
})

describe('portal del alumno: se entra con el DNI', () => {
  test('ingreso y ficha, sin pagos de otro gimnasio', async () => {
    const login = await pedir('POST', '/api/auth/gym-login', { body: { gym_id: GYM_A, dni: '11111111' } })
    assert.equal(login.status, 200, login.texto)
    assert.equal(login.json.nombre, 'Alumno A')

    const ficha = await pedir('GET', `/api/auth/gym-alumno/${GYM_A}/11111111`)
    assert.equal(ficha.status, 200, ficha.texto)
    assert.equal(ficha.json.datosPersonales.id, 100)
    assert.deepEqual(ficha.json.pagos.map((p) => p.id), [501])

    const otroGym = await pedir('POST', '/api/auth/gym-login', { body: { gym_id: GYM_B, dni: '11111111' } })
    assert.equal(otroGym.status, 404)
    assert.equal(otroGym.json.error, 'Alumno no encontrado en este gimnasio')
  })

  test('clases, sesiones e inscripciones públicas', async () => {
    const clases = await pedir('GET', `/api/public/appointments/gym/${GYM_B}/services`)
    assert.deepEqual(clases.json.map((c) => c.id), [20])

    const sesiones = await pedir('GET', '/api/public/appointments/service/20/sessions?alumno_id=200')
    assert.equal(sesiones.status, 200, sesiones.texto)
    assert.equal(sesiones.json[0].inscrito, true)
    assert.equal(sesiones.json[0].cupos_disponibles, 4)

    const alta = await pedir('POST', '/api/public/appointments/session/11/enroll', { body: { alumno_id: 100 } })
    assert.equal(alta.status, 200, alta.texto)
    assert.ok(fake.pedidos.some((p) => p.path.endsWith('/rpc/inscribir_alumno_sesion')))

    const baja = await pedir('POST', '/api/public/appointments/session/21/cancel', { body: { alumno_id: 200 } })
    assert.equal(baja.status, 200, baja.texto)
    assert.equal(fake.tablas.clases_inscripciones.length, 0)
  })
})

describe('portal del alumno: límite de intentos', () => {
  // Cada caso usa su propia IP (el server confía en un proxy).
  const desde = (ip) => ({ 'x-forwarded-for': ip })
  const ingresar = (ip, dni) => pedir('POST', '/api/auth/gym-login', { headers: desde(ip), body: { gym_id: GYM_A, dni } })
  const ficha = (ip, dni) => pedir('GET', `/api/auth/gym-alumno/${GYM_A}/${dni}`, { headers: desde(ip) })

  test('10 fallos por IP entre las dos rutas; los ingresos correctos no cuentan', async () => {
    const wifi = '203.0.113.10'
    for (let i = 0; i < 30; i++) {
      assert.equal((await ingresar(wifi, '11111111')).status, 200)
      assert.equal((await ficha(wifi, '11111111')).status, 200)
    }
    for (let i = 0; i < 5; i++) {
      assert.equal((await ingresar(wifi, '99999999')).status, 404)
      assert.equal((await ficha(wifi, '99999999')).status, 404)
    }
    for (const r of [await ingresar(wifi, '99999999'), await ficha(wifi, '99999999'), await ingresar(wifi, '11111111')]) {
      assert.equal(r.status, 429)
      assert.match(r.json.error, /Demasiados intentos/)
    }
    assert.equal((await ingresar('203.0.113.11', '11111111')).status, 200)
  })

  test('las rutas de turnos tienen un tope general por IP', async () => {
    const ip = '203.0.113.20'
    const clases = () => pedir('GET', `/api/public/appointments/gym/${GYM_A}/services`, { headers: desde(ip) })
    for (let i = 0; i < 900; i += 50) {
      const tanda = await Promise.all(Array.from({ length: 50 }, clases))
      assert.ok(tanda.every((r) => r.status === 200))
    }
    assert.equal((await clases()).status, 429)
    const alta = await pedir('POST', '/api/public/appointments/session/11/enroll', { headers: desde(ip), body: { alumno_id: 100 } })
    assert.equal(alta.status, 429)
    const otra = await pedir('GET', `/api/public/appointments/gym/${GYM_A}/services`, { headers: desde('203.0.113.21') })
    assert.equal(otra.status, 200)
  })
})
