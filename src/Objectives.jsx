import React, { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import {
  archiveObjectiveSeries,
  archiveObjectiveType,
  loadObjectiveProgress,
  reorderObjectiveSeries,
  saveObjectiveSeries,
  saveObjectiveType,
} from './lib/data'

const currency = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
})

const sourcePlatforms = [
  { id: 1, name: 'Ganamos' },
  { id: 2, name: 'MultiPanel' },
  { id: 0, name: 'Sin clasificar' },
]

const objectiveTimeZone = 'America/Argentina/Buenos_Aires'

const todayKey = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: objectiveTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function localDayProgress() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: objectiveTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(part => [part.type, Number(part.value)]))
  return ((values.hour || 0) * 60 + (values.minute || 0)) / 1440
}

function dateRangeLength(start, end) {
  const startDate = new Date(`${start}T00:00:00Z`)
  const endDate = new Date(`${end}T00:00:00Z`)
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) return 0
  return Math.floor((endDate - startDate) / 86400000) + 1
}

function daysBetween(start, end) {
  const count = dateRangeLength(start, end)
  if (!count || count > 3660) return []
  const startDate = new Date(`${start}T00:00:00Z`)
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(startDate)
    date.setUTCDate(date.getUTCDate() + index)
    return date.toISOString().slice(0, 10)
  })
}

function groupDaysByCalendarMonth(days) {
  const months = new Map()
  days.forEach(day => {
    const date = new Date(`${day.date}T00:00:00Z`)
    const monthKey = day.date.slice(0, 7)
    if (!months.has(monthKey)) {
      const label = new Intl.DateTimeFormat('es-AR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date)
      months.set(monthKey, {
        key: monthKey,
        label: `${label.charAt(0).toLocaleUpperCase('es-AR')}${label.slice(1)}`,
        offset: (date.getUTCDay() + 6) % 7,
        days: [],
      })
    }
    months.get(monthKey).days.push(day)
  })
  return [...months.values()]
}

function normalizePercentages(rows, getGroup = () => 'all') {
  const indexesByGroup = new Map()
  rows.forEach((row, index) => {
    const group = getGroup(row)
    indexesByGroup.set(group, [...(indexesByGroup.get(group) || []), index])
  })
  const normalized = rows.map(row => ({ ...row, porcentaje: 0 }))
  indexesByGroup.forEach(indexes => {
    const weights = indexes.map(index => Math.max(0, Number(rows[index].porcentaje) || 0))
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    if (!total) return
    let allocated = 0
    indexes.forEach((index, position) => {
      const points = position === indexes.length - 1
        ? 1000000 - allocated
        : Math.round(weights[position] * 1000000 / total)
      allocated += points
      normalized[index].porcentaje = points / 10000
    })
  })
  return normalized
}

function objectiveSeriesToDraft(series, configuration) {
  const start = series.fecha_inicio
  const end = series.fecha_fin
  const dates = daysBetween(start, end)
  return {
    id: series.id,
    name: series.nombre,
    typeId: String(series.tipo_objetivo_id),
    target: String(series.objetivo),
    start,
    end,
    recurrence: series.recurrencia || 'ninguna',
    recurrenceDays: String(series.recurrencia_dias || Math.max(1, dates.length)),
    includeBonus: Boolean(series.incluir_bono),
    parentId: series.padre_id == null ? '' : String(series.padre_id),
    childContributes: Boolean(series.hijo_aporta_padre),
    allocations: (configuration.allocations || [])
      .filter(item => String(item.serie_id) === String(series.id))
      .map(item => ({ caja_id: item.caja_id == null ? '' : String(item.caja_id), plataforma_origen: Number(item.plataforma_origen), porcentaje: String(item.porcentaje) })),
    turns: (configuration.turns || [])
      .filter(item => String(item.serie_id) === String(series.id))
      .map(item => ({ caja_id: String(item.caja_id), tipo_turno_id: String(item.tipo_turno_id), porcentaje: String(item.porcentaje) })),
    days: dates.map((date, index) => {
      const match = (configuration.days || []).find(item => String(item.serie_id) === String(series.id) && Number(item.dia_indice) === index)
      return { date, day_index: index, porcentaje: String(match?.porcentaje ?? 0) }
    }),
  }
}

function emptySeriesDraft(boxes, shiftTypes, defaultBoxId) {
  const start = todayKey()
  const monthEndDate = new Date(`${start.slice(0, 7)}-01T12:00:00`)
  monthEndDate.setMonth(monthEndDate.getMonth() + 1, 0)
  const end = `${monthEndDate.getFullYear()}-${String(monthEndDate.getMonth() + 1).padStart(2, '0')}-${String(monthEndDate.getDate()).padStart(2, '0')}`
  const selectedBox = boxes.find(box => String(box.id) === String(defaultBoxId)) || boxes[0]
  const selectedTypes = selectedBox
    ? shiftTypes.filter(type => String(type.caja_id) === String(selectedBox.id))
    : []
  return {
    id: null,
    name: '',
    typeId: '',
    target: '',
    start: `${start.slice(0, 7)}-01`,
    end,
    recurrence: 'ninguna',
    recurrenceDays: '30',
    includeBonus: false,
    parentId: '',
    childContributes: false,
    allocations: selectedBox ? [{ caja_id: String(selectedBox.id), plataforma_origen: -1, porcentaje: '100' }] : [],
    turns: selectedTypes.map((type, index) => ({
      caja_id: String(type.caja_id),
      tipo_turno_id: String(type.id),
      porcentaje: String(Math.round(100 / Math.max(1, selectedTypes.length))),
    })),
    days: daysBetween(`${start.slice(0, 7)}-01`, end).map((date, index, all) => ({
      date,
      day_index: index,
      porcentaje: String(Math.round(10000 / all.length) / 100),
    })),
  }
}

function parseDayWeights(draft) {
  const dates = daysBetween(draft.start, draft.end)
  const raw = dates.map((date, index) => {
    const current = draft.days.find(day => Number(day.day_index) === index)
    return { dia_indice: index, porcentaje: Math.max(0, Number(current?.porcentaje) || 0) }
  })
  return normalizePercentages(raw)
}

function splitByBox(rows, getBox) {
  return normalizePercentages(rows, row => String(getBox(row)))
}

function displayPercent(value) {
  return `${Math.round(value * 10) / 10}%`
}

function barColor(goal, actual) {
  const exceeded = goal.es_maximo && actual > goal.objetivo_final
  const achieved = !goal.es_maximo && Number(goal.objetivo_final) > 0 && actual >= goal.objetivo_final
  return exceeded ? goal.color_exceso || '#ff626c'
    : achieved ? goal.color_cumplido || '#69d99a'
      : 'var(--accent)'
}

function ProgressBar({ goal, actual, target, marker, label }) {
  const safeTarget = Math.max(0, Number(target) || 0)
  const actualValue = Number(actual) || 0
  const fillActual = Math.max(0, actualValue)
  const percent = safeTarget ? actualValue / safeTarget * 100 : 0
  const fill = Math.min(100, Math.max(0, safeTarget ? fillActual / safeTarget * 100 : 0))
  const color = barColor(goal, actualValue)
  const markerValue = marker == null ? 0 : safeTarget * marker / 100
  return <div className="objective-progress-row">
    <div className="objective-progress-label"><span>{label}</span><strong>{displayPercent(percent)}</strong></div>
    <div className="objective-progress-track" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax={Math.max(safeTarget, fillActual)} aria-valuenow={fillActual}>
      <span className="objective-progress-fill" style={{ width: `${fill}%`, '--objective-progress-color': color }} />
      {marker != null && marker < 100 && <span
        className={`objective-progress-marker${marker <= 8 ? ' is-edge-start' : marker >= 92 ? ' is-edge-end' : ''}`}
        style={{ left: `${Math.min(100, Math.max(0, marker))}%` }}
        tabIndex="0"
        aria-label={`Ritmo esperado: ${displayPercent(marker)}, ${currency.format(markerValue)}`}
      >
        <span className="objective-progress-tooltip">{displayPercent(marker)} · {currency.format(markerValue)}</span>
      </span>}
    </div>
    <small>{currency.format(actualValue)} <span>/</span> {currency.format(safeTarget)}{percent > 100 ? ` · ${currency.format(actualValue - safeTarget)} sobre la meta` : ''}</small>
  </div>
}

function dayExpectedMarker(start, end, allocations) {
  const dates = daysBetween(start, end)
  if (!dates.length) return 0
  const today = todayKey()
  const index = dates.indexOf(today)
  if (index < 0) return today < start ? 0 : 100
  const weights = dates.map(date => {
    const allocation = allocations.find(item => item.fecha === date)
    return allocation ? Math.max(0, Number(allocation.porcentaje) || 0) : 100 / dates.length
  })
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  if (!total) return 0
  const elapsedToday = localDayProgress()
  const elapsedWeight = weights.slice(0, index).reduce((sum, weight) => sum + weight, 0) + weights[index] * elapsedToday
  return Math.min(100, Math.max(0, elapsedWeight / total * 100))
}

function allocationTargetPercent(rows, boxId) {
  if (!rows.length) return 100
  return rows.reduce((sum, row) => {
    const appliesToBox = row.caja_id == null || String(row.caja_id) === String(boxId)
    return sum + (appliesToBox ? Number(row.porcentaje) || 0 : 0)
  }, 0)
}

function turnTargetPercent(rows, boxId, typeId) {
  if (!rows.length) return 100
  return Number(rows.find(row => String(row.caja_id) === String(boxId) && String(row.tipo_turno_id) === String(typeId))?.porcentaje || 0)
}

function shiftCompletionPercent(rows, boxId, typeId, allTypes) {
  const own = rows.filter(row => String(row.caja_id) === String(boxId))
  if (!own.length) return null
  const ordered = [...allTypes].sort((left, right) => {
    const rank = name => /noche|night/i.test(name) ? 0 : /mañana|manana|morning/i.test(name) ? 1 : /tarde|afternoon/i.test(name) ? 2 : 3
    return rank(left.nombre) - rank(right.nombre) || left.nombre.localeCompare(right.nombre)
  })
  let expected = 0
  for (const type of ordered) {
    const allocation = own.find(row => String(row.tipo_turno_id) === String(type.id))
    expected += Number(allocation?.porcentaje || 0)
    if (String(type.id) === String(typeId)) break
  }
  return expected >= 100 ? null : Math.max(0, expected)
}

export function ObjectiveStrip({ open, onToggle, configuration, shift, boxId, shiftTypes, activityKey }) {
  const [progress, setProgress] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [clockTick, setClockTick] = useState(Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const activeInstances = useMemo(() => {
    const today = todayKey()
    const orderedSeries = (configuration?.series || [])
      .filter(series => series.activa)
      .sort((left, right) => Number(left.orden || 0) - Number(right.orden || 0) || Number(left.id) - Number(right.id))
    const seriesOrder = new Map(orderedSeries.map((series, index) => [String(series.id), index]))
    return (configuration?.instances || []).filter(instance =>
      seriesOrder.has(String(instance.serie_id))
      && instance.fecha_inicio <= today
      && instance.fecha_fin >= today,
    ).sort((left, right) => seriesOrder.get(String(left.serie_id)) - seriesOrder.get(String(right.serie_id)))
  }, [configuration, clockTick])
  const activeInstanceIds = activeInstances.map(instance => String(instance.id)).join(',')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      try {
        const entries = await Promise.all(activeInstances.map(async instance => [
          instance.id,
          await loadObjectiveProgress(instance.id),
        ]))
        if (!cancelled) {
          setProgress(Object.fromEntries(entries))
          setError('')
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError.message || 'No se pudieron calcular los objetivos')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    if (activeInstances.length) load()
    else {
      setProgress({})
      setError('')
      setLoading(false)
    }
    return () => { cancelled = true }
  }, [activeInstanceIds, activityKey, configuration])

  const goals = activeInstances.map(instance => {
    const series = configuration.series.find(item => String(item.id) === String(instance.serie_id))
    const type = series?.tipos_objetivo || configuration.types.find(item => String(item.id) === String(instance.tipo_objetivo_id))
    const rows = progress[instance.id] || []
    const allocations = configuration.instanceAllocations.filter(item => String(item.objetivo_id) === String(instance.id))
    const turnAllocations = configuration.instanceTurns.filter(item => String(item.objetivo_id) === String(instance.id))
    const dayAllocations = configuration.instanceDays.filter(item => String(item.objetivo_id) === String(instance.id))
    const total = rows.reduce((sum, row) => sum + Number(row.actual || 0), 0)
    const date = todayKey()
    const todayActual = rows
      .filter(row => row.fecha === date && String(row.caja_id) === String(boxId))
      .reduce((sum, row) => sum + Number(row.actual || 0), 0)
    const shiftTypeId = shift?.dias_turno?.tipo_turno_id
    const shiftActual = rows
      .filter(row => row.fecha === date
        && String(row.caja_id) === String(boxId)
        && String(row.tipo_turno_id) === String(shiftTypeId))
      .reduce((sum, row) => sum + Number(row.actual || 0), 0)
    const explicitDay = dayAllocations.find(item => item.fecha === date)
    const dayPercent = explicitDay
      ? Number(explicitDay.porcentaje)
      : 100 / Math.max(1, daysBetween(instance.fecha_inicio, instance.fecha_fin).length)
    const scopePercent = allocationTargetPercent(allocations, boxId)
    const dailyTarget = Number(instance.objetivo_final || 0) * dayPercent / 100 * scopePercent / 100
    const turnPercent = turnTargetPercent(turnAllocations, boxId, shiftTypeId)
    const turnTarget = dailyTarget * turnPercent / 100
    const typesForBox = shiftTypes.filter(item => String(item.caja_id) === String(boxId))
    const turnMarker = shiftCompletionPercent(turnAllocations, boxId, shiftTypeId, typesForBox)
    return {
      instance,
      series,
      type,
      rows,
      total,
      todayActual,
      shiftActual,
      dailyTarget,
      turnTarget,
      turnMarker,
      target: Number(instance.objetivo_final || 0),
      seriesDays: dayAllocations,
    }
  })

  const compact = goals.slice(0, 2)
  return <section className={`goal-strip ${open ? 'expanded' : ''}`}>
    <div className="goal-strip-head">
      <strong>Objetivos</strong>
      <div className="goal-summary">
        {loading ? <small className="muted-copy">Calculando objetivos…</small> : error ? <small className="objective-error" role="alert">{error}</small> : compact.length ? compact.map(goal => {
          const pct = goal.turnTarget ? Math.min(100, Math.max(0, goal.shiftActual / goal.turnTarget * 100)) : 0
          const color = barColor({ ...goal.type, objetivo_final: goal.turnTarget }, goal.shiftActual)
          return <span key={goal.instance.id}>
            {goal.series?.nombre || goal.instance.nombre} · turno
            <b>{displayPercent(goal.turnTarget ? goal.shiftActual / goal.turnTarget * 100 : 0)}</b>
            <i><em style={{ width: `${pct}%`, '--objective-progress-color': color }} /></i>
            <small>{currency.format(goal.shiftActual)} / {currency.format(goal.turnTarget)}</small>
          </span>
        }) : <small className="muted-copy">{error || 'Sin objetivos activos para este período'}</small>}
      </div>
      <button className="icon-button" onClick={onToggle} aria-label="Mostrar objetivos">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
    </div>
    {open && <div className="objective-strip-details">
      {error && <p className="objective-error" role="alert">{error}</p>}
      {error ? <p className="objective-empty">No se pudo cargar el avance.</p> : loading ? <p className="objective-empty">Calculando el avance del período…</p> : goals.length ? goals.map(goal => <article className="objective-strip-card" key={goal.instance.id}>
        <div className="objective-strip-title"><Target size={15} /><strong>{goal.series?.nombre || goal.instance.nombre}</strong><span>{goal.type?.nombre || 'Objetivo'} · {goal.instance.fecha_inicio} — {goal.instance.fecha_fin}</span></div>
        <ProgressBar goal={{ ...goal.type, objetivo_final: goal.target }} actual={goal.total} target={goal.target} marker={dayExpectedMarker(goal.instance.fecha_inicio, goal.instance.fecha_fin, goal.seriesDays)} label="Período" />
        <div className="objective-strip-subrows">
          <ProgressBar goal={{ ...goal.type, objetivo_final: goal.dailyTarget }} actual={goal.todayActual} target={goal.dailyTarget} marker={goal.turnMarker} label="Hoy · caja actual" />
          <ProgressBar goal={{ ...goal.type, objetivo_final: goal.turnTarget }} actual={goal.shiftActual} target={goal.turnTarget} label="Turno actual" />
        </div>
      </article>) : <p className="objective-empty">{error ? 'No se pudo cargar el avance.' : 'No hay objetivos activos en este período.'}</p>}
    </div>}
  </section>
}

export function ObjectiveStatistics({ configuration, boxes, shiftTypes }) {
  const series = configuration?.series || []
  const instances = configuration?.instances || []
  const [seriesId, setSeriesId] = useState('')
  const [instanceId, setInstanceId] = useState('')
  const [boxFilter, setBoxFilter] = useState('')
  const [platformFilter, setPlatformFilter] = useState('all')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const selectedSeries = series.find(item => String(item.id) === String(seriesId))
  const seriesInstances = instances
    .filter(item => String(item.serie_id) === String(seriesId))
    .sort((left, right) => right.fecha_inicio.localeCompare(left.fecha_inicio))
  const selectedInstance = seriesInstances.find(item => String(item.id) === String(instanceId))

  useEffect(() => {
    if (series.length && !series.some(item => String(item.id) === String(seriesId))) {
      setSeriesId(String(series[0].id))
      return
    }
    if (!series.length) setSeriesId('')
  }, [series, seriesId])

  useEffect(() => {
    if (!seriesInstances.length) {
      setInstanceId('')
      return
    }
    if (!seriesInstances.some(item => String(item.id) === String(instanceId))) {
      setInstanceId(String(seriesInstances[0].id))
    }
  }, [seriesInstances, instanceId])

  useEffect(() => {
    let cancelled = false
    if (!selectedInstance) {
      setRows(null)
      setError('')
      return () => { cancelled = true }
    }
    setRows(null)
    setError('')
    loadObjectiveProgress(selectedInstance.id)
      .then(result => { if (!cancelled) setRows(result) })
      .catch(reason => { if (!cancelled) setError(reason.message || 'No se pudo cargar el historial del objetivo') })
    return () => { cancelled = true }
  }, [selectedInstance?.id])

  const filteredRows = (rows || []).filter(row =>
    (!boxFilter || String(row.caja_id) === String(boxFilter))
    && (platformFilter === 'all' || Number(row.plataforma_origen) === Number(platformFilter)),
  )
  const total = filteredRows.reduce((sum, row) => sum + Number(row.actual || 0), 0)
  const instanceAllocations = configuration.instanceAllocations.filter(item => String(item.objetivo_id) === String(selectedInstance?.id))
  const filteredTargetShare = (() => {
    if (!boxFilter && platformFilter === 'all') return 100
    if (!instanceAllocations.length) return null
    const hasBoxAllocation = instanceAllocations.some(item => item.caja_id != null)
    const hasPlatformAllocation = instanceAllocations.some(item => Number(item.plataforma_origen) !== -1)
    if (boxFilter && !hasBoxAllocation) return null
    if (platformFilter !== 'all' && !hasPlatformAllocation) return null
    return instanceAllocations.reduce((sum, item) => {
      const matchesBox = !boxFilter || String(item.caja_id) === String(boxFilter)
      const matchesPlatform = platformFilter === 'all' || Number(item.plataforma_origen) === Number(platformFilter)
      return matchesBox && matchesPlatform ? sum + Number(item.porcentaje || 0) : sum
    }, 0)
  })()
  const target = selectedInstance && filteredTargetShare != null
    ? Number(selectedInstance.objetivo_final || 0) * filteredTargetShare / 100
    : null
  const percent = target == null ? null : target ? total / target * 100 : 0
  const dailyTotals = new Map()
  const shiftTotals = new Map()
  filteredRows.forEach(row => {
    dailyTotals.set(row.fecha, (dailyTotals.get(row.fecha) || 0) + Number(row.actual || 0))
    const shiftName = shiftTypes.find(type => String(type.id) === String(row.tipo_turno_id))?.nombre || 'Sin turno'
    const key = `${row.fecha}-${shiftName}`
    shiftTotals.set(key, { date: row.fecha, name: shiftName, actual: (shiftTotals.get(key)?.actual || 0) + Number(row.actual || 0) })
  })
  const dates = selectedInstance ? daysBetween(selectedInstance.fecha_inicio, selectedInstance.fecha_fin) : []

  return <section className="objective-statistics">
    <header className="objective-statistics-header">
      <div><h2>Historial de objetivos</h2><p>Los resultados se recalculan con los datos operativos actuales.</p></div>
      <div className="objective-statistics-filters">
        <label><span>Objetivo</span><select value={seriesId} onChange={event => setSeriesId(event.target.value)}>
          <option value="">Seleccionar</option>{series.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
        </select></label>
        <label><span>Período</span><select value={instanceId} onChange={event => setInstanceId(event.target.value)} disabled={!seriesInstances.length}>
          {seriesInstances.map(item => <option key={item.id} value={item.id}>{item.fecha_inicio} — {item.fecha_fin}</option>)}
        </select></label>
        <label><span>Caja</span><select value={boxFilter} onChange={event => setBoxFilter(event.target.value)}>
          <option value="">Todas</option>{boxes.map(box => <option key={box.id} value={box.id}>{box.nombre}</option>)}
        </select></label>
        <label><span>Plataforma</span><select value={platformFilter} onChange={event => setPlatformFilter(event.target.value)}>
          <option value="all">Todas</option><option value="1">Ganamos</option><option value="2">MultiPanel</option><option value="0">Sin clasificar</option>
        </select></label>
      </div>
    </header>
    {error && <div className="objective-error" role="alert">{error}</div>}
    {!series.length && <p className="objective-empty">Todavía no hay objetivos para consultar.</p>}
    {series.length > 0 && !seriesInstances.length && <p className="objective-empty">La serie seleccionada todavía no tiene períodos.</p>}
    {selectedInstance && !rows && !error && <p className="objective-empty">Calculando período…</p>}
    {selectedInstance && rows && <div className="objective-history-results">
      <div className="objective-history-summary">
        <div><span>{selectedSeries?.nombre || selectedInstance.nombre}</span><strong>{currency.format(total)}</strong><small>Resultado calculado</small></div>
        <div><span>Meta del alcance</span><strong>{target == null ? 'No distribuida' : currency.format(target)}</strong><small>{target == null ? 'Configurá porcentajes por caja/plataforma para comparar este filtro' : selectedSeries?.tipos_objetivo?.nombre || 'Objetivo'}</small></div>
        <div><span>Avance</span><strong>{percent == null ? '—' : displayPercent(percent)}</strong><small>{selectedSeries?.tipos_objetivo?.es_maximo ? 'del límite máximo' : 'de la meta mínima'}</small></div>
      </div>
      <section className="objective-history-table-wrap">
        <h3>Resultado por día</h3>
        <div className="objective-history-table-scroll"><table>
          <thead><tr><th>Fecha</th><th>Resultado</th></tr></thead>
          <tbody>{dates.map(date => <tr key={date}><th>{date}</th><td>{currency.format(dailyTotals.get(date) || 0)}</td></tr>)}</tbody>
        </table></div>
      </section>
      <section className="objective-history-table-wrap">
        <h3>Resultado por día y turno</h3>
        <div className="objective-history-table-scroll"><table>
          <thead><tr><th>Fecha</th><th>Turno</th><th>Resultado</th></tr></thead>
          <tbody>{[...shiftTotals.values()].sort((left, right) => left.date.localeCompare(right.date) || left.name.localeCompare(right.name, 'es')).map(row => <tr key={`${row.date}-${row.name}`}><th>{row.date}</th><td>{row.name}</td><td>{currency.format(row.actual)}</td></tr>)}
            {!shiftTotals.size && <tr><td colSpan="3">No hay movimientos para este filtro.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </div>}
  </section>
}

export function ObjectiveSettings({ configuration, boxes, shiftTypes, defaultBoxId, setToast, onSaved }) {
  const [seriesDraft, setSeriesDraft] = useState(() => emptySeriesDraft(boxes, shiftTypes, defaultBoxId))
  const [typeDraft, setTypeDraft] = useState({
    id: null,
    name: '',
    metric: 'bonos_netos',
    isMaximum: true,
    successColor: '#72d7ca',
    excessColor: '#ff626c',
  })
  const [saving, setSaving] = useState(false)
  const [typeSaving, setTypeSaving] = useState(false)
  const [typeFormOpen, setTypeFormOpen] = useState(false)
  const [seriesFormOpen, setSeriesFormOpen] = useState(false)
  const activeTypes = (configuration?.types || []).filter(type => type.activo)
  const activeTypesForBoxes = shiftTypes.filter(type => !seriesDraft.allocations.length || seriesDraft.allocations.some(row => row.caja_id === '' || String(row.caja_id) === String(type.caja_id)))
  const selectedBoxIds = [...new Set(seriesDraft.allocations.map(row => row.caja_id).filter(Boolean))]
  const orderedSeries = [...(configuration?.series || [])].sort((left, right) =>
    Number(right.activa) - Number(left.activa)
      || Number(left.orden || 0) - Number(right.orden || 0)
      || Number(left.id) - Number(right.id),
  )
  const activeSeries = orderedSeries.filter(series => series.activa)

  useEffect(() => {
    if (!seriesDraft.id && !seriesDraft.typeId && activeTypes.length) {
      setSeriesDraft(current => ({ ...current, typeId: String(activeTypes[0].id) }))
    }
  }, [activeTypes, seriesDraft.id, seriesDraft.typeId])

  const updateDates = (start, end) => {
    const dates = daysBetween(start, end)
    const previous = new Map(seriesDraft.days.map(day => [Number(day.day_index), day.porcentaje]))
    const fallback = dates.length ? String(Math.round(10000 / dates.length) / 100) : '0'
    setSeriesDraft(current => ({
      ...current,
      start,
      end,
      days: dates.map((date, index) => ({
        date,
        day_index: index,
        porcentaje: previous.get(index) ?? fallback,
      })),
    }))
  }

  const toggleBox = (boxId, checked) => {
    const id = String(boxId)
    const nextBoxes = new Set(selectedBoxIds)
    if (checked) nextBoxes.add(id)
    else nextBoxes.delete(id)
    const origins = [...new Set(seriesDraft.allocations.map(row => Number(row.plataforma_origen)))]
    const activeOrigins = origins.length ? origins : [-1]
    const nextAllocations = [...nextBoxes].flatMap(box => activeOrigins.map(origin => ({
      caja_id: box,
      plataforma_origen: origin,
      porcentaje: '1',
    })))
    setSeriesDraft(current => ({
      ...current,
      allocations: nextAllocations.map(row => ({
        ...row,
        porcentaje: String(100 / Math.max(1, nextAllocations.length)),
      })),
    }))
  }

  const togglePlatform = (platformId, checked) => {
    const nextOrigins = new Set(seriesDraft.allocations.map(row => Number(row.plataforma_origen)).filter(id => id !== -1))
    if (checked) nextOrigins.add(Number(platformId))
    else nextOrigins.delete(Number(platformId))
    const boxesForAllocation = selectedBoxIds.length ? selectedBoxIds : ['']
    const originsForAllocation = nextOrigins.size ? [...nextOrigins] : [-1]
    const rows = boxesForAllocation.flatMap(box => originsForAllocation.map(origin => ({
      caja_id: box,
      plataforma_origen: origin,
      porcentaje: '1',
    })))
    setSeriesDraft(current => ({
      ...current,
      allocations: rows.map(row => ({ ...row, porcentaje: String(100 / Math.max(1, rows.length)) })),
    }))
  }

  const saveSeries = async event => {
    event.preventDefault()
    if (!seriesDraft.name.trim()) {
      setToast('Ingresá un nombre para el objetivo')
      return
    }
    const amount = Number(seriesDraft.target)
    if (!Number.isFinite(amount) || amount <= 0) {
      setToast('Ingresá una meta válida')
      return
    }
    const rangeLength = dateRangeLength(seriesDraft.start, seriesDraft.end)
    if (rangeLength > 3660) {
      setToast('El período no puede superar los 10 años')
      return
    }
    if (!rangeLength) {
      setToast('El rango de fechas del objetivo no es válido')
      return
    }
    if (!seriesDraft.typeId) {
      setToast('Elegí el tipo de objetivo')
      return
    }
    const allocations = normalizePercentages(seriesDraft.allocations.map(row => ({
      caja_id: row.caja_id || null,
      plataforma_origen: Number(row.plataforma_origen),
      porcentaje: Number(row.porcentaje) || 0,
    })))
    const turns = splitByBox(seriesDraft.turns.map(row => ({
      caja_id: Number(row.caja_id),
      tipo_turno_id: Number(row.tipo_turno_id),
      porcentaje: Number(row.porcentaje) || 0,
    })), row => row.caja_id)
    const days = parseDayWeights(seriesDraft)
    setSaving(true)
    try {
      await saveObjectiveSeries({
        id: seriesDraft.id,
        config: {
          nombre: seriesDraft.name.trim(),
          tipo_objetivo_id: Number(seriesDraft.typeId),
          objetivo: amount,
          fecha_inicio: seriesDraft.start,
          fecha_fin: seriesDraft.end,
          zona_horaria: 'America/Argentina/Buenos_Aires',
          incluir_bono: Boolean(seriesDraft.includeBonus),
          recurrencia: seriesDraft.recurrence,
          recurrencia_dias: seriesDraft.recurrence === 'dias' ? Number(seriesDraft.recurrenceDays) : null,
          padre_id: seriesDraft.parentId || null,
          hijo_aporta_padre: Boolean(seriesDraft.childContributes),
        },
        allocations,
        turns,
        days,
      })
      setToast(seriesDraft.id ? 'Objetivo actualizado' : 'Objetivo creado')
      setSeriesFormOpen(false)
      setSeriesDraft(emptySeriesDraft(boxes, shiftTypes, defaultBoxId))
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el objetivo')
    } finally {
      setSaving(false)
    }
  }

  const saveType = async event => {
    event.preventDefault()
    if (typeDraft.id != null
      && (configuration?.series || []).some(series =>
        String(series.tipo_objetivo_id) === String(typeDraft.id)
        && series.tipos_objetivo?.metrica !== typeDraft.metric,
      )) {
      setToast('No se puede cambiar la métrica de un tipo usado por objetivos; creá otro tipo para conservar el historial')
      return
    }
    setTypeSaving(true)
    try {
      await saveObjectiveType({
        id: typeDraft.id,
        name: typeDraft.name,
        metric: typeDraft.metric,
        isMaximum: Boolean(typeDraft.isMaximum),
        successColor: typeDraft.successColor,
        excessColor: typeDraft.excessColor,
      })
      setToast(typeDraft.id ? 'Tipo de objetivo actualizado' : 'Tipo de objetivo creado')
      setTypeDraft({ id: null, name: '', metric: 'bonos_netos', isMaximum: true, successColor: '#72d7ca', excessColor: '#ff626c' })
      setTypeFormOpen(false)
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el tipo de objetivo')
    } finally {
      setTypeSaving(false)
    }
  }

  const editSeries = series => {
    setSeriesDraft(objectiveSeriesToDraft(series, configuration))
    setSeriesFormOpen(true)
  }

  const archiveSeries = async series => {
    if (!window.confirm(`¿Archivar "${series.nombre}"? Los períodos anteriores se conservarán.`)) return
    setSaving(true)
    try {
      await archiveObjectiveSeries(series.id)
      setToast('Objetivo archivado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo archivar el objetivo')
    } finally {
      setSaving(false)
    }
  }

  const moveSeries = async (series, offset) => {
    const currentIndex = activeSeries.findIndex(item => String(item.id) === String(series.id))
    const targetIndex = currentIndex + offset
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= activeSeries.length) return
    const reordered = [...activeSeries]
    const [moved] = reordered.splice(currentIndex, 1)
    reordered.splice(targetIndex, 0, moved)
    setSaving(true)
    try {
      await reorderObjectiveSeries(reordered.map(item => item.id))
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudieron reordenar los objetivos')
    } finally {
      setSaving(false)
    }
  }

  const archiveType = async type => {
    if (!window.confirm(`¿Desactivar el tipo "${type.nombre}"? Los objetivos existentes conservarán su historial.`)) return
    setTypeSaving(true)
    try {
      await archiveObjectiveType(type.id)
      setToast('Tipo de objetivo desactivado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo desactivar el tipo')
    } finally {
      setTypeSaving(false)
    }
  }

  const editType = type => {
    setTypeDraft({
      id: type.id,
      name: type.nombre,
      metric: type.metrica,
      isMaximum: Boolean(type.es_maximo),
      successColor: type.color_cumplido || '#72d7ca',
      excessColor: type.color_exceso || '#ff626c',
    })
    setTypeFormOpen(true)
  }

  const currentType = activeTypes.find(type => String(type.id) === String(seriesDraft.typeId))
  const calendarMonths = groupDaysByCalendarMonth(seriesDraft.days)
  return <div className="objective-settings">
    <section className="config-card">
      <div className="config-list-head"><h3>Tipos de objetivo</h3><button type="button" className="config-add" onClick={() => setTypeFormOpen(value => !value)}><Plus size={14} /> Nuevo tipo</button></div>
      <p className="objective-help">Los tipos usan métricas disponibles; el sentido y los colores definen cómo se interpreta el cumplimiento.</p>
      <div className="objective-type-list">
        {activeTypes.map(type => <div className="objective-type-row" key={type.id}>
          <span className="objective-type-swatch" style={{ background: type.color_cumplido }} />
          <strong>{type.nombre}</strong>
          <small>{type.metrica === 'bonos_netos' ? 'Bonos netos' : 'Depósitos'} · {type.es_maximo ? 'límite máximo' : 'meta mínima'}</small>
          <button type="button" className="icon-button" onClick={() => editType(type)} disabled={typeSaving} title={`Editar ${type.nombre}`}><Pencil size={14} /></button>
          <button type="button" className="delete-button" onClick={() => archiveType(type)} disabled={typeSaving} title={`Desactivar ${type.nombre}`}><Trash2 size={14} /></button>
        </div>)}
        {!activeTypes.length && <p className="objective-empty">No hay tipos de objetivo configurados.</p>}
      </div>
      {typeFormOpen && <form className="objective-form" onSubmit={saveType}>
        <h4>{typeDraft.id ? 'Editar tipo de objetivo' : 'Nuevo tipo de objetivo'}</h4>
        <label><span>Nombre</span><input value={typeDraft.name} onChange={event => setTypeDraft(current => ({ ...current, name: event.target.value }))} required maxLength={100} /></label>
        <label><span>Métrica</span><select value={typeDraft.metric} onChange={event => setTypeDraft(current => ({ ...current, metric: event.target.value, isMaximum: event.target.value === 'bonos_netos' }))}>
          <option value="bonos_netos">Bonos netos</option><option value="depositos">Depósitos</option>
        </select></label>
        <label><span>Éxito al</span><select value={typeDraft.isMaximum ? 'max' : 'min'} onChange={event => setTypeDraft(current => ({ ...current, isMaximum: event.target.value === 'max' }))}><option value="min">Alcanzar o superar la meta</option><option value="max">No superar el límite</option></select></label>
        <label><span>Color normal/cumplido</span><input type="color" value={typeDraft.successColor} onChange={event => setTypeDraft(current => ({ ...current, successColor: event.target.value }))} /></label>
        <label><span>Color exceso</span><input type="color" value={typeDraft.excessColor} onChange={event => setTypeDraft(current => ({ ...current, excessColor: event.target.value }))} /></label>
        <div className="objective-form-actions"><button type="button" className="ghost-button" onClick={() => { setTypeFormOpen(false); setTypeDraft({ id: null, name: '', metric: 'bonos_netos', isMaximum: true, successColor: '#72d7ca', excessColor: '#ff626c' }) }}>Cancelar</button><button className="close-button" disabled={typeSaving}>{typeSaving ? 'Guardando…' : 'Guardar tipo'} <Check size={14} /></button></div>
      </form>}
    </section>

    <section className="config-card">
      <div className="config-list-head"><h3>Objetivos</h3><button type="button" className="config-add" onClick={() => {
        setSeriesDraft(emptySeriesDraft(boxes, shiftTypes, defaultBoxId))
        setSeriesFormOpen(value => !value)
      }}><Plus size={14} /> Nuevo objetivo</button></div>
      <p className="objective-help">Las series generan períodos recurrentes; al archivarlas, los períodos históricos siguen disponibles y sus resultados se recalculan desde los bonos.</p>
      {orderedSeries.map(series => {
        const type = series.tipos_objetivo || configuration.types.find(item => String(item.id) === String(series.tipo_objetivo_id))
        const periods = (configuration.instances || []).filter(instance => String(instance.serie_id) === String(series.id))
        const activeIndex = activeSeries.findIndex(item => String(item.id) === String(series.id))
        return <div className={`objective-series-row${series.activa ? '' : ' is-archived'}`} key={series.id}>
          <div><strong>{series.nombre}</strong><small>{type?.nombre || 'Tipo'} · {series.fecha_inicio} — {series.fecha_fin} · {periods.length} período(s)</small></div>
          <div className="objective-series-actions">
            {series.activa && <button type="button" className="icon-button" title={`Subir ${series.nombre}`} aria-label={`Subir ${series.nombre}`} onClick={() => moveSeries(series, -1)} disabled={saving || activeIndex === 0}><ArrowUp size={14} /></button>}
            {series.activa && <button type="button" className="icon-button" title={`Bajar ${series.nombre}`} aria-label={`Bajar ${series.nombre}`} onClick={() => moveSeries(series, 1)} disabled={saving || activeIndex === activeSeries.length - 1}><ArrowDown size={14} /></button>}
            {series.activa && <button type="button" className="icon-button" title={`Editar ${series.nombre}`} onClick={() => editSeries(series)}><Pencil size={14} /></button>}
            {series.activa && <button type="button" className="delete-button" title={`Archivar ${series.nombre}`} onClick={() => archiveSeries(series)} disabled={saving}><Trash2 size={14} /></button>}
            {!series.activa && <small>Archivado</small>}
          </div>
        </div>
      })}
      {!(configuration?.series || []).length && <div className="objective-empty">Todavía no hay objetivos creados.</div>}
      {seriesFormOpen && <form className="objective-form objective-series-form" onSubmit={saveSeries}>
        <h4>{seriesDraft.id ? 'Editar objetivo' : 'Crear objetivo'}</h4>
        <div className="objective-form-grid">
          <label><span>Nombre</span><input value={seriesDraft.name} onChange={event => setSeriesDraft(current => ({ ...current, name: event.target.value }))} required maxLength={150} /></label>
          <label><span>Tipo de objetivo</span><select value={seriesDraft.typeId} onChange={event => setSeriesDraft(current => ({ ...current, typeId: event.target.value }))} required>
            <option value="">Seleccionar tipo</option>{activeTypes.map(type => <option key={type.id} value={type.id}>{type.nombre}</option>)}
          </select></label>
          <label><span>Meta ($)</span><input type="number" min="0.01" step="0.01" value={seriesDraft.target} onChange={event => setSeriesDraft(current => ({ ...current, target: event.target.value }))} required /></label>
          <label><span>Repetición</span><select value={seriesDraft.recurrence} onChange={event => setSeriesDraft(current => ({ ...current, recurrence: event.target.value }))}>
            <option value="ninguna">Sin repetición</option><option value="dias">Cada N días</option><option value="diaria">Diaria</option><option value="semanal">Semanal (lunes a domingo)</option><option value="mensual">Mensual (mes calendario)</option><option value="trimestral">Trimestral (calendario)</option>
          </select></label>
          {seriesDraft.recurrence === 'dias' && <label><span>Duración del ciclo (días)</span><input type="number" min="1" step="1" value={seriesDraft.recurrenceDays} onChange={event => setSeriesDraft(current => ({ ...current, recurrenceDays: event.target.value }))} required /></label>}
          <label><span>Fecha inicial</span><input type="date" value={seriesDraft.start} onChange={event => updateDates(event.target.value, seriesDraft.end)} required /></label>
          <label><span>Fecha final</span><input type="date" value={seriesDraft.end} onChange={event => updateDates(seriesDraft.start, event.target.value)} required /></label>
          {currentType?.metrica === 'depositos' && <label className="objective-checkbox"><input type="checkbox" checked={seriesDraft.includeBonus} onChange={event => setSeriesDraft(current => ({ ...current, includeBonus: event.target.checked }))} /><span>Sumar el bono otorgado al depósito</span></label>}
          <label><span>Objetivo padre (opcional)</span><select value={seriesDraft.parentId} onChange={event => setSeriesDraft(current => ({ ...current, parentId: event.target.value }))}>
            <option value="">Sin padre</option>{(configuration?.series || []).filter(item => String(item.id) !== String(seriesDraft.id)).map(item => <option value={item.id} key={item.id}>{item.nombre}</option>)}
          </select></label>
          {seriesDraft.parentId && <label className="objective-checkbox"><input type="checkbox" checked={seriesDraft.childContributes} onChange={event => setSeriesDraft(current => ({ ...current, childContributes: event.target.checked }))} /><span>El hijo aporta al resultado del padre</span></label>}
        </div>

        <div className="objective-config-columns">
          <div className="objective-config-left-column">
            <fieldset className="objective-fieldset objective-scope-fieldset">
              <legend>Alcance y porcentajes por caja/plataforma</legend>
              <p>Marcá cajas y orígenes. Si seleccionás ambos, el porcentaje se define para cada combinación; si no seleccionás una dimensión, se considera compartida.</p>
              <div className="objective-check-grid">
                {boxes.map(box => <label key={box.id}><input type="checkbox" checked={selectedBoxIds.includes(String(box.id))} onChange={event => toggleBox(box.id, event.target.checked)} /><span>{box.nombre}</span></label>)}
              </div>
              <div className="objective-check-grid">
                {sourcePlatforms.map(platform => {
                  const selected = seriesDraft.allocations.some(row => Number(row.plataforma_origen) === platform.id)
                  return <label key={platform.id}><input type="checkbox" checked={selected} onChange={event => togglePlatform(platform.id, event.target.checked)} /><span>{platform.name}</span></label>
                })}
              </div>
              {seriesDraft.allocations.length > 0 && <div className="objective-allocation-grid">
                {seriesDraft.allocations.map((allocation, index) => {
                  const box = boxes.find(item => String(item.id) === String(allocation.caja_id))
                  const platform = sourcePlatforms.find(item => item.id === Number(allocation.plataforma_origen))
                  return <label key={`${allocation.caja_id}-${allocation.plataforma_origen}-${index}`}>
                    <span>{box?.nombre || 'Todas las cajas'} · {platform?.name || 'Todas las plataformas'}</span>
                    <input type="number" min="0" max="100" step="0.0001" value={allocation.porcentaje} onChange={event => setSeriesDraft(current => ({ ...current, allocations: current.allocations.map((row, rowIndex) => rowIndex === index ? { ...row, porcentaje: event.target.value } : row) }))} />
                  </label>
                })}
              </div>}
            </fieldset>

            <fieldset className="objective-fieldset objective-turn-fieldset">
              <legend>Distribución por turno de cada caja</legend>
              <div className="objective-allocation-grid">
                {activeTypesForBoxes.map(type => {
                  const row = seriesDraft.turns.find(item => String(item.tipo_turno_id) === String(type.id))
                  const box = boxes.find(item => String(item.id) === String(type.caja_id))
                  return <label key={type.id}>
                    <span>{box?.nombre || 'Caja'} · {type.nombre}</span>
                    <input type="number" min="0" max="100" step="0.0001" value={row?.porcentaje ?? ''} placeholder="Sin asignar" onChange={event => setSeriesDraft(current => {
                      const turns = current.turns.filter(item => String(item.tipo_turno_id) !== String(type.id))
                      if (event.target.value !== '') turns.push({ caja_id: String(type.caja_id), tipo_turno_id: String(type.id), porcentaje: event.target.value })
                      return { ...current, turns }
                    })} />
                  </label>
                })}
                {!activeTypesForBoxes.length && <small>Seleccioná una o más cajas para configurar sus turnos.</small>}
              </div>
            </fieldset>
          </div>

          <fieldset className="objective-fieldset objective-daily-fieldset">
            <legend>Distribución diaria</legend>
            <p>Los porcentajes se normalizan al guardar. Los ciclos futuros reutilizan el peso del mismo día de semana y su posición en el mes; por ejemplo, el primer jueves.</p>
            <div className="objective-calendar">
              {calendarMonths.map(month => <section className="objective-calendar-month" key={month.key}>
                <h5>{month.label}</h5>
                <div className="objective-calendar-weekdays">{['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'].map(day => <span key={day}>{day}</span>)}</div>
                <div className="objective-calendar-grid">
                  {Array.from({ length: month.offset }, (_, index) => <span className="objective-calendar-empty" key={`empty-${month.key}-${index}`} aria-hidden="true" />)}
                  {month.days.map(day => {
                    const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: 'UTC' })
                      .format(new Date(`${day.date}T00:00:00Z`))
                    const dayNumber = Number(day.date.slice(-2))
                    return <label className="objective-calendar-day" key={day.date}>
                      <div className="objective-calendar-value">
                        <span className="objective-calendar-day-number" aria-hidden="true">{dayNumber}</span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.0001"
                          value={day.porcentaje}
                          aria-label={`${weekday} ${dayNumber}: porcentaje de la meta diaria`}
                          onChange={event => setSeriesDraft(current => ({
                            ...current,
                            days: current.days.map(item => item.day_index === day.day_index
                              ? { ...item, porcentaje: event.target.value }
                              : item),
                          }))}
                        />
                        <span className="objective-calendar-percent" aria-hidden="true">%</span>
                      </div>
                    </label>
                  })}
                </div>
              </section>)}
              {!seriesDraft.days.length && <small>Indicá un rango de fechas válido para distribuir la meta.</small>}
            </div>
          </fieldset>
        </div>
        <div className="objective-form-actions">
          <button type="button" className="ghost-button" onClick={() => setSeriesFormOpen(false)}>Cancelar</button>
          <button className="close-button" disabled={saving || !activeTypes.length}>{saving ? 'Guardando…' : seriesDraft.id ? 'Guardar cambios' : 'Crear objetivo'} <Check size={14} /></button>
        </div>
      </form>}
    </section>
  </div>
}
