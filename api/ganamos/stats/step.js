import { advanceGanamosStatsJob } from '../../../server/ganamosStats.js'
import {
  readJsonBody,
  requireUser,
  sendError,
  sendJson,
} from '../../../server/ganamos.js'

export const config = { maxDuration: 60 }

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return sendJson(response, 405, { error: 'Método no permitido.' })
  }
  try {
    const user = await requireUser(request)
    const jobId = String(readJsonBody(request).jobId || '')
    if (!jobId) return sendJson(response, 400, { error: 'Falta el identificador del reporte.' })
    return sendJson(response, 200, await advanceGanamosStatsJob(user, jobId))
  } catch (error) {
    return sendError(response, error)
  }
}
