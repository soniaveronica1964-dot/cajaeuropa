import { createClient } from '@supabase/supabase-js'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const GANAMOS_BASE_URL = 'https://agents.ganamos.net'
export const GANAMOS_PAGE_SIZE = 100
export const MAX_GANAMOS_PAGES_PER_DAY = 1000

export class HttpError extends Error {
  constructor(status, message, diagnostics = null) {
    super(message)
    this.status = status
    this.diagnostics = diagnostics
  }
}

function env(name, fallback) {
  const value = process.env[name] || fallback
  if (!value) throw new HttpError(500, `Falta configurar ${name} en el servidor.`)
  return value
}

export function getServiceClient() {
  return createClient(
    env('SUPABASE_URL', process.env.VITE_SUPABASE_URL),
    env('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

export async function requireUser(request) {
  const authorization = request.headers.authorization || ''
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) throw new HttpError(401, 'Iniciá sesión para continuar.')

  const authClient = createClient(
    env('SUPABASE_URL', process.env.VITE_SUPABASE_URL),
    env('SUPABASE_ANON_KEY', process.env.VITE_SUPABASE_ANON_KEY),
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
  const { data, error } = await authClient.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, 'La sesión de Caja venció. Volvé a iniciar sesión.')
  return data.user
}

export function readJsonBody(request) {
  if (request.body && typeof request.body === 'object') return request.body
  if (typeof request.body === 'string') {
    try {
      return JSON.parse(request.body)
    } catch {
      throw new HttpError(400, 'El cuerpo de la solicitud no es JSON válido.')
    }
  }
  return {}
}

export function sendJson(response, status, value) {
  response.setHeader('Cache-Control', 'no-store')
  response.status(status).json(value)
}

export function sendError(response, error) {
  const status = error instanceof HttpError ? error.status : 500
  const message = error instanceof HttpError ? error.message : 'No se pudo completar la operación de Ganamos.'
  if (status === 500 || error?.diagnostics) console.error('Ganamos API failure:', error?.diagnostics || error?.message || 'Unknown error')
  sendJson(response, status, {
    error: message,
    ...(error instanceof HttpError && error.diagnostics ? { diagnostics: error.diagnostics } : {}),
  })
}

function encryptionKey() {
  const key = Buffer.from(env('PLATFORM_CREDENTIALS_ENCRYPTION_KEY'), 'base64')
  if (key.length !== 32) throw new HttpError(500, 'PLATFORM_CREDENTIALS_ENCRYPTION_KEY debe ser una clave base64 de 32 bytes.')
  return key
}

export function encryptSecret(value) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return {
    password_ciphertext: ciphertext.toString('base64'),
    password_iv: iv.toString('base64'),
    password_tag: cipher.getAuthTag().toString('base64'),
  }
}

export function decryptSecret(account) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(account.password_iv, 'base64'),
  )
  decipher.setAuthTag(Buffer.from(account.password_tag, 'base64'))
  return Buffer.concat([
    decipher.update(Buffer.from(account.password_ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8')
}

export const encryptPassword = encryptSecret
export const decryptPassword = decryptSecret

export function parseSetCookie(response) {
  const getSetCookie = response.headers.getSetCookie
  const setCookies = typeof getSetCookie === 'function'
    ? getSetCookie.call(response.headers)
    : (response.headers.get('set-cookie') || '').split(/,(?=\s*[^;,\s]+=)/)
  const sessionCookies = setCookies
    .map(value => value.split(';', 1)[0].trim())
    .filter(cookie => /^session=.+$/i.test(cookie))
  const sessionCookie = sessionCookies[sessionCookies.length - 1]
  if (!sessionCookie) {
    throw new HttpError(502, 'Ganamos no devolvió la cookie de sesión esperada al iniciar sesión.')
  }
  return sessionCookie
}

function agentIdFromCookie(cookieHeader) {
  const sessionCookie = cookieHeader.split('; ').find(cookie => cookie.startsWith('session='))
  const token = sessionCookie?.slice('session='.length)
  const payload = token?.split('.')[1]
  if (!payload) throw new HttpError(502, 'La sesión de Ganamos no contiene un identificador de cuenta.')
  let claims
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    throw new HttpError(502, 'No se pudo interpretar la identidad de la sesión de Ganamos.')
  }
  const id = Number(claims.id)
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(502, 'La sesión de Ganamos no contiene un identificador de cuenta válido.')
  return id
}

export async function loginGanamos(username, password) {
  const response = await fetch(`${GANAMOS_BASE_URL}/api/user/login`, {
    method: 'POST',
    headers: {
      accept: 'application/json, text/plain, */*',
      'content-type': 'application/json;charset=UTF-8',
      referer: `${GANAMOS_BASE_URL}/`,
      'user-agent': 'Caja platform reporting',
    },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) {
    const diagnostics = {
      status: response.status,
      server: response.headers.get('server') || null,
      cfRay: response.headers.get('cf-ray') || null,
    }
    console.error('Ganamos login rejected:', diagnostics)
    throw new HttpError(502, `Ganamos rechazó el inicio de sesión (HTTP ${response.status}).`, diagnostics)
  }
  let result
  try {
    result = await response.json()
  } catch {
    throw new HttpError(502, 'Ganamos devolvió una respuesta de inicio de sesión no válida.')
  }
  if (result?.status !== 0) throw new HttpError(502, 'Ganamos no aceptó el inicio de sesión. Revisá las credenciales configuradas.')
  const cookie = parseSetCookie(response)
  return { cookie, agentId: agentIdFromCookie(cookie) }
}

function requestParams({ agentId, from, to, page, transfersOnly }) {
  const params = new URLSearchParams({
    date_from: `${from}T00:00:00`,
    date_to: `${to}T00:00:00`,
    username: '',
    role: '0',
    is_direct_structure: 'false',
    is_higher_transaction_only: 'false',
    is_withdrawal_transfers: 'true',
    is_deposit_transfers: 'true',
    page: String(page),
    count: String(GANAMOS_PAGE_SIZE),
    is_bonus_deposits: 'true',
    transfers_only: String(transfersOnly),
  })
  return `${GANAMOS_BASE_URL}/api/agent_admin/user/${agentId}/payment/history/?${params}`
}

export async function fetchGanamosPage({ cookie, agentId, date, page }) {
  const nextDay = new Date(`${date}T00:00:00.000Z`)
  nextDay.setUTCDate(nextDay.getUTCDate() + 1)
  const response = await fetch(requestParams({
    agentId,
    from: date,
    to: nextDay.toISOString().slice(0, 10),
    page,
    transfersOnly: true,
  }), {
    headers: {
      accept: 'application/json, text/plain, */*',
      cookie,
      referer: `${GANAMOS_BASE_URL}/reports/financial-reports/cash`,
      'user-agent': 'Caja platform reporting',
    },
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new HttpError(502, `Ganamos devolvió HTTP ${response.status} al consultar ${date}.`)
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new HttpError(502, `Ganamos devolvió una respuesta no válida para ${date}.`)
  }
  if (payload?.status !== 0) throw new HttpError(502, payload?.error_message || `Ganamos no pudo consultar ${date}.`)
  if (!Array.isArray(payload?.result?.transfers)) throw new HttpError(502, `Ganamos no devolvió movimientos para ${date}.`)
  const totalCount = Number(payload.result.details?.total_count)
  if (!Number.isSafeInteger(totalCount) || totalCount < 0) {
    throw new HttpError(502, `Ganamos devolvió un total de movimientos no válido para ${date}.`)
  }
  return {
    transfers: payload.result.transfers,
    totalCount,
  }
}

export async function fetchGanamosTotals({ cookie, agentId, from, to }) {
  const response = await fetch(requestParams({
    agentId,
    from,
    to,
    page: 0,
    transfersOnly: false,
  }), {
    headers: {
      accept: 'application/json, text/plain, */*',
      cookie,
      referer: `${GANAMOS_BASE_URL}/reports/financial-reports/cash`,
      'user-agent': 'Caja platform reporting',
    },
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new HttpError(502, `Ganamos devolvió HTTP ${response.status} al consultar el resumen ${from} – ${to}.`)
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new HttpError(502, 'Ganamos devolvió un resumen no válido.')
  }
  if (payload?.status !== 0 || !payload?.result?.totals) {
    throw new HttpError(502, payload?.error_message || `Ganamos no pudo consultar el resumen ${from} – ${to}.`)
  }
  const toCents = (value, label) => {
    const amount = Number(value)
    if (!Number.isFinite(amount)) throw new HttpError(502, `Ganamos devolvió un total de ${label} no válido.`)
    return Math.round((amount + Number.EPSILON) * 100)
  }
  const deposits = toCents(payload.result.totals.total_deposit, 'depósitos')
  const withdrawals = toCents(payload.result.totals.total_withdraw, 'retiros')
  const net = toCents(payload.result.totals.delta_balance, 'neto')
  return { deposits: deposits / 100, withdrawals: withdrawals / 100, net: net / 100 }
}

export function createEmptyGanamosDay(date) {
  return {
    date,
    deposits: 0,
    depositCount: 0,
    withdrawals: 0,
    withdrawalCount: 0,
    platformBonuses: 0,
    bonusCount: 0,
    hours: Array.from({ length: 24 }, (_, hour) => ({
      hour,
      deposits: 0,
      depositCount: 0,
      withdrawals: 0,
      withdrawalCount: 0,
      platformBonuses: 0,
      bonusCount: 0,
    })),
  }
}

export function addGanamosTransfer(day, transfer) {
  const operation = Number(transfer.operation)
  const amount = Number(transfer.amount)
  if (!Number.isFinite(amount) || amount < 0) throw new HttpError(502, 'Ganamos devolvió un importe no válido.')
  const cents = Math.round((amount + Number.EPSILON) * 100)
  const timestamp = String(transfer.created_at || '')
  const hour = Number(timestamp.slice(11, 13))
  const hourStats = day.hours[Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : 0]
  if (operation === 0) {
    day.deposits += cents
    day.depositCount += 1
    hourStats.deposits += cents
    hourStats.depositCount += 1
  } else if (operation === 1) {
    day.withdrawals += cents
    day.withdrawalCount += 1
    hourStats.withdrawals += cents
    hourStats.withdrawalCount += 1
  } else if (operation === 2) {
    day.platformBonuses += cents
    day.bonusCount += 1
    hourStats.platformBonuses += cents
    hourStats.bonusCount += 1
  }
}

export function finalizeGanamosDay(day) {
  const hours = day.hours.map(hour => ({
    ...hour,
    deposits: hour.deposits / 100,
    withdrawals: hour.withdrawals / 100,
    platformBonuses: hour.platformBonuses / 100,
  }))
  return {
    ...day,
    deposits: day.deposits / 100,
    withdrawals: day.withdrawals / 100,
    platformBonuses: day.platformBonuses / 100,
    net: (day.deposits - day.withdrawals) / 100,
    hours,
  }
}

export function ganamosDayList(from, to) {
  const start = new Date(`${from}T00:00:00.000Z`)
  const end = new Date(`${to}T00:00:00.000Z`)
  const count = Math.floor((end - start) / 86400000) + 1
  if (count < 1 || count > 31) throw new HttpError(400, 'La consulta en vivo de Ganamos admite períodos de hasta 31 días.')
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  })
}

export function sumGanamosDays(days) {
  return days.reduce((total, day) => {
    total.deposits += day.deposits
    total.depositCount += day.depositCount
    total.withdrawals += day.withdrawals
    total.withdrawalCount += day.withdrawalCount
    total.platformBonuses += day.platformBonuses
    total.bonusCount += day.bonusCount
    return total
  }, { deposits: 0, depositCount: 0, withdrawals: 0, withdrawalCount: 0, platformBonuses: 0, bonusCount: 0 })
}

