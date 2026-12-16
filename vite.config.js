import { defineConfig, loadEnv } from 'vite'
import ganamosConfigHandler from './api/ganamos/config.js'
import ganamosStatsHandler from './api/ganamos/stats.js'
import ganamosStatsStepHandler from './api/ganamos/stats/step.js'

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = ''
    let tooLarge = false
    request.on('data', chunk => {
      if (tooLarge) return
      body += chunk
      if (body.length > 1024 * 1024) tooLarge = true
    })
    request.on('end', () => {
      if (tooLarge) {
        const error = new Error('La solicitud excede el tamaño permitido.')
        error.statusCode = 413
        return reject(error)
      }
      if (!body) return resolve({})
      try {
        resolve(JSON.parse(body))
      } catch {
        const error = new Error('El cuerpo de la solicitud no es JSON válido.')
        error.statusCode = 400
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

function localApiResponse(response) {
  return {
    statusCode: 200,
    setHeader(name, value) {
      response.setHeader(name, value)
    },
    status(code) {
      this.statusCode = code
      return this
    },
    json(value) {
      response.statusCode = this.statusCode
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(value))
      return this
    },
  }
}

function localApiPlugin() {
  const handlers = new Map([
    ['/api/ganamos/config', ganamosConfigHandler],
    ['/api/ganamos/stats', ganamosStatsHandler],
    ['/api/ganamos/stats/step', ganamosStatsStepHandler],
  ])
  return {
    name: 'caja-local-platform-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const path = new URL(request.url || '/', 'http://localhost').pathname
        const handler = handlers.get(path)
        if (!handler) return next()
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
          try {
            request.body = await readBody(request)
          } catch (error) {
            response.statusCode = error.statusCode || 400
            response.setHeader('Content-Type', 'application/json; charset=utf-8')
            response.end(JSON.stringify({ error: error.message }))
            return
          }
        }
        try {
          await handler(request, localApiResponse(response))
        } catch (error) {
          if (response.headersSent || response.writableEnded) return
          console.error('Local platform API failure:', error?.message || 'Unknown error')
          response.statusCode = 500
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify({ error: 'No se pudo procesar la solicitud.' }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const loadedEnv = loadEnv(mode, process.cwd(), '')
  process.env.SUPABASE_URL = process.env.SUPABASE_URL || loadedEnv.SUPABASE_URL || loadedEnv.VITE_SUPABASE_URL || ''
  process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || loadedEnv.SUPABASE_ANON_KEY || loadedEnv.VITE_SUPABASE_ANON_KEY || ''
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || loadedEnv.SUPABASE_SERVICE_ROLE_KEY || ''
  process.env.PLATFORM_CREDENTIALS_ENCRYPTION_KEY = process.env.PLATFORM_CREDENTIALS_ENCRYPTION_KEY || loadedEnv.PLATFORM_CREDENTIALS_ENCRYPTION_KEY || ''
  return {
    plugins: [localApiPlugin()],
    envPrefix: ['VITE_', 'CAJACELTA_VITE_PUBLIC_'],
  }
})
