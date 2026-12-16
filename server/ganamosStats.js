import {
  addGanamosTransfer,
  createEmptyGanamosDay,
  decryptSecret,
  encryptSecret,
  fetchGanamosPage,
  fetchGanamosTotals,
  finalizeGanamosDay,
  ganamosDayList,
  getServiceClient,
  HttpError,
  loginGanamos,
  MAX_GANAMOS_PAGES_PER_DAY,
  sumGanamosDays,
} from './ganamos.js'

const JOB_TABLE = 'estadisticas_plataformas_jobs'
const REQUEST_GAP_MS = 10000
const CLAIM_TIMEOUT_MS = 30000

function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function exclusiveEnd(date) {
  const result = new Date(`${date}T00:00:00.000Z`)
  result.setUTCDate(result.getUTCDate() + 1)
  return result.toISOString().slice(0, 10)
}

function previousRange(from, days) {
  const previousEndDate = new Date(`${from}T00:00:00.000Z`)
  previousEndDate.setUTCDate(previousEndDate.getUTCDate() - 1)
  const previousStartDate = new Date(previousEndDate)
  previousStartDate.setUTCDate(previousStartDate.getUTCDate() - days + 1)
  return {
    from: previousStartDate.toISOString().slice(0, 10),
    to: previousEndDate.toISOString().slice(0, 10),
  }
}

function dateSpan(from, to) {
  if (!isDate(from) || !isDate(to) || from > to) {
    throw new HttpError(400, 'Ingresá un rango de fechas válido.')
  }
  const days = Math.floor((new Date(`${to}T00:00:00.000Z`) - new Date(`${from}T00:00:00.000Z`)) / 86400000) + 1
  if (days > 31) throw new HttpError(400, 'La consulta en vivo de Ganamos admite períodos de hasta 31 días.')
  return days
}

function pageKey(platformId, period, date) {
  return `${platformId}:${period}:${date}`
}

function validateJobId(jobId) {
  if (typeof jobId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(jobId)) {
    throw new HttpError(400, 'El identificador del reporte no es válido.')
  }
}

function dateTasks(platformId, period, dates) {
  return dates.map(date => ({ kind: 'page', platformId, period, date, page: 0 }))
}

function statusFromState(row) {
  const state = row.state
  const completedCalls = state.completedCalls || 0
  const expectedCalls = state.expectedCalls
  const percent = expectedCalls
    ? Math.min(100, Math.floor(completedCalls / expectedCalls * 100))
    : Math.min(25, Math.floor(completedCalls / Math.max(1, state.preflightCalls) * 25))
  return {
    jobId: row.id,
    status: row.status,
    phase: state.phase,
    from: state.from,
    to: state.to,
    previous: state.previous,
    platformIds: state.platformIds,
    progress: {
      completedCalls,
      expectedCalls,
      preflightCalls: state.preflightCalls,
      completedPreflightCalls: state.phase === 'estimating' ? state.taskIndex : state.preflightCalls,
      percent,
      nextRequestAt: row.next_request_at,
      lockedUntil: row.locked_until,
    },
    error: state.error || null,
    diagnostics: state.errorDiagnostics || null,
    result: row.status === 'completed' ? state.result : null,
  }
}

async function loadJob(client, userId, jobId) {
  const { data, error } = await client
    .from(JOB_TABLE)
    .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
    .eq('id', jobId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'No se encontró el reporte solicitado.')
  return data
}

export async function getGanamosStatsJob(user, jobId) {
  validateJobId(jobId)
  const client = getServiceClient()
  const row = await loadJob(client, user.id, jobId)
  return statusFromState(row)
}

export async function cancelGanamosStatsJob(user, jobId) {
  validateJobId(jobId)
  const client = getServiceClient()
  const row = await loadJob(client, user.id, jobId)
  if (!['estimating', 'running'].includes(row.status)) return statusFromState(row)
  if (row.locked_until && new Date(row.locked_until).getTime() > Date.now()) {
    throw new HttpError(409, 'Hay una petición a Ganamos en curso; esperá a que termine antes de descartar el reporte.')
  }
  const state = { ...row.state, phase: 'cancelled', sessions: {}, pages: {} }
  const { data, error } = await client
    .from(JOB_TABLE)
    .update({
      status: 'cancelled',
      state,
      version: row.version + 1,
      next_request_at: row.next_request_at,
      locked_until: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .eq('user_id', user.id)
    .eq('version', row.version)
    .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
    .maybeSingle()
  if (error) throw error
  if (!data) return getGanamosStatsJob(user, jobId)
  return statusFromState(data)
}

export async function createGanamosStatsJob(user, body) {
  const from = body?.from
  const to = body?.to
  const days = dateSpan(from, to)
  const platformIds = [...new Set((Array.isArray(body?.platformIds) ? body.platformIds : [])
    .map(Number)
    .filter(id => Number.isSafeInteger(id) && id > 0))]
    .sort((left, right) => left - right)
  if (!platformIds.length) throw new HttpError(400, 'Seleccioná al menos una plataforma.')

  const client = getServiceClient()
  const { data: activeJobs, error: activeError } = await client
    .from(JOB_TABLE)
    .select('id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
    .eq('user_id', user.id)
    .in('status', ['estimating', 'running'])
    .limit(1)
  if (activeError) throw activeError
  if (activeJobs?.length) {
    const active = activeJobs[0]
    const sameRequest = active.fecha_desde === from
      && active.fecha_hasta === to
      && [...active.plataforma_ids].map(Number).sort((a, b) => a - b).join(',') === platformIds.join(',')
    if (sameRequest) return statusFromState(active)
    throw new HttpError(409, 'Ya hay un reporte en curso. Reanudalo o esperá a que termine antes de iniciar otro.')
  }
  const { data: latestJob, error: latestError } = await client
    .from(JOB_TABLE)
    .select('next_request_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (latestError) throw latestError

  const { data: accounts, error: accountError } = await client
    .from('integraciones_plataformas')
    .select('caja_id, plataforma_id')
    .eq('user_id', user.id)
    .eq('proveedor', 'ganamos')
    .in('plataforma_id', platformIds)
  if (accountError) throw accountError
  const accountById = new Map((accounts || []).map(account => [String(account.plataforma_id), account]))
  if (platformIds.some(id => !accountById.has(String(id)))) {
    throw new HttpError(409, 'Falta configurar Ganamos para una o más plataformas seleccionadas.')
  }

  const previous = previousRange(from, days)
  const currentDates = ganamosDayList(from, to)
  const previousDates = ganamosDayList(previous.from, previous.to)
  const platforms = Object.fromEntries(platformIds.map(id => {
    const account = accountById.get(String(id))
    return [String(id), {
      platformId: id,
      boxId: account.caja_id,
      currentDays: {},
      previousDays: {},
      currentSummary: null,
      previousSummary: null,
    }]
  }))
  const tasks = []
  for (const platformId of platformIds) {
    tasks.push({ kind: 'login', platformId })
    tasks.push({ kind: 'summary', platformId, period: 'current', from, to: exclusiveEnd(to) })
    tasks.push({ kind: 'summary', platformId, period: 'previous', from: previous.from, to: exclusiveEnd(previous.to) })
    tasks.push(...dateTasks(platformId, 'current', currentDates))
    tasks.push(...dateTasks(platformId, 'previous', previousDates))
  }

  const state = {
    from,
    to,
    previous,
    platformIds,
    phase: 'estimating',
    tasks,
    taskIndex: 0,
    remainingPages: [],
    completedCalls: 0,
    expectedCalls: null,
    preflightCalls: tasks.length,
    sessions: {},
    pages: {},
    platforms,
    result: null,
    error: null,
  }
  const { data, error } = await client
    .from(JOB_TABLE)
    .insert({
      user_id: user.id,
      status: 'estimating',
      fecha_desde: from,
      fecha_hasta: to,
      plataforma_ids: platformIds,
      state,
      next_request_at: latestJob?.next_request_at && new Date(latestJob.next_request_at).getTime() > Date.now()
        ? latestJob.next_request_at
        : null,
    })
    .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
    .single()
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'Ya hay un reporte en curso para esta cuenta.')
    throw error
  }
  return statusFromState(data)
}

function addPageToState(state, task, page) {
  const key = pageKey(task.platformId, task.period, task.date)
  let metadata = state.pages[key]
  if (task.page === 0) {
    const pageCount = Math.ceil(page.totalCount / 100)
    if (pageCount > MAX_GANAMOS_PAGES_PER_DAY) {
      throw new HttpError(413, `Ganamos devolvió demasiados movimientos para ${task.date}; reducí el período o consultá soporte.`)
    }
    metadata = {
      totalCount: page.totalCount,
      pageCount,
      uniqueCount: 0,
      seenIds: [],
    }
    state.pages[key] = metadata
  } else if (!metadata || page.totalCount !== metadata.totalCount) {
    throw new HttpError(409, `El volumen de movimientos de Ganamos cambió mientras se consultaba ${task.date}. Iniciá el reporte nuevamente cuando la actividad esté estable.`)
  }

  if (page.totalCount !== metadata.totalCount) {
    throw new HttpError(409, `El volumen de movimientos de Ganamos cambió mientras se consultaba ${task.date}. Iniciá el reporte nuevamente cuando la actividad esté estable.`)
  }
  const seen = new Set(metadata.seenIds)
  for (const transfer of page.transfers) {
    if (transfer.id == null) throw new HttpError(502, `Ganamos devolvió un movimiento sin identificador para ${task.date}.`)
    const id = String(transfer.id)
    if (seen.has(id)) {
      throw new HttpError(409, `Ganamos repitió movimientos entre páginas de ${task.date}. Iniciá el reporte nuevamente para evitar un total incorrecto.`)
    }
    seen.add(id)
    metadata.uniqueCount += 1
    addGanamosTransfer(state.platforms[String(task.platformId)][`${task.period}Days`][task.date] ||= createEmptyGanamosDay(task.date), transfer)
  }
  metadata.seenIds = [...seen]

  if (task.page === 0) {
    if (metadata.pageCount === 1 && metadata.uniqueCount !== metadata.totalCount) {
      throw new HttpError(502, `Ganamos devolvió ${metadata.uniqueCount} movimientos únicos de ${metadata.totalCount} para ${task.date}.`)
    }
  } else if (task.page === metadata.pageCount - 1) {
    if (metadata.uniqueCount !== metadata.totalCount) {
      throw new HttpError(502, `Ganamos devolvió ${metadata.uniqueCount} movimientos únicos de ${metadata.totalCount} para ${task.date}.`)
    }
    delete metadata.seenIds
  }
}

function prepareRemainingPages(state) {
  for (const [platformId, platform] of Object.entries(state.platforms)) {
    for (const period of ['current', 'previous']) {
      const dates = period === 'current' ? ganamosDayList(state.from, state.to) : ganamosDayList(state.previous.from, state.previous.to)
      for (const date of dates) {
        const metadata = state.pages[pageKey(platformId, period, date)]
        if (metadata?.pageCount > 1) {
          state.remainingPages.push({
            kind: 'page',
            platformId: Number(platformId),
            period,
            date,
            nextPage: 1,
            pageCount: metadata.pageCount,
          })
        }
      }
    }
  }
  const additionalCalls = state.remainingPages.reduce((total, item) => total + item.pageCount - 1, 0)
  state.expectedCalls = state.completedCalls + additionalCalls
  state.tasks = []
  state.taskIndex = 0
  state.phase = 'running'
}

function finishPlatformStats(state) {
  const platforms = Object.values(state.platforms).map(platform => {
    const currentDays = Object.values(platform.currentDays).map(finalizeGanamosDay).sort((a, b) => a.date.localeCompare(b.date))
    const previousDays = Object.values(platform.previousDays).map(finalizeGanamosDay).sort((a, b) => a.date.localeCompare(b.date))
    const currentDetailTotals = sumGanamosDays(currentDays)
    const previousDetailTotals = sumGanamosDays(previousDays)
    return {
      platformId: platform.platformId,
      boxId: platform.boxId,
      provider: 'ganamos',
      timezone: 'UTC',
      currentDays,
      totals: {
        ...currentDetailTotals,
        deposits: platform.currentSummary.deposits,
        withdrawals: platform.currentSummary.withdrawals,
        net: platform.currentSummary.net,
      },
      previousTotals: {
        ...previousDetailTotals,
        deposits: platform.previousSummary.deposits,
        withdrawals: platform.previousSummary.withdrawals,
        net: platform.previousSummary.net,
      },
    }
  })
  return platforms
}

function moneyCents(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) throw new HttpError(502, 'Caja contiene un importe de bono no válido.')
  return Math.round((amount + Number.EPSILON) * 100)
}

function createBonusTotals(boxIds, from, to) {
  const first = new Date(`${from}T00:00:00.000Z`)
  const last = new Date(`${to}T00:00:00.000Z`)
  const count = Math.floor((last - first) / 86400000) + 1
  return Object.fromEntries(boxIds.map(boxId => [String(boxId), {
    days: Array.from({ length: count }, (_, index) => {
      const date = new Date(first)
      date.setUTCDate(date.getUTCDate() + index)
      return {
        date: date.toISOString().slice(0, 10),
        amount: 0,
        count: 0,
        hours: Array.from({ length: 24 }, (_, hour) => ({ hour, amount: 0, count: 0 })),
      }
    }),
    amountCents: 0,
    count: 0,
  }]))
}

async function loadBoxBonusTotals(client, boxIds, from, to) {
  const totals = createBonusTotals(boxIds, from, to)
  if (!boxIds.length) return totals
  const end = new Date(`${to}T00:00:00.000Z`)
  end.setUTCDate(end.getUTCDate() + 1)
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client
      .from('lineas_bonos')
      .select('valor, recuperado, es_publicidad, fecha_hora_creacion, bonos!inner(turnos!inner(caja_id))')
      .eq('plataforma_origen', 1)
      .gte('fecha_hora_creacion', `${from}T00:00:00.000Z`)
      .lt('fecha_hora_creacion', end.toISOString())
      .in('bonos.turnos.caja_id', boxIds)
      .order('fecha_hora_creacion', { ascending: true })
      .range(offset, offset + 999)
    if (error) throw error
    for (const row of data || []) {
      if (row.recuperado || row.es_publicidad) continue
      const box = totals[String(row.bonos?.turnos?.caja_id)]
      const date = String(row.fecha_hora_creacion).slice(0, 10)
      const day = box?.days.find(item => item.date === date)
      if (!box || !day) continue
      const cents = moneyCents(row.valor)
      day.amount += cents / 100
      day.count += 1
      const hour = Number(String(row.fecha_hora_creacion).slice(11, 13))
      const hourTotal = day.hours[Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : 0]
      hourTotal.amount += cents / 100
      hourTotal.count += 1
      box.amountCents += cents
      box.count += 1
    }
    if (!data || data.length < 1000) break
  }
  return Object.fromEntries(Object.entries(totals).map(([boxId, item]) => [boxId, {
    days: item.days,
    total: { amount: item.amountCents / 100, count: item.count },
  }]))
}

async function finalizeJob(client, state) {
  const platforms = finishPlatformStats(state)
  const boxIds = [...new Set(platforms.map(platform => platform.boxId))]
  const [current, previous] = await Promise.all([
    loadBoxBonusTotals(client, boxIds, state.from, state.to),
    loadBoxBonusTotals(client, boxIds, state.previous.from, state.previous.to),
  ])
  state.result = {
    from: state.from,
    to: state.to,
    previous: state.previous,
    timezone: 'UTC',
    platforms,
    boxBonuses: { current, previous },
  }
  state.sessions = {}
  state.pages = {}
}

async function executeTask(client, userId, state, task) {
  const platformKey = String(task.platformId)
  if (task.kind === 'login') {
    const { data: account, error } = await client
      .from('integraciones_plataformas')
      .select('username, password_ciphertext, password_iv, password_tag')
      .eq('user_id', userId)
      .eq('plataforma_id', task.platformId)
      .eq('proveedor', 'ganamos')
      .maybeSingle()
    if (error) throw error
    if (!account) throw new HttpError(409, 'La cuenta de Ganamos configurada para esta plataforma ya no está disponible.')
    const password = decryptSecret(account)
    const session = await loginGanamos(account.username, password)
    state.sessions[platformKey] = {
      agentId: session.agentId,
      encryptedCookie: encryptSecret(session.cookie),
    }
    return
  }
  const session = state.sessions[platformKey]
  if (!session) throw new HttpError(500, 'No se encontró la sesión de Ganamos para continuar el reporte.')
  const cookie = decryptSecret(session.encryptedCookie)
  if (task.kind === 'summary') {
    const summary = await fetchGanamosTotals({
      cookie,
      agentId: session.agentId,
      from: task.from,
      to: task.to,
    })
    state.platforms[platformKey][task.period === 'current' ? 'currentSummary' : 'previousSummary'] = summary
    return
  }
  const page = await fetchGanamosPage({ cookie, agentId: session.agentId, date: task.date, page: task.page })
  addPageToState(state, task, page)
}

function nextTask(state) {
  if (state.phase === 'estimating') return state.tasks[state.taskIndex]
  const page = state.remainingPages[0]
  if (!page) return null
  return { ...page, page: page.nextPage }
}

function advanceTask(state, task) {
  state.completedCalls += 1
  if (state.phase === 'estimating') {
    state.taskIndex += 1
    if (state.taskIndex === state.preflightCalls) prepareRemainingPages(state)
  } else {
    const page = state.remainingPages[0]
    if (page.nextPage === page.pageCount - 1) {
      delete state.pages[pageKey(page.platformId, page.period, page.date)].seenIds
      state.remainingPages.shift()
    } else {
      page.nextPage += 1
    }
  }
}

export async function advanceGanamosStatsJob(user, jobId) {
  validateJobId(jobId)
  const client = getServiceClient()
  const row = await loadJob(client, user.id, jobId)
  if (['completed', 'failed', 'cancelled'].includes(row.status)) return statusFromState(row)
  const now = Date.now()
  const lockedUntil = row.locked_until ? new Date(row.locked_until).getTime() : 0
  const nextRequestAt = row.next_request_at ? new Date(row.next_request_at).getTime() : 0
  if (lockedUntil > now || nextRequestAt > now) return statusFromState(row)

  const claimedVersion = row.version + 1
  const claimUntil = new Date(now + CLAIM_TIMEOUT_MS).toISOString()
  const { data: claim, error: claimError } = await client
    .from(JOB_TABLE)
    .update({
      version: claimedVersion,
      locked_until: claimUntil,
      next_request_at: claimUntil,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .eq('user_id', user.id)
    .eq('version', row.version)
    .select('id')
    .maybeSingle()
  if (claimError) throw claimError
  if (!claim) return getGanamosStatsJob(user, jobId)

  const state = row.state
  const task = nextTask(state)
  if (!task) {
    await finalizeJob(client, state)
    const { data: completed, error } = await client
      .from(JOB_TABLE)
      .update({
        status: 'completed',
        state,
        version: claimedVersion + 1,
        locked_until: null,
        next_request_at: new Date(Date.now() + REQUEST_GAP_MS).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('version', claimedVersion)
      .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
      .single()
    if (error) throw error
    return statusFromState(completed)
  }

  try {
    await executeTask(client, user.id, state, task)
    advanceTask(state, task)
    if (state.phase === 'running' && !state.remainingPages.length) await finalizeJob(client, state)
    const completed = state.result != null
    const { data: updated, error } = await client
      .from(JOB_TABLE)
      .update({
        status: completed ? 'completed' : state.phase,
        state,
        version: claimedVersion + 1,
        locked_until: null,
        next_request_at: new Date(Date.now() + REQUEST_GAP_MS).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('version', claimedVersion)
      .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
      .single()
    if (error) throw error
    return statusFromState(updated)
  } catch (error) {
    state.status = 'failed'
    state.error = error instanceof HttpError ? error.message : 'No se pudo completar una consulta a Ganamos.'
    state.errorDiagnostics = error instanceof HttpError ? error.diagnostics : null
    state.sessions = {}
    state.pages = {}
    const { data: failed, error: updateError } = await client
      .from(JOB_TABLE)
      .update({
        status: 'failed',
        state,
        version: claimedVersion + 1,
        locked_until: null,
        next_request_at: new Date(Date.now() + REQUEST_GAP_MS).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', row.id)
      .eq('version', claimedVersion)
      .select('id, user_id, status, fecha_desde, fecha_hasta, plataforma_ids, state, version, next_request_at, locked_until, created_at')
      .single()
    if (updateError) throw updateError
    return statusFromState(failed)
  }
}
