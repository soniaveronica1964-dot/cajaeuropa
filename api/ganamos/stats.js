import {
  cancelGanamosStatsJob,
  createGanamosStatsJob,
  getGanamosStatsJob,
} from '../../server/ganamosStats.js'
import {
  readJsonBody,
  requireUser,
  sendError,
  sendJson,
} from '../../server/ganamos.js'

function jobIdFromRequest(request) {
  const url = new URL(request.url || '/', 'http://localhost')
  return String(request.query?.jobId || url.searchParams.get('jobId') || '')
}

export default async function handler(request, response) {
  if (!['GET', 'POST'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST')
    return sendJson(response, 405, { error: 'Método no permitido.' })
  }
  try {
    const user = await requireUser(request)
    if (request.method === 'GET') {
      const jobId = jobIdFromRequest(request)
      if (!jobId) return sendJson(response, 400, { error: 'Falta el identificador del reporte.' })
      return sendJson(response, 200, await getGanamosStatsJob(user, jobId))
    }
    const body = readJsonBody(request)
    if (body.action === 'cancel') {
      if (!body.jobId) return sendJson(response, 400, { error: 'Falta el identificador del reporte.' })
      return sendJson(response, 200, await cancelGanamosStatsJob(user, String(body.jobId)))
    }
    return sendJson(response, 200, await createGanamosStatsJob(user, body))
  } catch (error) {
    return sendError(response, error)
  }
}
