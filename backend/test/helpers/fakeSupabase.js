// Doble de Supabase (Auth + PostgREST) en memoria, para correr el servidor real
// sin base. Imita lo mínimo del RLS: con la clave anon y un token de usuario,
// solo se ven las filas de su gimnasio. Con service_role se ve todo.
import http from 'node:http'

const OPERADORES = {
  eq: (v, arg) => String(v) === arg,
  neq: (v, arg) => String(v) !== arg,
  is: (v, arg) => (arg === 'null' ? v === null || v === undefined : String(v) === arg),
  in: (v, arg) => arg.slice(1, -1).split(',').map((s) => s.replace(/^"|"$/g, '')).includes(String(v)),
}

const NO_FILTROS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and'])

function filtrar(filas, params) {
  let salida = filas
  for (const [columna, valor] of params) {
    if (NO_FILTROS.has(columna) || columna.includes('.')) continue
    const punto = valor.indexOf('.')
    const operador = OPERADORES[valor.slice(0, punto)]
    if (operador) salida = salida.filter((f) => operador(f[columna], valor.slice(punto + 1)))
  }
  return salida
}

export async function crearFakeSupabase({ anonKey, usuarios, tablas }) {
  const pedidos = []

  const server = http.createServer((req, res) => {
    let crudo = ''
    req.on('data', (c) => (crudo += c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://fake')
      const cuerpo = crudo ? JSON.parse(crudo) : undefined
      pedidos.push({ method: req.method, path: url.pathname, query: url.search, body: cuerpo })

      const responder = (status, body) => {
        res.writeHead(status, { 'content-type': 'application/json', 'content-range': `0-0/${Array.isArray(body) ? body.length : 0}` })
        res.end(body === undefined ? '' : JSON.stringify(body))
      }
      const bearer = (req.headers.authorization || '').replace(/^Bearer /, '')
      const usuario = usuarios[bearer]

      if (url.pathname === '/auth/v1/user') {
        return usuario ? responder(200, usuario) : responder(401, { message: 'invalid token' })
      }
      if (url.pathname.startsWith('/auth/v1/')) return responder(200, {})

      if (url.pathname.startsWith('/rest/v1/rpc/')) return responder(200, {})

      const tabla = url.pathname.replace('/rest/v1/', '')
      const filas = (tablas[tabla] ??= [])
      let elegidas = filtrar(filas, url.searchParams)

      const conRls = req.headers.apikey === anonKey && usuario && Number(usuario.app_metadata.role_id) !== 1
      if (conRls) {
        elegidas = elegidas.filter((f) => f.gym_id === undefined || f.gym_id === usuario.app_metadata.gym_id)
      }

      if (req.method === 'POST') {
        const nuevas = [cuerpo].flat().map((f, i) => ({ id: 1000 + filas.length + i, ...f }))
        filas.push(...nuevas)
        elegidas = nuevas
      } else if (req.method === 'PATCH') {
        elegidas.forEach((f) => Object.assign(f, cuerpo))
      } else if (req.method === 'DELETE') {
        for (const f of elegidas) filas.splice(filas.indexOf(f), 1)
      }

      const copia = structuredClone(elegidas)
      if ((req.headers.accept || '').includes('vnd.pgrst.object')) {
        return copia.length === 1
          ? responder(200, copia[0])
          : responder(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${copia.length} rows` })
      }
      responder(req.method === 'POST' ? 201 : 200, req.method === 'HEAD' ? undefined : copia)
    })
  })

  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    tablas,
    pedidos,
    cerrar: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok) }),
  }
}
