import React, { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Clock3,
  Gift,
  Layers3,
  LogOut,
  TrendingUp,
} from 'lucide-react'
import { ganamosAuth } from './lib/supabase'
import { loadPlatformCashBonuses } from './lib/data'

const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const integer = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const fallbackColor = '#bb91ee'
const pageSize = 100
const dayInMs = 24 * 60 * 60 * 1000

function parseDateKey(value) {
  const date = new Date(`${String(value || '').slice(0, 10)}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) ? date : null
}

function dateKey(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function shiftDateKey(value, days) {
  const date = parseDateKey(value)
  date.setUTCDate(date.getUTCDate() + days)
  return dateKey(date)
}

function dateLabel(value, options = { day: '2-digit', month: 'short' }) {
  return parseDateKey(value).toLocaleDateString('es-AR', { ...options, timeZone: 'UTC' })
}

function timeForGanamos(value) {
  const text = String(value || '')
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(text) ? text : `${text}Z`)
}

function emptyTotals() {
  return {
    deposits: 0,
    depositCount: 0,
    withdrawals: 0,
    withdrawalCount: 0,
    platformBonuses: 0,
    bonusCount: 0,
    cashBonuses: 0,
    unknownCount: 0,
  }
}

function summarize(rows, cashBonuses = 0) {
  const totals = rows.reduce((result, row) => {
    ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'bonusCount', 'unknownCount'].forEach(key => {
      result[key] += row[key]
    })
    return result
  }, emptyTotals())
  totals.cashBonuses = cashBonuses
  totals.net = totals.deposits - totals.withdrawals
  totals.bonusDifference = totals.platformBonuses - totals.cashBonuses
  totals.withdrawalRate = totals.deposits ? totals.withdrawals / totals.deposits * 100 : 0
  totals.netRate = totals.deposits ? totals.net / totals.deposits * 100 : 0
  const maximumBonusTotal = Math.max(totals.platformBonuses, totals.cashBonuses)
  totals.bonusMatch = maximumBonusTotal
    ? Math.min(totals.platformBonuses, totals.cashBonuses) / maximumBonusTotal * 100
    : null
  const days = new Set(rows.map(row => row.date)).size
  totals.averageDeposits = days ? totals.deposits / days : 0
  totals.averageWithdrawals = days ? totals.withdrawals / days : 0
  totals.averageNet = days ? totals.net / days : 0
  return totals
}

function percentageChange(current, previous) {
  if (previous == null || previous === 0) return current === previous ? 0 : null
  return (current - previous) / Math.abs(previous) * 100
}

function percentageLabel(value) {
  if (value === null || !Number.isFinite(value)) return 'Sin base comparable'
  if (value === 0) return 'Sin variación'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}% vs. período anterior`
}

function aggregateDay(platform, date, transfers) {
  const totals = emptyTotals()
  transfers.forEach(transfer => {
    const amount = Number(transfer.amount)
    if (!Number.isFinite(amount)) return
    if (transfer.operation === 0) {
      totals.deposits += amount
      totals.depositCount += 1
    } else if (transfer.operation === 1) {
      totals.withdrawals += amount
      totals.withdrawalCount += 1
    } else if (transfer.operation === 2) {
      totals.platformBonuses += amount
      totals.bonusCount += 1
    } else {
      totals.unknownCount += 1
    }
  })
  return {
    ...totals,
    platformId: platform.id,
    platform: platform.nombre,
    color: platform.colorHex || fallbackColor,
    boxId: platform.caja_id,
    date,
    transfers,
  }
}

function makeCashBonusTotals(lines) {
  return lines.reduce((result, line) => {
    if (line.recuperado) return result
    const date = timeForGanamos(line.fecha_hora_creacion)
    const boxId = line.bonos?.turnos?.caja_id
    if (!Number.isFinite(date.getTime()) || boxId == null) return result
    const key = `${String(boxId)}:${dateKey(date)}`
    result[key] = (result[key] || 0) + Number(line.valor || 0)
    return result
  }, {})
}

function cashBonusForDay(totalsByBoxDay, boxId, date) {
  return totalsByBoxDay[`${String(boxId)}:${date}`] || 0
}

async function requestGanamosPage(platform, date, page, signal) {
  const { data, error: sessionError } = await ganamosAuth.auth.getSession()
  if (sessionError) throw new Error(sessionError.message || 'No se pudo validar la sesión de Caja.')
  const token = data.session?.access_token
  if (!token) throw new Error('La sesión de Caja venció. Iniciá sesión nuevamente.')

  const parameters = new URLSearchParams({
    date,
    platformId: String(platform.id),
    boxId: String(platform.caja_id),
    page: String(page),
  })
  const response = await fetch(`/api/ganamos/day?${parameters}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
    cache: 'no-store',
  })
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('El servidor devolvió una respuesta inválida al consultar Ganamos.')
  }
  if (!response.ok) throw new Error(payload.error || `No se pudo consultar Ganamos (HTTP ${response.status}).`)
  if (!Array.isArray(payload.transfers) || !Number.isSafeInteger(payload.totalCount)) {
    throw new Error('Ganamos devolvió un formato de movimientos inválido.')
  }
  if (payload.date !== date || String(payload.platformId) !== String(platform.id) || String(payload.boxId) !== String(platform.caja_id)
    || payload.page !== page || payload.pageCount !== Math.max(1, Math.ceil(payload.totalCount / pageSize))) {
    throw new Error('Ganamos devolvió una página inconsistente; volvé a consultar el período.')
  }
  return payload
}

async function loadGanamosPeriod(platforms, dates, signal, onProgress) {
  const rows = []
  for (const platform of platforms) {
    for (const date of dates) {
      const firstPage = await requestGanamosPage(platform, date, 0, signal)
      const transfers = [...firstPage.transfers]
      const transferIds = new Set(transfers.map(transfer => transfer.id))
      const pageCount = Math.max(1, Math.ceil(firstPage.totalCount / pageSize))
      onProgress(`${platform.nombre} · ${date} · página 1 de ${pageCount}`)
      for (let page = 1; page < pageCount; page += 1) {
        const result = await requestGanamosPage(platform, date, page, signal)
        if (result.totalCount !== firstPage.totalCount) {
          throw new Error(`Cambió la cantidad de movimientos de ${platform.nombre} para ${date}. Volvé a consultar el período.`)
        }
        if (result.transfers.some(transfer => transferIds.has(transfer.id))) {
          throw new Error(`Se repitieron movimientos al paginar ${platform.nombre} para ${date}. Volvé a consultar el período.`)
        }
        result.transfers.forEach(transfer => transferIds.add(transfer.id))
        transfers.push(...result.transfers)
        onProgress(`${platform.nombre} · ${date} · página ${page + 1} de ${pageCount}`)
      }
      if (transfers.length !== firstPage.totalCount) {
        throw new Error(`No se recuperaron todos los movimientos de ${platform.nombre} para ${date}.`)
      }
      rows.push(aggregateDay(platform, date, transfers))
    }
  }
  return rows
}

function Metric({ label, value, change, tone }) {
  return <div className={`platform-metric ${tone || ''}`}>
    <span>{label}</span>
    <strong>{currency.format(value)}</strong>
    {change !== undefined && <small className={change !== null && change < 0 ? 'down' : ''}>{percentageLabel(change)}</small>}
  </div>
}

function SummaryCard({ title, subtitle, color, current, previous, overall = false, compareCashBonuses = false }) {
  const returnDifference = previous ? current.withdrawalRate - previous.withdrawalRate : null
  const marginDifference = previous ? current.netRate - previous.netRate : null
  const depositCountChange = percentageChange(current.depositCount, previous?.depositCount)
  const withdrawalCountChange = percentageChange(current.withdrawalCount, previous?.withdrawalCount)
  const bonusCountChange = percentageChange(current.bonusCount, previous?.bonusCount)
  const matchDifference = previous && current.bonusMatch !== null && previous.bonusMatch !== null
    ? current.bonusMatch - previous.bonusMatch
    : null
  return <article className={`panel platform-summary-card ${overall ? 'overall' : ''}`} style={{ '--platform-color': color || fallbackColor }}>
    <header>
      <div className="platform-summary-title"><i /><div><h3>{title}</h3><span>{subtitle}</span></div></div>
      {overall ? <Layers3 size={17} /> : <span className="platform-live-tag">GANAMOS</span>}
    </header>
    <div className="platform-summary-metrics">
      <Metric label="Depósitos" value={current.deposits} change={percentageChange(current.deposits, previous?.deposits)} />
      <Metric label="Retiros" value={current.withdrawals} change={percentageChange(current.withdrawals, previous?.withdrawals)} />
      <Metric label="Neto · depósitos − retiros" value={current.net} change={percentageChange(current.net, previous?.net)} tone={current.net < 0 ? 'negative' : 'positive'} />
      <Metric label="Bonos Ganamos" value={current.platformBonuses} change={percentageChange(current.platformBonuses, previous?.platformBonuses)} />
      {compareCashBonuses && <>
        <Metric label="Bonos otorgados en Caja" value={current.cashBonuses} change={percentageChange(current.cashBonuses, previous?.cashBonuses)} />
        <Metric label="Diferencia · Ganamos − Caja" value={current.bonusDifference} change={percentageChange(current.bonusDifference, previous?.bonusDifference)} tone={current.bonusDifference === 0 ? 'positive' : 'negative'} />
      </>}
    </div>
    <div className="platform-average-row"><span>Promedio diario</span><strong>Dep. {currency.format(current.averageDeposits)}</strong><strong>Ret. {currency.format(current.averageWithdrawals)}</strong><strong>Neto {currency.format(current.averageNet)}</strong></div>
    <footer>
      <span><ArrowDownRight size={13} /> {integer.format(current.depositCount)} depósitos · {percentageLabel(depositCountChange)}</span>
      <span><ArrowUpRight size={13} /> {integer.format(current.withdrawalCount)} retiros · {percentageLabel(withdrawalCountChange)}</span>
      <span><Gift size={13} /> {integer.format(current.bonusCount)} bonos · {percentageLabel(bonusCountChange)}</span>
      <span><TrendingUp size={13} /> Retorno {current.withdrawalRate.toFixed(1)}% · {returnDifference === null ? 'sin base previa' : `${returnDifference > 0 ? '+' : ''}${returnDifference.toFixed(1)} pp`}</span>
      <span>Margen {current.netRate.toFixed(1)}% · {marginDifference === null ? 'sin base previa' : `${marginDifference > 0 ? '+' : ''}${marginDifference.toFixed(1)} pp`}</span>
      {compareCashBonuses && <span><span className="platform-match-dot" /> Coincidencia de bonos {current.bonusMatch === null ? '—' : `${current.bonusMatch.toFixed(1)}%`} · {matchDifference === null ? 'sin base previa' : `${matchDifference > 0 ? '+' : ''}${matchDifference.toFixed(1)} pp`}</span>}
    </footer>
  </article>
}

function makeHourlyTotals(rows, cashBonusLines, selectedBoxIds) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, ...emptyTotals() }))
  rows.forEach(row => row.transfers.forEach(transfer => {
    const hour = timeForGanamos(transfer.createdAt).getUTCHours()
    const totals = hours[hour]
    const amount = Number(transfer.amount)
    if (!Number.isFinite(amount)) return
    if (transfer.operation === 0) { totals.deposits += amount; totals.depositCount += 1 }
    else if (transfer.operation === 1) { totals.withdrawals += amount; totals.withdrawalCount += 1 }
    else if (transfer.operation === 2) { totals.platformBonuses += amount; totals.bonusCount += 1 }
    else totals.unknownCount += 1
  }))
  const selectedIds = new Set(selectedBoxIds.map(String))
  cashBonusLines.forEach(line => {
    if (line.recuperado || !selectedIds.has(String(line.bonos?.turnos?.caja_id))) return
    const date = timeForGanamos(line.fecha_hora_creacion)
    if (Number.isFinite(date.getTime())) hours[date.getUTCHours()].cashBonuses += Number(line.valor || 0)
  })
  return hours.map(row => ({
    ...row,
    net: row.deposits - row.withdrawals,
    bonusDifference: row.platformBonuses - row.cashBonuses,
    netRate: row.deposits ? row.net / row.deposits * 100 : 0,
  }))
}

function PlatformStatistics({ boxes, platforms = [], colors = [], selectedBoxIds, from, to }) {
  const [viewMode, setViewMode] = useState('platforms')
  const [resolution, setResolution] = useState('day')
  const [session, setSession] = useState(null)
  const [authStatus, setAuthStatus] = useState(ganamosAuth ? 'checking' : 'unavailable')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const selectedBoxes = boxes.filter(box => selectedBoxIds.some(id => String(id) === String(box.id)))
  const selectedBoxKey = selectedBoxIds.map(String).sort().join(',')
  const colorById = useMemo(() => new Map(colors.map(color => [String(color.id), color.hex])), [colors])
  const ganamosPlatforms = useMemo(() => platforms
    .filter(platform => selectedBoxIds.some(id => String(id) === String(platform.caja_id)) && /^\d+$/.test(String(platform.ganamos_user_id || '')))
    .map(platform => ({
      ...platform,
      nombre: platform.nombre || 'Ganamos',
      colorHex: colorById.get(String(platform.color_id)) || fallbackColor,
    })), [colorById, platforms, selectedBoxKey])
  let startKey = String(from || '').slice(0, 10)
  let endKey = String(to || '').slice(0, 10)
  if (startKey > endKey) [startKey, endKey] = [endKey, startKey]
  const currentDates = useMemo(() => {
    const start = parseDateKey(startKey)
    const end = parseDateKey(endKey)
    if (!start || !end) return []
    const dates = []
    for (let timestamp = start.getTime(); timestamp <= end.getTime(); timestamp += dayInMs) {
      dates.push(dateKey(new Date(timestamp)))
    }
    return dates
  }, [startKey, endKey])
  const periodDays = currentDates.length
  const previousEndKey = periodDays ? shiftDateKey(startKey, -1) : ''
  const previousStartKey = periodDays ? shiftDateKey(startKey, -periodDays) : ''
  const previousDates = useMemo(() => {
    const start = parseDateKey(previousStartKey)
    if (!start) return []
    return Array.from({ length: periodDays }, (_, index) => {
      const date = new Date(start.getTime())
      date.setUTCDate(date.getUTCDate() + index)
      return dateKey(date)
    })
  }, [periodDays, previousStartKey])
  useEffect(() => {
    if (!ganamosAuth) {
      setAuthStatus('unavailable')
      return undefined
    }
    let active = true
    const applySession = nextSession => {
      if (!active) return
      setSession(nextSession)
      setAuthStatus(nextSession ? 'signed-in' : 'signed-out')
    }
    ganamosAuth.auth.getSession().then(({ data, error: reason }) => {
      if (!active) return
      if (reason) {
        setAuthError(reason.message || 'No se pudo comprobar la sesión de Caja.')
        setAuthStatus('signed-out')
        return
      }
      applySession(data.session)
    }).catch(reason => {
      if (!active) return
      setAuthError(reason instanceof Error ? reason.message : 'No se pudo comprobar la sesión de Caja.')
      setAuthStatus('signed-out')
    })
    const { data: { subscription } } = ganamosAuth.auth.onAuthStateChange((_event, nextSession) => applySession(nextSession))
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (authStatus !== 'signed-in' || !ganamosPlatforms.length || !currentDates.length) {
      setAnalytics(null)
      setLoading(false)
      setError('')
      setProgress('')
      return undefined
    }
    const controller = new AbortController()
    let active = true
    setAnalytics(null)
    setLoading(true)
    setError('')
    setProgress('Iniciando consulta segura a Ganamos…')
    const currentFrom = `${startKey}T00:00:00.000Z`
    const currentTo = `${shiftDateKey(endKey, 1)}T00:00:00.000Z`
    const previousFrom = `${previousStartKey}T00:00:00.000Z`
    const previousTo = `${shiftDateKey(previousEndKey, 1)}T00:00:00.000Z`

    const load = async () => {
      const periodsPromise = (async () => {
        const currentRows = await loadGanamosPeriod(ganamosPlatforms, currentDates, controller.signal, message => {
          if (active) setProgress(`Período actual · ${message}`)
        })
        const previousRows = await loadGanamosPeriod(ganamosPlatforms, previousDates, controller.signal, message => {
          if (active) setProgress(`Período anterior · ${message}`)
        })
        return { currentRows, previousRows }
      })()
      const [periods, currentCashBonuses, previousCashBonuses] = await Promise.all([
        periodsPromise,
        loadPlatformCashBonuses(currentFrom, currentTo, selectedBoxIds),
        loadPlatformCashBonuses(previousFrom, previousTo, selectedBoxIds),
      ])
      if (active) {
        setAnalytics({ ...periods, currentCashBonuses, previousCashBonuses })
        setProgress('')
      }
    }
    load().catch(reason => {
      if (active && reason?.name !== 'AbortError') {
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las estadísticas de Ganamos.')
      }
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [authStatus, currentDates, endKey, ganamosPlatforms, previousDates, previousEndKey, previousStartKey, selectedBoxKey, selectedBoxIds, startKey])

  const cashBonusMap = useMemo(() => makeCashBonusTotals(analytics?.currentCashBonuses || []), [analytics])
  const previousCashBonusMap = useMemo(() => makeCashBonusTotals(analytics?.previousCashBonuses || []), [analytics])
  const currentRows = analytics?.currentRows || []
  const previousRows = analytics?.previousRows || []
  const currentTotal = summarize(currentRows, Object.entries(cashBonusMap).reduce((total, [key, value]) => selectedBoxKey.split(',').includes(key.split(':')[0]) ? total + value : total, 0))
  const previousTotal = summarize(previousRows, Object.entries(previousCashBonusMap).reduce((total, [key, value]) => selectedBoxKey.split(',').includes(key.split(':')[0]) ? total + value : total, 0))
  const boxSummaries = selectedBoxes.map(box => {
    const boxCurrentRows = currentRows.filter(row => String(row.boxId) === String(box.id))
    const boxPreviousRows = previousRows.filter(row => String(row.boxId) === String(box.id))
    const cashForBox = (map, boxId) => Object.entries(map).reduce((total, [key, value]) => key.startsWith(`${String(boxId)}:`) ? total + value : total, 0)
    return {
      box,
      current: summarize(boxCurrentRows, cashForBox(cashBonusMap, box.id)),
      previous: summarize(boxPreviousRows, cashForBox(previousCashBonusMap, box.id)),
      platforms: ganamosPlatforms.filter(platform => String(platform.caja_id) === String(box.id)).map(platform => ({
        platform,
        current: summarize(boxCurrentRows.filter(row => String(row.platformId) === String(platform.id))),
        previous: summarize(boxPreviousRows.filter(row => String(row.platformId) === String(platform.id))),
      })),
    }
  })
  const hourlyRows = useMemo(
    () => makeHourlyTotals(currentRows, analytics?.currentCashBonuses || [], selectedBoxIds),
    [analytics, currentRows, selectedBoxKey],
  )
  const maxHour = Math.max(1, ...hourlyRows.flatMap(row => [row.deposits, row.withdrawals]))
  const unknownOperations = currentTotal.unknownCount + previousTotal.unknownCount

  const signIn = async event => {
    event.preventDefault()
    if (!ganamosAuth) return
    setAuthBusy(true)
    setAuthError('')
    try {
      const { error: reason } = await ganamosAuth.auth.signInWithPassword({ email: email.trim(), password })
      if (reason) setAuthError(reason.message || 'No se pudo iniciar sesión.')
      else setPassword('')
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : 'No se pudo iniciar sesión.')
    } finally {
      setAuthBusy(false)
    }
  }

  const signOut = async () => {
    if (!ganamosAuth) return
    const { error: reason } = await ganamosAuth.auth.signOut()
    if (reason) setAuthError(reason.message || 'No se pudo cerrar la sesión.')
  }

  return <section className="platform-statistics" aria-label="Estadísticas de Ganamos">
    <header className="platform-statistics-head">
      <div><h2><BarChart3 size={18} /> Rendimiento de Ganamos</h2><p>Movimientos consultados por día y páginas de 100 registros. Fechas y horas en GMT 0.</p></div>
      {session && <div className="platform-session"><span>{session.user.email}</span><button type="button" onClick={signOut}><LogOut size={13} /> Salir</button></div>}
    </header>

    {authStatus === 'unavailable' && <div className="platform-empty panel">Supabase no está configurado. No se puede validar el acceso a las estadísticas de Ganamos.</div>}
    {(authStatus === 'checking' || authStatus === 'signed-out') && <form className="panel platform-login" onSubmit={signIn}>
      <div><h3>Acceso de operadores</h3><p>Iniciá sesión con tu usuario de Caja para consultar los datos protegidos de Ganamos.</p></div>
      <label>Correo electrónico<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required disabled={authBusy || authStatus === 'checking'} /></label>
      <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required disabled={authBusy || authStatus === 'checking'} /></label>
      <button type="submit" disabled={authBusy || authStatus === 'checking'}>{authBusy ? 'Ingresando…' : authStatus === 'checking' ? 'Verificando…' : 'Iniciar sesión'}</button>
      {authError && <p className="platform-auth-error" role="alert">{authError}</p>}
    </form>}

    {authStatus === 'signed-in' && <>
      <section className="platform-period-strip">
        <div><CalendarDays size={15} /><span>Período actual · UTC</span><strong>{startKey ? dateLabel(startKey) : '—'} – {endKey ? dateLabel(endKey, { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</strong></div>
        <div><TrendingUp size={15} /><span>Período de comparación · UTC</span><strong>{previousStartKey ? dateLabel(previousStartKey) : '—'} – {previousEndKey ? dateLabel(previousEndKey, { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</strong></div>
        <div><span>Duración</span><strong>{periodDays} {periodDays === 1 ? 'día' : 'días'}</strong></div>
      </section>

      <section className="platform-view-controls">
        <div className="platform-view-switch" role="group" aria-label="Agrupación de plataformas">
          <button type="button" className={viewMode === 'platforms' ? 'active' : ''} onClick={() => setViewMode('platforms')}><Layers3 size={14} /> Por plataforma</button>
          <button type="button" className={viewMode === 'combined' ? 'active' : ''} onClick={() => setViewMode('combined')}><BarChart3 size={14} /> Totales por caja</button>
        </div>
        <div className="platform-view-switch" role="group" aria-label="Resolución de la tabla">
          <button type="button" className={resolution === 'day' ? 'active' : ''} onClick={() => setResolution('day')}><CalendarDays size={14} /> Por día</button>
          <button type="button" className={resolution === 'hour' ? 'active' : ''} onClick={() => setResolution('hour')}><Clock3 size={14} /> Por hora (UTC)</button>
        </div>
      </section>

      {!ganamosPlatforms.length && <div className="platform-empty panel">No hay una plataforma Ganamos con ID de usuario configurado en las cajas seleccionadas. Cargalo en Configuración → Plataformas.</div>}
      {loading && <div className="panel platform-loading" role="status"><span className="platform-loading-spinner" />{progress || 'Consultando Ganamos…'}</div>}
      {error && <div className="panel platform-api-error" role="alert"><strong>No se pudieron completar las estadísticas</strong><span>{error}</span><small>No se muestran resultados parciales. Corregí el problema y volvé a consultar.</small></div>}
      {authError && authStatus === 'signed-in' && <div className="panel platform-api-error" role="alert">{authError}</div>}

      {analytics && !loading && !error && <>
        {unknownOperations > 0 && <div className="panel platform-unknown-warning" role="status">{integer.format(unknownOperations)} movimientos tienen un código de operación aún no clasificado y no se incluyen en depósitos, retiros ni bonos.</div>}
        <div className="platform-bonus-note"><Gift size={14} /> La comparación de bonos se hace entre la suma de Ganamos y los bonos otorgados en Caja, agrupados por caja; Caja no los asocia a una plataforma individual.</div>
        {boxSummaries.map(({ box, current, previous, platforms: boxPlatforms }) => {
          const boxColor = box.colores?.hex || fallbackColor
          return <section className="platform-box-section" key={box.id} style={{ '--platform-color': boxColor }}>
            <header className="platform-box-heading"><h3><i />{box.nombre}</h3><span>{boxPlatforms.length} {boxPlatforms.length === 1 ? 'plataforma Ganamos' : 'plataformas Ganamos'}</span></header>
            <div className="platform-cards-grid">
              {viewMode === 'platforms' && boxPlatforms.map(({ platform, current: platformCurrent, previous: platformPrevious }) => <SummaryCard
                key={platform.id}
                title={platform.nombre}
                subtitle={`En ${box.nombre} · datos reales`}
                color={platform.colorHex}
                current={platformCurrent}
                previous={platformPrevious}
              />)}
              <SummaryCard
                title={`Total ${box.nombre}`}
                subtitle="Suma de las cuentas Ganamos de esta caja"
                color={boxColor}
                current={current}
                previous={previous}
                overall
                compareCashBonuses
              />
            </div>
          </section>
        })}

        <SummaryCard
          title="Total general"
          subtitle="Suma de las cajas y plataformas Ganamos seleccionadas"
          color="#d2a7ff"
          current={currentTotal}
          previous={previousTotal}
          overall
          compareCashBonuses
        />

        <section className="panel platform-daily-panel">
          <header className="platform-daily-head"><div><h3>{resolution === 'day' ? 'Detalle diario' : 'Detalle por hora · UTC'}</h3><span>{resolution === 'day' ? 'Importes y cantidades agrupados desde los movimientos paginados' : 'Agrupación de created_at en UTC · bonos de Caja se muestran para el total de cajas'}</span></div><span className="platform-table-period">{resolution === 'day' ? `${periodDays} días` : '24 horas'}</span></header>
          <div className="platform-table-scroll"><table className="platform-daily-table">
            <thead><tr><th>{resolution === 'day' ? 'Fecha UTC' : 'Hora UTC'}</th><th>Depósitos <small>importe · ops.</small></th><th>Retiros <small>importe · ops.</small></th><th>Neto</th><th>Bonos Ganamos</th><th>Bonos Caja</th><th>Diferencia bonos</th><th>Margen</th></tr></thead>
            <tbody>{resolution === 'day' ? currentDates.map(date => {
              const rows = currentRows.filter(row => row.date === date)
              const cashBonuses = selectedBoxes.reduce((total, box) => total + cashBonusForDay(cashBonusMap, box.id, date), 0)
              const totals = summarize(rows, cashBonuses)
              return <tr key={date}><th>{dateLabel(date, { weekday: 'short', day: '2-digit', month: 'short' })}</th><td><strong>{currency.format(totals.deposits)}</strong><small>{integer.format(totals.depositCount)} ops.</small></td><td><strong>{currency.format(totals.withdrawals)}</strong><small>{integer.format(totals.withdrawalCount)} ops.</small></td><td className={totals.net < 0 ? 'negative' : 'positive'}>{currency.format(totals.net)}</td><td>{currency.format(totals.platformBonuses)}<small>{integer.format(totals.bonusCount)} bonos</small></td><td>{currency.format(totals.cashBonuses)}</td><td className={totals.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(totals.bonusDifference)}</td><td>{totals.netRate.toFixed(1)}%</td></tr>
            }) : hourlyRows.map(row => <tr key={row.hour}><th>{String(row.hour).padStart(2, '0')}:00</th><td><strong>{currency.format(row.deposits)}</strong><small>{integer.format(row.depositCount)} ops.</small></td><td><strong>{currency.format(row.withdrawals)}</strong><small>{integer.format(row.withdrawalCount)} ops.</small></td><td className={row.net < 0 ? 'negative' : 'positive'}>{currency.format(row.net)}</td><td>{currency.format(row.platformBonuses)}<small>{integer.format(row.bonusCount)} bonos</small></td><td>{currency.format(row.cashBonuses)}</td><td className={row.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(row.bonusDifference)}</td><td>{row.netRate.toFixed(1)}%</td></tr>)}</tbody>
            <tfoot><tr><th>Total período</th><td><strong>{currency.format(currentTotal.deposits)}</strong><small>{integer.format(currentTotal.depositCount)} ops.</small></td><td><strong>{currency.format(currentTotal.withdrawals)}</strong><small>{integer.format(currentTotal.withdrawalCount)} ops.</small></td><td className={currentTotal.net < 0 ? 'negative' : 'positive'}>{currency.format(currentTotal.net)}</td><td>{currency.format(currentTotal.platformBonuses)}<small>{integer.format(currentTotal.bonusCount)} bonos</small></td><td>{currency.format(currentTotal.cashBonuses)}</td><td className={currentTotal.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(currentTotal.bonusDifference)}</td><td>{currentTotal.netRate.toFixed(1)}%</td></tr></tfoot>
          </table></div>
          {resolution === 'hour' && <div className="platform-hour-chart" aria-label="Gráfico real de actividad por hora en UTC">{hourlyRows.map(row => <div key={row.hour} title={`${String(row.hour).padStart(2, '0')}:00 UTC · depósitos ${currency.format(row.deposits)} · retiros ${currency.format(row.withdrawals)}`}><i style={{ height: `${Math.max(3, row.deposits / maxHour * 48)}px` }} /><i className="withdrawals" style={{ height: `${Math.max(3, row.withdrawals / maxHour * 48)}px` }} /><small>{row.hour % 3 === 0 ? String(row.hour).padStart(2, '0') : ''}</small></div>)}</div>}
        </section>
      </>}
    </>}
  </section>
}

export default PlatformStatistics
