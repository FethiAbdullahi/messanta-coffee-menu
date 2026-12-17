/**
 * Local-only Vite middleware so /api/chapa/* and /api/orders/* work with `npm run dev`
 * (same handlers as Vercel serverless).
 */
import type { Plugin, Connect } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'

type VercelLikeRes = ServerResponse & {
  status: (code: number) => VercelLikeRes
  json: (body: unknown) => void
  send: (body: string) => void
  setHeader: (name: string, value: string | number | string[]) => void
}

function adaptRes(res: ServerResponse): VercelLikeRes {
  const out = res as VercelLikeRes
  out.status = (code: number) => {
    res.statusCode = code
    return out
  }
  out.json = (body: unknown) => {
    if (!res.getHeader('Content-Type')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
    }
    res.end(JSON.stringify(body))
  }
  out.send = (body: string) => {
    res.end(body)
  }
  return out
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

export function chapaLocalApiPlugin(): Plugin {
  return {
    name: 'chapa-local-api',
    configureServer(server) {
      const handler: Connect.NextHandleFunction = async (req, res, next) => {
        const url = req.url || ''
        if (!url.startsWith('/api/chapa/') && !url.startsWith('/api/orders/')) return next()

        try {
          const path = url.split('?')[0]
          const method = (req.method || 'GET').toUpperCase()
          const query: Record<string, string> = {}
          const qIndex = url.indexOf('?')
          if (qIndex >= 0) {
            new URLSearchParams(url.slice(qIndex + 1)).forEach((v, k) => {
              query[k] = v
            })
          }

          let body: unknown = undefined
          if (method !== 'GET' && method !== 'HEAD') {
            body = await readJsonBody(req)
          }

          const vercelReq = Object.assign(req, { body, query, method }) as never
          const vercelRes = adaptRes(res)

          if (path === '/api/chapa/initialize') {
            const mod = await server.ssrLoadModule('/api/chapa/initialize.ts')
            await mod.default(vercelReq, vercelRes)
            return
          }
          if (path === '/api/chapa/webhook') {
            const mod = await server.ssrLoadModule('/api/chapa/webhook.ts')
            await mod.default(vercelReq, vercelRes)
            return
          }
          if (path === '/api/chapa/verify') {
            const mod = await server.ssrLoadModule('/api/chapa/verify.ts')
            await mod.default(vercelReq, vercelRes)
            return
          }
          if (path === '/api/chapa/simulate') {
            const mod = await server.ssrLoadModule('/api/chapa/simulate.ts')
            await mod.default(vercelReq, vercelRes)
            return
          }
          if (path === '/api/orders/advance') {
            const mod = await server.ssrLoadModule('/api/orders/advance.ts')
            await mod.default(vercelReq, vercelRes)
            return
          }

          res.statusCode = 404
          res.end(JSON.stringify({ error: 'Not found' }))
        } catch (err) {
          console.error('[local-api]', err)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: (err as Error).message || 'API error' }))
          }
        }
      }

      server.middlewares.use(handler)
    },
  }
}
