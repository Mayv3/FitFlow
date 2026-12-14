import test from 'node:test'
import assert from 'node:assert/strict'
import { createRenovar } from '../utilities/renovacion.js'

const CLAVE = 'c'.repeat(40)

function preparar(sub) {
  const cambios = []
  const limpiados = []
  const renovar = createRenovar({
    getClave: () => CLAVE,
    getActiva: async () => sub,
    actualizar: async (id, datos) => { cambios.push({ id, ...datos }); return { ...sub, ...datos } },
    limpiarCache: async (k) => limpiados.push(k),
  })
  const pedir = async (body = { gymId: 'g1', periodo: '2026-12' }, clave = CLAVE) => {
    const res = { codigo: 200, status(c) { this.codigo = c; return this }, json(v) { this.cuerpo = v; return this } }
    await renovar({ headers: { 'x-clave': clave }, body }, res)
    return res
  }
  return { pedir, cambios, limpiados }
}

test('extiende hasta el 1 del mes siguiente y limpia la caché', async () => {
  const { pedir, cambios, limpiados } = preparar({ id: 7, gym_id: 'g1', end_at: '2026-12-01T15:00:00+00:00' })
  const r = await pedir()
  assert.deepEqual(r.cuerpo, { cambiado: true, hasta: '2027-01-01T15:00:00.000Z' })
  assert.deepEqual(cambios, [{ id: 7, end_at: '2027-01-01T15:00:00.000Z' }])
  assert.deepEqual(limpiados, ['suscription:plan:g1'])
})

test('no acorta, no repite y no le pone fecha a la que no vence', async () => {
  for (const end_at of ['2027-01-01T15:00:00+00:00', '2027-06-01T15:00:00+00:00', null]) {
    const { pedir, cambios } = preparar({ id: 7, gym_id: 'g1', end_at })
    assert.deepEqual((await pedir()).cuerpo, { cambiado: false, hasta: end_at })
    assert.equal(cambios.length, 0)
  }
})

test('rechaza clave incorrecta, datos inválidos y gym sin suscripción', async () => {
  const { pedir, cambios } = preparar({ id: 7, gym_id: 'g1', end_at: '2026-12-01T15:00:00Z' })
  assert.equal((await pedir(undefined, 'otra')).codigo, 401)
  assert.equal((await pedir({ gymId: 'g1', periodo: '2026-13' })).codigo, 400)
  assert.equal((await pedir({ periodo: '2026-12' })).codigo, 400)
  assert.equal(cambios.length, 0)
  assert.equal((await preparar(null).pedir()).codigo, 404)
})
