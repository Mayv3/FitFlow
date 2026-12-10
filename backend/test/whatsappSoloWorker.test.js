import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.SUPABASE_URL ||= 'http://localhost:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test'
process.env.SUPABASE_ANON_KEY ||= 'test'

const { whatsappManager, isWhatsappWorker } = await import('../services/whatsapp/WhatsappManager.js')

test('sin WHATSAPP_WORKER=true, connect() no abre sesión', async () => {
  delete process.env.WHATSAPP_WORKER
  assert.equal(isWhatsappWorker(), false)
  const state = await whatsappManager.connect('gym-test')
  assert.equal(state.status, 'disconnected')
  assert.equal(whatsappManager.connecting.size, 0)
  assert.equal(whatsappManager.instances.has('gym-test'), false)
})

test('WHATSAPP_WORKER=true habilita la instancia worker', () => {
  process.env.WHATSAPP_WORKER = 'true'
  assert.equal(isWhatsappWorker(), true)
  delete process.env.WHATSAPP_WORKER
})
