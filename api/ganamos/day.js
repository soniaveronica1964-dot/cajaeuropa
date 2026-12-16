import { createClient } from '@supabase/supabase-js'

const pageSize = 100
const ganamosEndpoint = 'https://agents.ganamos.net/api/agent_admin/user'

function sendError(response, status, message) {
  return response.status(status).json({ error: message })
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function nextUtcDate(value) {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

async function requestPage({ userId, sessionToken, date, page }) {
  const parameters = new URLSearchParams({
    date_from: `${date}T00:00:00`,
    date_to: `${nextUtcDate(date)}T00:00:00`,
    username: '',
    role: '0',
    is_direct_structure: 'false',
    is_higher_transaction_only: 'false',
    is_withdrawal_transfers: 'true',
    is_deposit_transfers: 'true',
    page: String(page),
    count: String(pageSize),
    is_bonus_deposits: 'true',
    transfers_only: 'true',
  })
  const url = `${ganamosEndpoint}/${encodeURIComponent(userId)}/payment/history/?${parameters}`
  const response = await fetch(url, {
    headers: {
      accept: 'application/json, text/plain, */*',
      cookie: `session=${sessionToken}`,
      referer: 'https://agents.ganamos.net/reports/financial-reports/cash',
    },
    signal: AbortSignal.timeout(20000),
  })
  if (response.status === 401 || response.status === 403) {
    throw new Error('La sesión de Ganamos de esta caja venció o no tiene permisos. Actualizá su variable protegida en Vercel.')
  }
  if (response.status === 429) throw new Error('Ganamos limitó temporalmente las consultas. Esperá un momento y reintentá.')
  if (!response.ok) throw new Error(`Ganamos respondió HTTP ${response.status} en la página ${page + 1}.`)

  const payload = await response.json()
  if (payload?.status !== 0 || !Array.isArray(payload?.result?.transfers)) {
    throw new Error(`Ganamos devolvió una respuesta inválida en la página ${page + 1}.`)
  }
  const totalCount = Number(payload.result.details?.total_count)
  if (!Number.isSafeInteger(totalCount) || totalCount < 0) {
    throw new Error('Ganamos no informó una cantidad válida de movimientos.')
  }

  const transfers = payload.result.transfers.map(transfer => {
    const createdAt = String(transfer.created_at || '')
    const normalizedDate = /[zZ]|[+-]\d\d:\d\d$/.test(createdAt) ? createdAt : `${createdAt}Z`
    return {
      id: transfer.id == null ? '' : String(transfer.id),
      operation: Number(transfer.operation),
      amount: Number(transfer.amount),
      createdAt,
      validDate: Number.isFinite(new Date(normalizedDate).getTime()),
    }
  })
  if (transfers.some(transfer => !transfer.id || !Number.isInteger(transfer.operation) || !Number.isFinite(transfer.amount) || !transfer.validDate)) {
    throw new Error(`Ganamos devolvió un movimiento inválido en la página ${page + 1}.`)
  }

  return {
    transfers: transfers.map(({ validDate, ...transfer }) => transfer),
    totalCount,
    lastCalculateTime: payload.result.details?.last_calculate_time || null,
  }
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store, max-age=0')
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return sendError(response, 405, 'Método no permitido.')
  }

  const accessToken = request.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) return sendError(response, 401, 'Iniciá sesión para consultar las estadísticas de Ganamos.')

  const { date, platformId, boxId, page: rawPage } = request.query
  const page = Number(rawPage)
  if (!isValidDate(date) || !/^\d+$/.test(String(platformId || '')) || !/^\d+$/.test(String(boxId || '')) || !Number.isSafeInteger(page) || page < 0) {
    return sendError(response, 400, 'La fecha o la plataforma seleccionada no son válidas.')
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    return sendError(response, 503, 'Falta configurar Supabase Auth para las estadísticas de Ganamos.')
  }

  const authenticatedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const { data: authData, error: authError } = await authenticatedSupabase.auth.getUser(accessToken)
  if (authError || !authData.user) {
    return sendError(response, 401, 'La sesión de Caja venció. Iniciá sesión nuevamente.')
  }
  const allowedEmails = (process.env.GANAMOS_ALLOWED_EMAILS || '')
    .split(',')
    .map(email => email.trim().toLocaleLowerCase('en'))
    .filter(Boolean)
  if (!allowedEmails.length) {
    return sendError(response, 503, 'Falta configurar la lista de operadores autorizados para Ganamos.')
  }
  if (!allowedEmails.includes(String(authData.user.email || '').toLocaleLowerCase('en'))) {
    return sendError(response, 403, 'Tu usuario no está autorizado para consultar Ganamos.')
  }

  const publicSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: platform, error: platformError } = await publicSupabase
    .from('plataformas')
    .select('id, caja_id, ganamos_user_id')
    .eq('id', platformId)
    .eq('caja_id', boxId)
    .maybeSingle()
  if (platformError) return sendError(response, 502, 'No se pudo validar la configuración de la plataforma en Caja.')
  if (!platform) return sendError(response, 404, 'La plataforma no pertenece a la caja seleccionada.')
  if (!/^\d+$/.test(String(platform.ganamos_user_id || ''))) {
    return sendError(response, 422, 'Configurá el ID de usuario Ganamos en esta plataforma.')
  }

  const sessionVariable = `GANAMOS_SESSION_CAJA_${boxId}`
  const sessionToken = process.env[sessionVariable]
  if (!sessionToken) {
    return sendError(response, 503, `Falta configurar la sesión de Ganamos para esta caja en Vercel (${sessionVariable}).`)
  }

  try {
    const result = await requestPage({
      userId: platform.ganamos_user_id,
      sessionToken,
      date,
      page,
    })
    const pageCount = Math.max(1, Math.ceil(result.totalCount / pageSize))
    if (page >= pageCount) return sendError(response, 416, 'La página solicitada está fuera del rango de movimientos.')

    return response.status(200).json({
      date,
      platformId: platform.id,
      boxId: platform.caja_id,
      page,
      pageCount,
      totalCount: result.totalCount,
      lastCalculateTime: result.lastCalculateTime,
      transfers: result.transfers,
    })
  } catch (error) {
    console.error('Ganamos daily statistics request failed:', error)
    return sendError(response, 502, error instanceof Error ? error.message : 'No se pudieron consultar los movimientos de Ganamos.')
  }
}
