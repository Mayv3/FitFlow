import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { createVerifyToken } from '../middleware/auth.js'
import { cuentaHabilitada } from '../services/cuentas.supabase.js'
import { limpiarError } from '../utilities/errores.js'
import { colorSeguro, escapeHtml, urlSegura } from '../utilities/html.js'
import { tipoDeImagen } from '../utilities/imagen.js'
import { crearPortalAuth, CODIGO_MINUTOS, MAX_INTENTOS, MAX_INTENTOS_CODIGO, TOKEN_DIAS } from '../utilities/portalAuth.js'
import { ASUNTO_CODIGO_PORTAL, esAvisoDeHistorial } from '../services/mailing.brevo.fitnessflow.js'
import { esDeRecuperacion } from '../services/auth.supabase.js'

describe('código y token del portal', () => {
  function montar({ alumno = { id: 1, email: 'a@ejemplo.test' }, buscar = async () => alumno, topeDiario } = {}) {
    const reloj = { t: 1_000_000 }
    const enviados = []
    let n = 0
    const auth = crearPortalAuth({
      buscarAlumno: buscar,
      enviarCodigo: async (m) => enviados.push(m),
      secreto: () => 'secreto-de-prueba',
      ahora: () => reloj.t,
      generarCodigo: () => String(100000 + n++),
      topeDiario,
    })
    return { auth, enviados, reloj }
  }

  test('el código correcto entrega un token y sirve una sola vez', async () => {
    const { auth, enviados } = montar()
    await auth.pedirCodigo('g', '123')
    const { token } = auth.verificar('g', '123', enviados[0].codigo)
    assert.deepEqual(auth.leerToken(token), { alumnoId: 1, gymId: 'g' })
    assert.equal(auth.verificar('g', '123', enviados[0].codigo), null)
  })

  test('el código vence', async () => {
    const { auth, enviados, reloj } = montar()
    await auth.pedirCodigo('g', '123')
    reloj.t += CODIGO_MINUTOS * 60_000 + 1
    assert.equal(auth.verificar('g', '123', enviados[0].codigo), null)
  })

  test('se agota por intentos fallidos', async () => {
    const { auth, enviados } = montar()
    await auth.pedirCodigo('g', '123')
    for (let i = 0; i < MAX_INTENTOS; i++) assert.equal(auth.verificar('g', '123', '000000'), null)
    assert.equal(auth.verificar('g', '123', enviados[0].codigo), null)
  })

  test('el código no vale para otro DNI ni otro gimnasio', async () => {
    const { auth, enviados } = montar()
    await auth.pedirCodigo('g', '123')
    assert.equal(auth.verificar('g', '456', enviados[0].codigo), null)
    assert.equal(auth.verificar('h', '123', enviados[0].codigo), null)
  })

  test('limita los pedidos de un origen y el total de mails del día', async () => {
    const { auth, enviados, reloj } = montar()
    for (let i = 0; i < 20; i++) await auth.pedirCodigo('g', '123', 'ip1')
    assert.equal(enviados.length, 1)
    for (let i = 0; i < 20; i++) { reloj.t += 61_000; await auth.pedirCodigo('g', '123', 'ip1') }
    assert.equal(enviados.length, 3)

    const conTope = montar({ topeDiario: 2, buscar: async (g, dni) => ({ id: dni, email: 'a@ejemplo.test' }) })
    for (const dni of ['1', '2', '3']) await conTope.auth.pedirCodigo('g', dni)
    assert.equal(conTope.enviados.length, 2)
  })

  test('el cupo de mails es del alumno, se escriba como se escriba el DNI', async () => {
    const { auth, enviados } = montar()
    for (let i = 0; i < 50; i++) await auth.pedirCodigo(i % 2 ? 'g' : 'G', '0'.repeat(i % 10) + '123', `ip${i}`)
    assert.equal(enviados.length, 1)
  })

  test('un tercero no consume todo el cupo del alumno', async () => {
    const { auth, enviados, reloj } = montar()
    for (let i = 0; i < 30; i++) { reloj.t += 13 * 60_000; await auth.pedirCodigo('g', '123', 'tercero') }
    const antes = enviados.length
    reloj.t += 61_000
    await auth.pedirCodigo('g', '123', 'alumno')
    assert.equal(enviados.length, antes + 1)
  })

  test('un pedido ajeno reenvía el mismo código, sin extenderlo', async () => {
    const { auth, enviados, reloj } = montar()
    await auth.pedirCodigo('g', '123', 'alumno')
    reloj.t += 3 * 60_000
    await auth.pedirCodigo('g', '123', 'tercero')
    assert.equal(enviados[1].codigo, enviados[0].codigo)
    assert.equal(enviados[1].minutos, CODIGO_MINUTOS - 3)
    assert.ok(auth.verificar('g', '123', enviados[0].codigo, 'alumno'))
  })

  test('los errores de un tercero no queman el código del alumno', async () => {
    const { auth, enviados } = montar()
    await auth.pedirCodigo('g', '123', 'alumno')
    for (let i = 0; i < 20; i++) auth.verificar('g', '123', '000000', 'tercero')
    assert.ok(auth.verificar('g', '123', enviados[0].codigo, 'alumno'))
  })

  test('el código tiene además un tope de intentos entre todos los orígenes', async () => {
    const { auth, enviados } = montar()
    await auth.pedirCodigo('g', '123')
    for (let i = 0; i < MAX_INTENTOS_CODIGO; i++) auth.verificar('g', '123', '000000', `ip${i}`)
    assert.equal(auth.verificar('g', '123', enviados[0].codigo, 'alumno'), null)
  })

  test('sin email no se manda nada', async () => {
    const { auth, enviados } = montar({ alumno: { id: 1, email: null } })
    await auth.pedirCodigo('g', '123')
    assert.equal(enviados.length, 0)
  })

  test('rechaza tokens alterados o vencidos', async () => {
    const { auth, enviados, reloj } = montar()
    await auth.pedirCodigo('g', '123')
    const { token } = auth.verificar('g', '123', enviados[0].codigo)
    const [, firma] = token.split('.')
    const otro = Buffer.from(JSON.stringify({ a: 2, g: 'g', exp: reloj.t + 1000 })).toString('base64url')
    assert.equal(auth.leerToken(`${otro}.${firma}`), null)
    assert.equal(auth.leerToken('cualquiera'), null)
    reloj.t += TOKEN_DIAS * 86_400_000 + 1
    assert.equal(auth.leerToken(token), null)
  })
})

describe('cuentas', () => {
  test('solo están habilitadas las vigentes de un gimnasio vigente (o el owner)', () => {
    assert.equal(cuentaHabilitada({ role_id: 2, deleted_at: null, gyms: { deleted_at: null } }), true)
    assert.equal(cuentaHabilitada({ role_id: 2, deleted_at: '2026-01-01' }), false)
    assert.equal(cuentaHabilitada({ role_id: 2, deleted_at: null, gyms: { deleted_at: '2026-01-01' } }), false)
    assert.equal(cuentaHabilitada({ role_id: 1, deleted_at: null, gyms: { deleted_at: '2026-01-01' } }), true)
    assert.equal(cuentaHabilitada(undefined), false)
  })

  test('si no se puede comprobar el estado, no se deja pasar', async () => {
    const verificar = createVerifyToken({
      getUser: async () => ({ data: { user: { id: 'u', app_metadata: {} } } }),
      estaActiva: async () => { throw new Error('sin base') },
    })
    const res = { status(c) { this.codigo = c; return this }, json() { return this } }
    await verificar({ headers: { authorization: 'Bearer x' } }, res, () => assert.fail('pasó'))
    assert.equal(res.codigo, 503)
  })
})

describe('entradas y salidas', () => {
  test('los códigos del portal no entran al historial de avisos ni llevan el código en el asunto', () => {
    assert.equal(esAvisoDeHistorial(ASUNTO_CODIGO_PORTAL), false)
    assert.equal(esAvisoDeHistorial('Tu plan vence hoy'), true)
    assert.doesNotMatch(ASUNTO_CODIGO_PORTAL, /\d/)
  })

  test('reconoce los tokens de un enlace de recuperación', () => {
    const token = (amr) => `x.${Buffer.from(JSON.stringify({ amr })).toString('base64url')}.x`
    const timestamp = Math.floor(Date.now() / 1000)
    for (const method of ['otp', 'recovery', 'magiclink']) assert.equal(esDeRecuperacion(token([{ method, timestamp }])), true, method)
    assert.equal(esDeRecuperacion(token([{ method: 'password', timestamp }])), false)
    assert.equal(esDeRecuperacion(token(undefined)), false)
    assert.equal(esDeRecuperacion('basura'), false)
  })

  test('los errores internos se ocultan y los del negocio no', () => {
    assert.deepEqual(limpiarError(500, { error: 'relation "users" does not exist' }), { error: 'Error interno del servidor' })
    assert.deepEqual(limpiarError(500, { message: 'Error al obtener', error: 'x' }), { error: 'Error interno del servidor' })
    assert.equal(limpiarError(400, { error: 'duplicate key value violates unique constraint' }).error, 'No se pudo completar la operación')
    assert.deepEqual(limpiarError(400, { error: 'No hay cupos disponibles' }), { error: 'No hay cupos disponibles' })
    assert.deepEqual(limpiarError(403, { error: 'whatsapp_module_disabled' }), { error: 'whatsapp_module_disabled' })
  })

  test('HTML de los correos', () => {
    assert.equal(escapeHtml('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;')
    assert.equal(colorSeguro('red;background:url(x)', '#000'), '#000')
    assert.equal(colorSeguro('#0dc985', '#000'), '#0dc985')
    assert.equal(urlSegura('javascript:alert(1)'), null)
    assert.equal(urlSegura('https://ejemplo.test/a"b'), 'https://ejemplo.test/a&quot;b')
  })

  test('las imágenes se reconocen por sus bytes, no por el tipo declarado', () => {
    assert.equal(tipoDeImagen(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null)
    assert.equal(tipoDeImagen(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'png')
    assert.equal(tipoDeImagen(Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 'jpeg')
    assert.equal(tipoDeImagen(Buffer.from('RIFF0000WEBPVP8 ')), 'webp')
  })
})
