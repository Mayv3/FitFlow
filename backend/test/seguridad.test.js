import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { createVerifyToken } from '../middleware/auth.js'
import { cuentaHabilitada } from '../services/cuentas.supabase.js'
import { limpiarError } from '../utilities/errores.js'
import { colorSeguro, escapeHtml, urlSegura } from '../utilities/html.js'
import { tipoDeImagen } from '../utilities/imagen.js'
import { esDeRecuperacion } from '../services/auth.supabase.js'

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
