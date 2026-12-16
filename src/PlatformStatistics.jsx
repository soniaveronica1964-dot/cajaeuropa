import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Clock3,
  Gift,
  Layers3,
  TrendingUp,
} from 'lucide-react'
import {
  advanceGanamosStatisticsJob,
  cancelGanamosStatisticsJob,
  createGanamosStatisticsJob,
  loadGanamosAccounts,
  loadGanamosStatisticsJob,
} from './lib/platformApi'

const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const integer = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const fallbackColor = '#bb91ee'
const JOB_STORAGE_KEY = 'caja:ganamos-statistics-job'

function utcDate(value) {
  return new Date(`${String(value || '').slice(0, 10)}T00:00:00.000Z`)
}

function dateLabel(value, options = { day: '2-digit', month: 'short' }) {
  return utcDate(value).toLocaleDateString('es-AR', { ...options, timeZone: 'UTC' })
}

function changePercent(current, previous) {
  if (previous == null || previous === 0) return current === previous ? 0 : null
  return (current - previous) / Math.abs(previous) * 100
}

function changeLabel(value) {
  if (value === null || !Number.isFinite(value)) return 'Sin base comparable'
  if (value === 0) return 'Sin variación'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}% vs. período anterior`
}

function summarizeTotals(totals = {}, boxBonus = {}, days = 0) {
  const result = {
    deposits: Number(totals.deposits || 0),
    depositCount: Number(totals.depositCount || 0),
    withdrawals: Number(totals.withdrawals || 0),
    withdrawalCount: Number(totals.withdrawalCount || 0),
    platformBonuses: totals.platformBonuses == null ? null : Number(totals.platformBonuses),
    bonusCount: totals.bonusCount == null ? null : Number(totals.bonusCount),
    boxBonuses: boxBonus?.amount == null ? null : Number(boxBonus.amount),
    boxBonusCount: Number(boxBonus.count || 0),
    days,
  }
  result.net = result.deposits - result.withdrawals
  result.bonusDifference = result.boxBonuses == null || result.platformBonuses == null
    ? null
    : result.platformBonuses - result.boxBonuses
  result.withdrawalRate = result.deposits ? result.withdrawals / result.deposits * 100 : 0
  result.netRate = result.deposits ? result.net / result.deposits * 100 : 0
  result.bonusMatch = result.boxBonuses == null || result.platformBonuses == null ? null : result.platformBonuses
    ? Math.max(0, 1 - Math.abs(result.bonusDifference) / result.platformBonuses) * 100
    : 0
  result.averageDeposits = days ? result.deposits / days : 0
  result.averageWithdrawals = days ? result.withdrawals / days : 0
  result.averageNet = days ? result.net / days : 0
  return result
}

function aggregateDailyRows(rows) {
  const byDate = new Map()
  rows.forEach(row => {
    const current = byDate.get(row.date) || {
      date: row.date,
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
    ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'bonusCount'].forEach(key => {
      current[key] += Number(row[key] || 0)
    })
    ;(row.hours || []).forEach(hour => {
      const target = current.hours[hour.hour]
      if (!target) return
      ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'bonusCount'].forEach(key => {
        target[key] += Number(hour[key] || 0)
      })
    })
    byDate.set(row.date, current)
  })
  return [...byDate.values()].sort((left, right) => left.date.localeCompare(right.date))
}

function totalOfDays(rows) {
  return rows.reduce((total, row) => {
    ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'bonusCount'].forEach(key => {
      total[key] += Number(row[key] || 0)
    })
    return total
  }, { deposits: 0, depositCount: 0, withdrawals: 0, withdrawalCount: 0, platformBonuses: 0, bonusCount: 0 })
}

function getBoxBonus(boxMap, boxId) {
  return boxMap?.[String(boxId)] || { days: [], total: { amount: 0, count: 0 } }
}

function mergeBoxBonusDays(days, selectedBoxes, boxMap) {
  const boxes = selectedBoxes.map(box => getBoxBonus(boxMap, box.id))
  const bonusesByDate = new Map()
  boxes.forEach(box => box.days.forEach(day => {
    const total = bonusesByDate.get(day.date) || { amount: 0, count: 0 }
    total.amount += Number(day.amount || 0)
    total.count += Number(day.count || 0)
    bonusesByDate.set(day.date, total)
  }))
  return days.map(day => {
    const boxBonus = bonusesByDate.get(day.date) || { amount: 0, count: 0 }
    const hours = day.hours.map(hour => ({ ...hour, boxBonuses: 0, boxBonusCount: 0 }))
    boxes.forEach(box => {
      const boxDay = box.days.find(item => item.date === day.date)
      ;(boxDay?.hours || []).forEach(hour => {
        if (!hours[hour.hour]) return
        hours[hour.hour].boxBonuses += Number(hour.amount || 0)
        hours[hour.hour].boxBonusCount += Number(hour.count || 0)
      })
    })
    return { ...day, boxBonuses: boxBonus.amount, boxBonusCount: boxBonus.count, hours }
  })
}

function Metric({ label, value, change, tone }) {
  return <div className={`platform-metric ${tone || ''}`}>
    <span>{label}</span>
    <strong>{value == null ? '—' : currency.format(value)}</strong>
    {change !== undefined && value != null && <small className={change !== null && change < 0 ? 'down' : ''}>{changeLabel(change)}</small>}
  </div>
}

function SummaryCard({ title, subtitle, color, current, previous, overall = false }) {
  const returnDifference = previous ? current.withdrawalRate - previous.withdrawalRate : null
  const marginDifference = previous ? current.netRate - previous.netRate : null
  const bonusMatchDifference = previous?.bonusMatch == null || current.bonusMatch == null
    ? null
    : current.bonusMatch - previous.bonusMatch
  return <article className={`panel platform-summary-card ${overall ? 'overall' : ''}`} style={{ '--platform-color': color || fallbackColor }}>
    <header>
      <div className="platform-summary-title"><i /><div><h3>{title}</h3><span>{subtitle}</span></div></div>
      {overall ? <Layers3 size={17} /> : <span className="platform-live-tag">EN VIVO</span>}
    </header>
    <div className="platform-summary-metrics">
      <Metric label="Depósitos" value={current.deposits} change={changePercent(current.deposits, previous?.deposits)} />
      <Metric label="Retiros" value={current.withdrawals} change={changePercent(current.withdrawals, previous?.withdrawals)} />
      <Metric label="Neto · depósitos − retiros" value={current.net} change={changePercent(current.net, previous?.net)} tone={current.net < 0 ? 'negative' : 'positive'} />
      <Metric label="Bonos en plataforma" value={current.platformBonuses} change={changePercent(current.platformBonuses, previous?.platformBonuses)} />
      <Metric label="Bonos registrados en caja" value={current.boxBonuses} change={changePercent(current.boxBonuses, previous?.boxBonuses)} />
      <Metric label="Diferencia de bonos" value={current.bonusDifference} change={changePercent(current.bonusDifference, previous?.bonusDifference)} tone={current.bonusDifference == null ? '' : current.bonusDifference === 0 ? 'positive' : 'negative'} />
    </div>
    <div className="platform-average-row"><span>Promedio diario</span><strong>Dep. {currency.format(current.averageDeposits)}</strong><strong>Ret. {currency.format(current.averageWithdrawals)}</strong><strong>Neto {currency.format(current.averageNet)}</strong></div>
    <footer>
      <span><ArrowDownRight size={13} /> {integer.format(current.depositCount)} depósitos</span>
      <span><ArrowUpRight size={13} /> {integer.format(current.withdrawalCount)} retiros</span>
      <span><Gift size={13} /> {integer.format(current.bonusCount)} bonos</span>
      <span><TrendingUp size={13} /> Retorno {current.withdrawalRate.toFixed(1)}% · {returnDifference === null ? 'sin base previa' : `${returnDifference > 0 ? '+' : ''}${returnDifference.toFixed(1)} pp`}</span>
      <span>Margen {current.netRate.toFixed(1)}% · {marginDifference === null ? 'sin base previa' : `${marginDifference > 0 ? '+' : ''}${marginDifference.toFixed(1)} pp`}</span>
      <span><span className="platform-match-dot" /> {current.bonusMatch == null ? 'Comparación de bonos solo disponible por caja' : `Coincidencia ${current.bonusMatch.toFixed(1)}% · ${bonusMatchDifference === null ? 'sin base previa' : `${bonusMatchDifference > 0 ? '+' : ''}${bonusMatchDifference.toFixed(1)} pp`}`}</span>
    </footer>
  </article>
}

function PlatformStatistics({ boxes, platforms = [], colors = [], selectedBoxIds, from, to }) {
  const [viewMode, setViewMode] = useState('platforms')
  const [resolution, setResolution] = useState('day')
  const [accounts, setAccounts] = useState([])
  const [accountsLoading, setAccountsLoading] = useState(true)
  const [accountError, setAccountError] = useState('')
  const [job, setJob] = useState(null)
  const [restoringJob, setRestoringJob] = useState(true)
  const [starting, setStarting] = useState(false)
  const [jobError, setJobError] = useState('')
  const [secondsUntilRequest, setSecondsUntilRequest] = useState(0)
  const [runnerKey, setRunnerKey] = useState(0)
  const runnerTimer = useRef(null)
  const [error, setError] = useState('')
  const selectedBoxes = boxes.filter(box => selectedBoxIds.some(id => String(id) === String(box.id)))
  const colorById = new Map(colors.map(color => [String(color.id), color.hex]))
  const configuredPlatforms = platforms
    .filter(platform => selectedBoxIds.some(id => String(id) === String(platform.caja_id)))
    .map(platform => ({
      ...platform,
      nombre: platform.nombre || 'Plataforma',
      colorHex: colorById.get(String(platform.color_id)) || fallbackColor,
    }))
  const accountPlatformIds = accounts.map(account => Number(account.plataforma_id))
  const accountPlatformKey = accountPlatformIds.join(',')
  const fromDate = String(from || '').slice(0, 10)
  const toDate = String(to || '').slice(0, 10)
  const selectedPlatformKey = configuredPlatforms.map(platform => platform.id).join(',')
  const selectedAccounts = accounts.filter(account => configuredPlatforms
    .some(platform => String(platform.id) === String(account.plataforma_id)))
  const requestedPlatformIds = selectedAccounts.map(account => Number(account.plataforma_id)).sort((a, b) => a - b)
  const requestedPlatformKey = requestedPlatformIds.join(',')
  const jobMatchesCurrent = Boolean(job
    && job.from === fromDate
    && job.to === toDate
    && [...(job.platformIds || [])].map(Number).sort((a, b) => a - b).join(',') === requestedPlatformKey)
  const activeJob = jobMatchesCurrent ? job : null
  const report = activeJob?.status === 'completed' ? activeJob.result : null
  const loading = starting || ['estimating', 'running'].includes(activeJob?.status)

  useEffect(() => {
    let active = true
    loadGanamosAccounts().then(result => {
      if (active) setAccounts(result)
    }).catch(reason => {
      if (active) setAccountError(reason.message || 'No se pudieron cargar las cuentas de Ganamos.')
    }).finally(() => {
      if (active) setAccountsLoading(false)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    if (accountsLoading || accountError) return () => { active = false }
    const savedJobId = window.localStorage.getItem(JOB_STORAGE_KEY)
    if (!savedJobId) {
      setRestoringJob(false)
      return () => { active = false }
    }
    setRestoringJob(true)
    loadGanamosStatisticsJob(savedJobId).then(result => {
      if (active) setJob(result)
    }).catch(reason => {
      if (!active) return
      if (reason.message?.includes('No se encontró')) window.localStorage.removeItem(JOB_STORAGE_KEY)
      else setJobError(reason.message || 'No se pudo recuperar el reporte guardado.')
    }).finally(() => {
      if (active) setRestoringJob(false)
    })
    return () => { active = false }
  }, [accountsLoading, accountError, accountPlatformKey, requestedPlatformKey, fromDate, toDate, selectedPlatformKey])

  const startReport = async () => {
    if (!requestedPlatformIds.length || !fromDate || !toDate) return
    setStarting(true)
    setError('')
    setJobError('')
    try {
      const nextJob = await createGanamosStatisticsJob({
        from: fromDate,
        to: toDate,
        platformIds: requestedPlatformIds,
      })
      window.localStorage.setItem(JOB_STORAGE_KEY, nextJob.jobId)
      setJob(nextJob)
    } catch (reason) {
      setError(reason.message || 'No se pudo iniciar el reporte de Ganamos.')
    } finally {
      setStarting(false)
    }
  }

  const cancelSavedJob = async () => {
    if (!job?.jobId) return
    setJobError('')
    try {
      await cancelGanamosStatisticsJob(job.jobId)
      window.localStorage.removeItem(JOB_STORAGE_KEY)
      setJob(null)
      setRunnerKey(value => value + 1)
    } catch (reason) {
      setJobError(reason.message || 'No se pudo cancelar el reporte pausado.')
    }
  }

  const resumeRunner = () => {
    setJobError('')
    setRunnerKey(value => value + 1)
  }

  useEffect(() => {
    const jobId = activeJob?.jobId
    if (!jobId || !['estimating', 'running'].includes(activeJob.status)) return undefined
    let active = true
    let countdown
    let timeout
    const schedule = snapshot => {
      if (!active) return
      setJob(snapshot)
      if (!['estimating', 'running'].includes(snapshot.status)) {
        setSecondsUntilRequest(0)
        if (snapshot.status === 'failed') setJobError(snapshot.error || 'No se pudo completar el reporte.')
        return
      }
      const dueAt = snapshot.progress?.nextRequestAt ? new Date(snapshot.progress.nextRequestAt).getTime() : Date.now()
      const delay = Math.max(0, dueAt - Date.now())
      setSecondsUntilRequest(Math.ceil(delay / 1000))
      if (countdown) window.clearInterval(countdown)
      countdown = window.setInterval(() => {
        setSecondsUntilRequest(Math.max(0, Math.ceil((dueAt - Date.now()) / 1000)))
      }, 1000)
      timeout = window.setTimeout(async () => {
        if (!active) return
        if (countdown) window.clearInterval(countdown)
        try {
          const next = await advanceGanamosStatisticsJob(jobId)
          schedule(next)
        } catch (reason) {
          if (active) setJobError(reason.message || 'Falló un paso del reporte. Podés reanudarlo.')
        }
      }, delay)
    }
    schedule(activeJob)
    return () => {
      active = false
      if (countdown) window.clearInterval(countdown)
      if (timeout) window.clearTimeout(timeout)
    }
  }, [activeJob?.jobId, activeJob?.status, jobMatchesCurrent, runnerKey])

  const configuredReports = useMemo(() => {
    if (!report) return []
    return configuredPlatforms.flatMap(platform => {
      const item = report.platforms.find(result => String(result.platformId) === String(platform.id))
      return item ? [{ platform, item }] : []
    })
  }, [report, configuredPlatforms])
  const previousBoxMap = report?.boxBonuses.previous || {}
  const currentBoxMap = report?.boxBonuses.current || {}
  const currentDaily = mergeBoxBonusDays(
    aggregateDailyRows(configuredReports.flatMap(({ item }) => item.currentDays)),
    selectedBoxes,
    currentBoxMap,
  )
  const currentTotalsRaw = totalOfDays(currentDaily)
  const currentPlatformTotals = configuredReports.reduce((total, { item }) => ({
    deposits: total.deposits + Number(item.totals?.deposits || 0),
    withdrawals: total.withdrawals + Number(item.totals?.withdrawals || 0),
  }), { deposits: 0, withdrawals: 0 })
  currentTotalsRaw.deposits = currentPlatformTotals.deposits
  currentTotalsRaw.withdrawals = currentPlatformTotals.withdrawals
  const currentTotals = summarizeTotals(currentTotalsRaw, {
    amount: currentDaily.reduce((total, day) => total + day.boxBonuses, 0),
    count: currentDaily.reduce((total, day) => total + day.boxBonusCount, 0),
  }, currentDaily.length)
  const previousTotalsRaw = configuredReports.reduce((total, { item }) => {
    total.deposits += Number(item.previousTotals.deposits || 0)
    total.withdrawals += Number(item.previousTotals.withdrawals || 0)
    return total
  }, {
    deposits: 0,
    depositCount: null,
    withdrawals: 0,
    withdrawalCount: null,
    platformBonuses: null,
    bonusCount: null,
  })
  const previousBoxTotals = selectedBoxes.reduce((total, box) => {
    const entry = previousBoxMap[String(box.id)]?.total
    total.amount += Number(entry?.amount || 0)
    total.count += Number(entry?.count || 0)
    return total
  }, { amount: 0, count: 0 })
  const dayCount = currentDaily.length
  const previousSummary = summarizeTotals(previousTotalsRaw, previousBoxTotals, dayCount)
  const boxSummaries = selectedBoxes.filter(box => configuredReports
    .some(({ item }) => String(item.boxId) === String(box.id))).map(box => {
    const boxReports = configuredReports.filter(({ item }) => String(item.boxId) === String(box.id))
    const daily = mergeBoxBonusDays(aggregateDailyRows(boxReports.flatMap(({ item }) => item.currentDays)), [box], currentBoxMap)
    const currentRaw = totalOfDays(daily)
    currentRaw.deposits = boxReports.reduce((total, { item }) => total + Number(item.totals?.deposits || 0), 0)
    currentRaw.withdrawals = boxReports.reduce((total, { item }) => total + Number(item.totals?.withdrawals || 0), 0)
    const currentBox = getBoxBonus(currentBoxMap, box.id).total
    const previousRaw = boxReports.reduce((total, { item }) => {
      total.deposits += Number(item.previousTotals.deposits || 0)
      total.withdrawals += Number(item.previousTotals.withdrawals || 0)
      return total
    }, {
      deposits: 0,
      depositCount: null,
      withdrawals: 0,
      withdrawalCount: null,
      platformBonuses: null,
      bonusCount: null,
    })
    const previousBox = getBoxBonus(previousBoxMap, box.id).total
    return {
      box,
      reports: boxReports,
      daily,
      current: summarizeTotals(currentRaw, currentBox, daily.length),
      previous: summarizeTotals(previousRaw, previousBox, dayCount),
    }
  })
  const hourRows = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    deposits: 0,
    depositCount: 0,
    withdrawals: 0,
    withdrawalCount: 0,
    platformBonuses: 0,
    bonusCount: 0,
    boxBonuses: 0,
    boxBonusCount: 0,
  }))
  currentDaily.forEach(day => day.hours.forEach(hour => {
    const target = hourRows[hour.hour]
    ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'bonusCount', 'boxBonuses', 'boxBonusCount'].forEach(key => {
      target[key] += Number(hour[key] || 0)
    })
  }))
  hourRows.forEach(row => { row.net = row.deposits - row.withdrawals })
  const maxHour = Math.max(1, ...hourRows.flatMap(row => [row.deposits, row.withdrawals]))
  const missingPlatforms = configuredPlatforms.filter(platform => !accounts.some(account => String(account.plataforma_id) === String(platform.id)))
  const previousPeriod = report?.previous
  const hasTotalsMismatch = configuredReports.some(({ item }) => {
    const daily = totalOfDays(item.currentDays)
    return Math.abs(daily.deposits - Number(item.totals?.deposits || 0)) >= 0.01
      || Math.abs(daily.withdrawals - Number(item.totals?.withdrawals || 0)) >= 0.01
  })

  return <section className="platform-statistics" aria-label="Estadísticas de plataformas">
    <header className="platform-statistics-head">
      <div><h2><BarChart3 size={18} /> Rendimiento de plataformas</h2><p>Depósitos, retiros y bonos de Ganamos, separados por caja, con comparación al período anterior.</p></div>
      <span className="platform-live-notice"><i /> Consulta en vivo · hora GMT+0</span>
    </header>

    <section className="platform-period-strip">
      <div><CalendarDays size={15} /><span>Período actual · GMT+0</span><strong>{dateLabel(fromDate)} – {dateLabel(toDate, { day: '2-digit', month: 'short', year: 'numeric' })}</strong></div>
      <div><TrendingUp size={15} /><span>Período de comparación · misma duración</span><strong>{previousPeriod ? `${dateLabel(previousPeriod.from)} – ${dateLabel(previousPeriod.to, { day: '2-digit', month: 'short', year: 'numeric' })}` : '—'}</strong></div>
      <div><span>Duración</span><strong>{dayCount || '—'} {dayCount === 1 ? 'día' : 'días'}</strong></div>
    </section>

    <section className="platform-view-controls">
      <div className="platform-view-switch" role="group" aria-label="Agrupación de plataformas">
        <button type="button" className={viewMode === 'platforms' ? 'active' : ''} onClick={() => setViewMode('platforms')}><Layers3 size={14} /> Por plataforma</button>
        <button type="button" className={viewMode === 'combined' ? 'active' : ''} onClick={() => setViewMode('combined')}><BarChart3 size={14} /> Totales por caja</button>
      </div>
      <div className="platform-view-switch" role="group" aria-label="Resolución de la tabla">
        <button type="button" className={resolution === 'day' ? 'active' : ''} onClick={() => setResolution('day')}><CalendarDays size={14} /> Por día</button>
        <button type="button" className={resolution === 'hour' ? 'active' : ''} onClick={() => setResolution('hour')}><Clock3 size={14} /> Por hora</button>
      </div>
    </section>

    {restoringJob && <div className="platform-empty panel">Revisando si hay un reporte de Ganamos para reanudar…</div>}
    {accountsLoading && <div className="platform-empty panel">Cargando las cuentas de Ganamos…</div>}
    {accountError && <div className="platform-error panel" role="alert">{accountError}</div>}
    {activeJob && <section className="platform-job panel" aria-live="polite">
      <div className="platform-job-heading">
        <div><strong>{activeJob.status === 'completed' ? 'Reporte de Ganamos completo' : activeJob.status === 'failed' ? 'Reporte interrumpido' : activeJob.phase === 'estimating' ? 'Calculando páginas y llamadas necesarias' : 'Consultando movimientos de Ganamos'}</strong>
          <span>{activeJob.status === 'completed' ? 'Datos procesados y listos para mostrar.' : `Se realiza una petición a Ganamos cada 10 segundos; el proceso se reanuda al volver a Estadísticas.`}</span>
        </div>
        <strong className="platform-job-count">{activeJob.progress?.expectedCalls == null
          ? `${activeJob.progress?.completedPreflightCalls || 0} / ${activeJob.progress?.preflightCalls || 0} iniciales`
          : `${activeJob.progress.completedCalls} / ${activeJob.progress.expectedCalls} llamadas`}</strong>
      </div>
      {activeJob.status !== 'completed' && <div className={`platform-job-progress ${activeJob.progress?.expectedCalls == null ? 'estimating' : ''}`} role="progressbar" aria-label="Progreso de consultas Ganamos" aria-valuemin="0" aria-valuemax="100" aria-valuenow={activeJob.progress?.percent || 0}>
        <i style={{ width: `${activeJob.progress?.expectedCalls == null ? 28 : activeJob.progress.percent}%` }} />
      </div>}
      {secondsUntilRequest > 0 && activeJob.status !== 'completed' && <small className="platform-job-countdown">Próxima petición en {secondsUntilRequest} s</small>}
      {activeJob.status === 'failed' && <div className="platform-error" role="alert">{activeJob.error || 'No se pudo completar el reporte.'}</div>}
      {activeJob.diagnostics && <small className="platform-job-diagnostics">Diagnóstico seguro: HTTP {activeJob.diagnostics.status}{activeJob.diagnostics.server ? ` · ${activeJob.diagnostics.server}` : ''}{activeJob.diagnostics.cfRay ? ` · CF-Ray ${activeJob.diagnostics.cfRay}` : ''}</small>}
      {jobError && <div className="platform-error" role="alert">{jobError}</div>}
      {jobError && activeJob.status !== 'failed' && <button type="button" className="platform-job-button" onClick={resumeRunner}>Reanudar proceso</button>}
      {['estimating', 'running'].includes(activeJob.status) && jobMatchesCurrent && <button type="button" className="platform-job-button secondary" onClick={cancelSavedJob}>Cancelar reporte</button>}
      {!jobMatchesCurrent && <div className="platform-job-paused"><span>Este reporte guardado corresponde a {dateLabel(activeJob.from)} – {dateLabel(activeJob.to)}. Seleccioná ese mismo rango y cajas para reanudarlo.</span><button type="button" className="platform-job-button secondary" onClick={cancelSavedJob}>Descartar reporte</button></div>}
    </section>}
    {error && <div className="platform-error panel" role="alert">{error}</div>}
    {!restoringJob && !accountsLoading && !accountError && requestedPlatformIds.length > 0 && !loading && <button type="button" className="platform-job-button" onClick={startReport} disabled={starting}>
      {starting ? 'Preparando…' : report ? 'Actualizar estadísticas' : activeJob?.status === 'failed' ? 'Intentar nuevamente' : 'Consultar Ganamos'}
    </button>}
    {!loading && !error && hasTotalsMismatch && <div className="platform-reconciliation-warning panel" role="status">Los totales resumidos de Ganamos no coinciden con la suma de los movimientos diarios. Las tarjetas y el total del período usan el resumen; el detalle conserva las filas consultadas.</div>}
    {!accountsLoading && !accountError && !configuredPlatforms.length && <div className="platform-empty panel">No hay plataformas configuradas en las cajas seleccionadas.</div>}
    {!accountsLoading && !accountError && configuredPlatforms.length > 0 && !accounts.length && <div className="platform-empty panel">Todavía no hay cuentas de Ganamos configuradas. Agregalas en Configuración → Control de fichas.</div>}
    {!loading && !error && missingPlatforms.length > 0 && <div className="platform-empty panel">Sin cuenta Ganamos: {missingPlatforms.map(platform => platform.nombre).join(', ')}. Configurala en Configuración → Control de fichas para incluirla.</div>}
    {!loading && !error && report && configuredReports.length > 0 && <>
      {boxSummaries.map(({ box, reports: boxReports, current, previous }) => {
        const boxColor = box.colores?.hex || fallbackColor
        return <section className="platform-box-section" key={box.id} style={{ '--platform-color': boxColor }}>
          <header className="platform-box-heading"><h3><i />{box.nombre}</h3><span>{boxReports.length} cuenta(s) Ganamos</span></header>
          <div className="platform-cards-grid">
            {viewMode === 'platforms' && boxReports.map(({ platform, item }) => {
              const platformCurrent = summarizeTotals(item.totals, null, dayCount)
              const platformPrevious = summarizeTotals(item.previousTotals, null, dayCount)
              return <SummaryCard key={platform.id} title={platform.nombre} subtitle={`En ${box.nombre} · Ganamos`} color={platform.colorHex} current={platformCurrent} previous={platformPrevious} />
            })}
            <SummaryCard title={`Total ${box.nombre}`} subtitle="Suma de cuentas Ganamos de esta caja" color={boxColor} current={current} previous={previous} overall />
          </div>
        </section>
      })}

      <SummaryCard title="Total general Ganamos" subtitle="Todas las cajas y cuentas seleccionadas" color="#d2a7ff" current={currentTotals} previous={previousSummary} overall />

      <section className="panel platform-daily-panel">
        <header className="platform-daily-head"><div><h3>{resolution === 'day' ? 'Detalle diario' : 'Detalle por hora'}</h3><span>Movimientos agregados en Caja · importes y cantidades de Ganamos · zona horaria GMT+0</span></div><span className="platform-table-period">{resolution === 'day' ? `${dayCount} días` : '24 horas'}</span></header>
        <div className="platform-table-scroll"><table className="platform-daily-table">
          <thead><tr><th>{resolution === 'day' ? 'Fecha GMT+0' : 'Hora GMT+0'}</th><th>Depósitos <small>importe · ops.</small></th><th>Retiros <small>importe · ops.</small></th><th>Neto</th><th>Bonos Ganamos</th><th>Bonos Caja</th><th>Diferencia bonos</th><th>Margen</th></tr></thead>
          <tbody>{resolution === 'day' ? currentDaily.map(row => {
            const margin = row.deposits ? (row.deposits - row.withdrawals) / row.deposits * 100 : 0
            const difference = row.platformBonuses - row.boxBonuses
            return <tr key={row.date}><th>{dateLabel(row.date, { weekday: 'short', day: '2-digit', month: 'short' })}</th><td><strong>{currency.format(row.deposits)}</strong><small>{integer.format(row.depositCount)} ops.</small></td><td><strong>{currency.format(row.withdrawals)}</strong><small>{integer.format(row.withdrawalCount)} ops.</small></td><td className={row.deposits < row.withdrawals ? 'negative' : 'positive'}>{currency.format(row.deposits - row.withdrawals)}</td><td><strong>{currency.format(row.platformBonuses)}</strong><small>{integer.format(row.bonusCount)} bonos</small></td><td><strong>{currency.format(row.boxBonuses)}</strong><small>{integer.format(row.boxBonusCount)} bonos</small></td><td className={difference === 0 ? 'positive' : 'negative'}>{currency.format(difference)}</td><td>{margin.toFixed(1)}%</td></tr>
          }) : hourRows.map(row => {
            const difference = row.platformBonuses - row.boxBonuses
            return <tr key={row.hour}><th>{String(row.hour).padStart(2, '0')}:00</th><td><strong>{currency.format(row.deposits)}</strong><small>{integer.format(row.depositCount)} ops.</small></td><td><strong>{currency.format(row.withdrawals)}</strong><small>{integer.format(row.withdrawalCount)} ops.</small></td><td className={row.net < 0 ? 'negative' : 'positive'}>{currency.format(row.net)}</td><td><strong>{currency.format(row.platformBonuses)}</strong><small>{integer.format(row.bonusCount)} bonos</small></td><td><strong>{currency.format(row.boxBonuses)}</strong><small>{integer.format(row.boxBonusCount)} bonos</small></td><td className={difference === 0 ? 'positive' : 'negative'}>{currency.format(difference)}</td><td>{row.deposits ? (row.net / row.deposits * 100).toFixed(1) : '0.0'}%</td></tr>
          })}</tbody>
          <tfoot><tr><th>Total período</th><td><strong>{currency.format(currentTotals.deposits)}</strong><small>{integer.format(currentTotals.depositCount)} ops.</small></td><td><strong>{currency.format(currentTotals.withdrawals)}</strong><small>{integer.format(currentTotals.withdrawalCount)} ops.</small></td><td className={currentTotals.net < 0 ? 'negative' : 'positive'}>{currency.format(currentTotals.net)}</td><td><strong>{currency.format(currentTotals.platformBonuses)}</strong><small>{integer.format(currentTotals.bonusCount)} bonos</small></td><td><strong>{currency.format(currentTotals.boxBonuses)}</strong><small>{integer.format(currentTotals.boxBonusCount)} bonos</small></td><td className={currentTotals.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(currentTotals.bonusDifference)}</td><td>{currentTotals.netRate.toFixed(1)}%</td></tr></tfoot>
        </table></div>
        {resolution === 'hour' && <div className="platform-hour-chart" aria-label="Gráfico de actividad por hora">{hourRows.map(row => <div key={row.hour} title={`${String(row.hour).padStart(2, '0')}:00 GMT+0 · depósitos ${currency.format(row.deposits)} · retiros ${currency.format(row.withdrawals)}`}><i style={{ height: `${Math.max(3, row.deposits / maxHour * 48)}px` }} /><i className="withdrawals" style={{ height: `${Math.max(3, row.withdrawals / maxHour * 48)}px` }} /><small>{row.hour % 3 === 0 ? String(row.hour).padStart(2, '0') : ''}</small></div>)}</div>}
      </section>
    </>}
  </section>
}

export default PlatformStatistics
