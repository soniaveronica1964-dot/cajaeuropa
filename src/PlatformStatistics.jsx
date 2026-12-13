import React, { useMemo, useState } from 'react'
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

const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const integer = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const fallbackColor = '#bb91ee'
const dayInMs = 24 * 60 * 60 * 1000

function dateOnly(value) {
  const date = new Date(`${String(value || '').slice(0, 10)}T00:00:00`)
  return Number.isFinite(date.getTime()) ? date : new Date()
}

function platformSeed(platform) {
  return Array.from(String(platform.id ?? platform.nombre), character => character.charCodeAt(0))
    .reduce((total, value) => total + value, 0)
}

function makeDailySample(platform, date, index) {
  const seed = platformSeed(platform)
  const weekdayFactor = date.getDay() === 0 || date.getDay() === 6 ? 1.18 : 1
  const wave = 1 + ((index * 7 + seed) % 13) / 100
  const depositCount = 8 + ((index + seed) % 14)
  const withdrawalCount = 4 + ((index * 3 + seed) % 10)
  const bonusCount = 2 + ((index * 5 + seed) % 7)
  const deposits = Math.round(depositCount * (6200 + seed % 3900) * weekdayFactor * wave)
  const withdrawals = Math.round(withdrawalCount * (4700 + seed % 3100) * weekdayFactor * (2 - wave))
  const platformBonuses = Math.round(bonusCount * (780 + seed % 420) * wave)
  const boxBonuses = Math.round(platformBonuses * (0.91 + ((index + seed) % 19) / 100))

  return {
    platformId: platform.id,
    platform: platform.nombre,
    color: platform.colorHex || fallbackColor,
    boxId: platform.caja_id,
    date,
    deposits,
    depositCount,
    withdrawals,
    withdrawalCount,
    net: deposits - withdrawals,
    platformBonuses,
    boxBonuses,
    bonusCount,
  }
}

function summarize(items) {
  const totals = items.reduce((result, item) => {
    ;['deposits', 'depositCount', 'withdrawals', 'withdrawalCount', 'platformBonuses', 'boxBonuses', 'bonusCount'].forEach(key => {
      result[key] += item[key]
    })
    return result
  }, { deposits: 0, depositCount: 0, withdrawals: 0, withdrawalCount: 0, platformBonuses: 0, boxBonuses: 0, bonusCount: 0 })
  totals.net = totals.deposits - totals.withdrawals
  totals.bonusDifference = totals.platformBonuses - totals.boxBonuses
  totals.withdrawalRate = totals.deposits ? totals.withdrawals / totals.deposits * 100 : 0
  totals.netRate = totals.deposits ? totals.net / totals.deposits * 100 : 0
  totals.bonusMatch = totals.platformBonuses ? (1 - Math.abs(totals.bonusDifference) / totals.platformBonuses) * 100 : 0
  totals.days = new Set(items.map(item => dateKey(item.date))).size
  totals.averageDeposits = totals.days ? totals.deposits / totals.days : 0
  totals.averageWithdrawals = totals.days ? totals.withdrawals / totals.days : 0
  totals.averageNet = totals.days ? totals.net / totals.days : 0
  return totals
}

function comparison(current, previous) {
  if (previous == null || previous === 0) return current === previous ? 0 : null
  return ((current - previous) / Math.abs(previous)) * 100
}

function changeLabel(value) {
  if (value === null || !Number.isFinite(value)) return 'Sin base comparable'
  if (value === 0) return 'Sin variación'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}% vs. período anterior`
}

function Metric({ label, value, change, tone }) {
  return <div className={`platform-metric ${tone || ''}`}>
    <span>{label}</span>
    <strong>{currency.format(value)}</strong>
    {change !== undefined && <small className={change !== null && change < 0 ? 'down' : ''}>{changeLabel(change)}</small>}
  </div>
}

function SummaryCard({ title, subtitle, color, current, previous, overall = false }) {
  const returnDifference = previous ? current.withdrawalRate - previous.withdrawalRate : null
  const marginDifference = previous ? current.netRate - previous.netRate : null
  const bonusMatchDifference = previous ? current.bonusMatch - previous.bonusMatch : null
  return <article className={`panel platform-summary-card ${overall ? 'overall' : ''}`} style={{ '--platform-color': color || fallbackColor }}>
    <header>
      <div className="platform-summary-title"><i /><div><h3>{title}</h3><span>{subtitle}</span></div></div>
      {overall ? <Layers3 size={17} /> : <span className="platform-demo-tag">DEMO</span>}
    </header>
    <div className="platform-summary-metrics">
      <Metric label="Depósitos" value={current.deposits} change={comparison(current.deposits, previous?.deposits)} />
      <Metric label="Retiros" value={current.withdrawals} change={comparison(current.withdrawals, previous?.withdrawals)} />
      <Metric label="Neto · depósitos − retiros" value={current.net} change={comparison(current.net, previous?.net)} tone={current.net < 0 ? 'negative' : 'positive'} />
      <Metric label="Bonos en plataforma" value={current.platformBonuses} change={comparison(current.platformBonuses, previous?.platformBonuses)} />
      <Metric label="Bonos registrados en caja" value={current.boxBonuses} change={comparison(current.boxBonuses, previous?.boxBonuses)} />
      <Metric label="Diferencia de bonos" value={current.bonusDifference} change={comparison(current.bonusDifference, previous?.bonusDifference)} tone={current.bonusDifference === 0 ? 'positive' : 'negative'} />
    </div>
    <div className="platform-average-row"><span>Promedio diario</span><strong>Dep. {currency.format(current.averageDeposits)}</strong><strong>Ret. {currency.format(current.averageWithdrawals)}</strong><strong>Neto {currency.format(current.averageNet)}</strong></div>
    <footer>
      <span><ArrowDownRight size={13} /> {integer.format(current.depositCount)} depósitos</span>
      <span><ArrowUpRight size={13} /> {integer.format(current.withdrawalCount)} retiros</span>
      <span><Gift size={13} /> {integer.format(current.bonusCount)} bonos</span>
      <span><TrendingUp size={13} /> Retorno {current.withdrawalRate.toFixed(1)}% · {returnDifference === null ? 'sin base previa' : `${returnDifference > 0 ? '+' : ''}${returnDifference.toFixed(1)} pp`}</span>
      <span>Margen {current.netRate.toFixed(1)}% · {marginDifference === null ? 'sin base previa' : `${marginDifference > 0 ? '+' : ''}${marginDifference.toFixed(1)} pp`}</span>
      <span><span className="platform-match-dot" /> Coincidencia {current.bonusMatch.toFixed(1)}% · {bonusMatchDifference === null ? 'sin base previa' : `${bonusMatchDifference > 0 ? '+' : ''}${bonusMatchDifference.toFixed(1)} pp`}</span>
    </footer>
  </article>
}

function makeHours(dailyRows) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    deposits: 0,
    depositCount: 0,
    withdrawals: 0,
    withdrawalCount: 0,
    platformBonuses: 0,
    boxBonuses: 0,
  }))
  dailyRows.forEach(row => {
    const seed = platformSeed({ id: row.platformId, nombre: row.platform })
    const weights = hours.map((_, hour) => 1 + ((hour * 11 + seed) % 9) / 10)
    const weightTotal = weights.reduce((total, weight) => total + weight, 0)
    hours.forEach((item, hour) => {
      const ratio = weights[hour] / weightTotal
      item.deposits += Math.round(row.deposits * ratio)
      item.depositCount += Math.round(row.depositCount * ratio)
      item.withdrawals += Math.round(row.withdrawals * ratio)
      item.withdrawalCount += Math.round(row.withdrawalCount * ratio)
      item.platformBonuses += Math.round(row.platformBonuses * ratio)
      item.boxBonuses += Math.round(row.boxBonuses * ratio)
    })
  })
  return hours.map(hour => ({ ...hour, net: hour.deposits - hour.withdrawals }))
}

function dateLabel(date, options = { day: '2-digit', month: 'short' }) {
  return date.toLocaleDateString('es-AR', options)
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function PlatformStatistics({ boxes, platforms = [], colors = [], selectedBoxIds, from, to }) {
  const [viewMode, setViewMode] = useState('platforms')
  const [resolution, setResolution] = useState('day')
  const selectedBoxes = boxes.filter(box => selectedBoxIds.includes(box.id))
  const colorById = new Map(colors.map(color => [String(color.id), color.hex]))
  const configuredPlatforms = platforms
    .filter(platform => selectedBoxIds.some(id => String(id) === String(platform.caja_id)))
    .map(platform => ({
      ...platform,
      nombre: platform.nombre || 'Plataforma',
      colorHex: colorById.get(String(platform.color_id)) || fallbackColor,
    }))
  let start = dateOnly(from)
  let end = dateOnly(to)
  if (start > end) [start, end] = [end, start]
  const periodDays = Math.floor((end - start) / dayInMs) + 1
  const previousEnd = new Date(start.getTime() - dayInMs)
  const previousStart = new Date(previousEnd.getTime() - Math.max(periodDays - 1, 0) * dayInMs)

  const sample = useMemo(() => {
    const makeRows = rangeStart => {
      const result = []
      for (let day = 0; day < periodDays; day += 1) {
        const date = new Date(rangeStart.getTime() + day * dayInMs)
        configuredPlatforms.forEach(platform => result.push(makeDailySample(platform, date, day)))
      }
      return result
    }
    return { current: makeRows(start), previous: makeRows(previousStart) }
  }, [configuredPlatforms, periodDays, start.getTime(), previousStart.getTime()])

  const currentTotal = summarize(sample.current)
  const previousTotal = summarize(sample.previous)
  const boxSummaries = selectedBoxes.map(box => {
    const currentRows = sample.current.filter(row => String(row.boxId) === String(box.id))
    const previousRows = sample.previous.filter(row => String(row.boxId) === String(box.id))
    return {
      box,
      current: summarize(currentRows),
      previous: summarize(previousRows),
      platforms: configuredPlatforms.filter(platform => String(platform.caja_id) === String(box.id)).map(platform => ({
        platform,
        current: summarize(currentRows.filter(row => String(row.platformId) === String(platform.id))),
        previous: summarize(previousRows.filter(row => String(row.platformId) === String(platform.id))),
      })),
    }
  })
  const hourlyRows = useMemo(() => makeHours(sample.current), [sample.current])
  const maxHour = Math.max(1, ...hourlyRows.flatMap(row => [row.deposits, row.withdrawals]))

  return <section className="platform-statistics" aria-label="Estadísticas de plataformas">
    <header className="platform-statistics-head">
      <div><h2><BarChart3 size={18} /> Rendimiento de plataformas</h2><p>Depósitos, retiros y bonos separados por caja, con comparativa automática contra el período anterior.</p></div>
      <span className="platform-demo-notice"><i /> Datos de ejemplo · sin conexión a plataformas</span>
    </header>

    <section className="platform-period-strip">
      <div><CalendarDays size={15} /><span>Período actual</span><strong>{dateLabel(start)} – {dateLabel(end, { day: '2-digit', month: 'short', year: 'numeric' })}</strong></div>
      <div><TrendingUp size={15} /><span>Período de comparación</span><strong>{dateLabel(previousStart)} – {dateLabel(previousEnd, { day: '2-digit', month: 'short', year: 'numeric' })}</strong></div>
      <div><span>Duración</span><strong>{periodDays} {periodDays === 1 ? 'día' : 'días'}</strong></div>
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

    {!configuredPlatforms.length ? <div className="platform-empty panel">No hay plataformas configuradas en las cajas seleccionadas. Agregá plataformas desde Configuración para ver la estructura de demostración.</div> : <>
      {boxSummaries.map(({ box, current, previous, platforms: boxPlatforms }) => {
        const boxColor = box.colores?.hex || fallbackColor
        return <section className="platform-box-section" key={box.id} style={{ '--platform-color': boxColor }}>
          <header className="platform-box-heading"><h3><i />{box.nombre}</h3><span>{boxPlatforms.length} {boxPlatforms.length === 1 ? 'plataforma' : 'plataformas'}</span></header>
          <div className="platform-cards-grid">
            {viewMode === 'platforms' && boxPlatforms.map(({ platform, current: platformCurrent, previous: platformPrevious }) => <SummaryCard
              key={platform.id}
              title={platform.nombre}
              subtitle={`En ${box.nombre} · resumen del período`}
              color={platform.colorHex}
              current={platformCurrent}
              previous={platformPrevious}
            />)}
            <SummaryCard
              title={`Total ${box.nombre}`}
              subtitle="Suma de las plataformas de esta caja"
              color={boxColor}
              current={current}
              previous={previous}
              overall
            />
          </div>
        </section>
      })}

      <SummaryCard
        title="Total general"
        subtitle="Todas las cajas y plataformas seleccionadas"
        color="#d2a7ff"
        current={currentTotal}
        previous={previousTotal}
        overall
      />

      <section className="panel platform-daily-panel">
        <header className="platform-daily-head"><div><h3>{resolution === 'day' ? 'Detalle diario' : 'Detalle por hora'}</h3><span>{resolution === 'day' ? 'Suma de las plataformas y cajas seleccionadas · valores ilustrativos' : 'Distribución horaria ilustrativa de los datos demo · no representa movimientos reales'}</span></div><span className="platform-table-period">{resolution === 'day' ? `${periodDays} días` : '24 horas'}</span></header>
        <div className="platform-table-scroll"><table className="platform-daily-table">
          <thead><tr><th>{resolution === 'day' ? 'Fecha' : 'Hora'}</th><th>Depósitos <small>importe · ops.</small></th><th>Retiros <small>importe · ops.</small></th><th>Neto</th><th>Bonos plataforma</th><th>Bonos caja</th><th>Diferencia bonos</th><th>Margen</th></tr></thead>
          <tbody>{resolution === 'day' ? sample.current.reduce((groups, row) => {
            const key = dateKey(row.date)
            const group = groups.find(item => item.key === key)
            if (group) group.rows.push(row)
            else groups.push({ key, date: row.date, rows: [row] })
            return groups
          }, []).map(({ key, date, rows }) => {
            const totals = summarize(rows)
            return <tr key={key}><th>{dateLabel(date, { weekday: 'short', day: '2-digit', month: 'short' })}</th><td><strong>{currency.format(totals.deposits)}</strong><small>{integer.format(totals.depositCount)} ops.</small></td><td><strong>{currency.format(totals.withdrawals)}</strong><small>{integer.format(totals.withdrawalCount)} ops.</small></td><td className={totals.net < 0 ? 'negative' : 'positive'}>{currency.format(totals.net)}</td><td>{currency.format(totals.platformBonuses)}<small>{integer.format(totals.bonusCount)} bonos</small></td><td>{currency.format(totals.boxBonuses)}</td><td className={totals.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(totals.bonusDifference)}</td><td>{totals.netRate.toFixed(1)}%</td></tr>
          }) : hourlyRows.map(row => <tr key={row.hour}><th>{String(row.hour).padStart(2, '0')}:00</th><td><strong>{currency.format(row.deposits)}</strong><small>{integer.format(row.depositCount)} ops.</small></td><td><strong>{currency.format(row.withdrawals)}</strong><small>{integer.format(row.withdrawalCount)} ops.</small></td><td className={row.net < 0 ? 'negative' : 'positive'}>{currency.format(row.net)}</td><td>{currency.format(row.platformBonuses)}</td><td>{currency.format(row.boxBonuses)}</td><td className={row.platformBonuses === row.boxBonuses ? 'positive' : 'negative'}>{currency.format(row.platformBonuses - row.boxBonuses)}</td><td>{row.deposits ? (row.net / row.deposits * 100).toFixed(1) : '0.0'}%</td></tr>)}</tbody>
          <tfoot><tr><th>Total período</th><td><strong>{currency.format(currentTotal.deposits)}</strong><small>{integer.format(currentTotal.depositCount)} ops.</small></td><td><strong>{currency.format(currentTotal.withdrawals)}</strong><small>{integer.format(currentTotal.withdrawalCount)} ops.</small></td><td className={currentTotal.net < 0 ? 'negative' : 'positive'}>{currency.format(currentTotal.net)}</td><td>{currency.format(currentTotal.platformBonuses)}</td><td>{currency.format(currentTotal.boxBonuses)}</td><td className={currentTotal.bonusDifference === 0 ? 'positive' : 'negative'}>{currency.format(currentTotal.bonusDifference)}</td><td>{currentTotal.netRate.toFixed(1)}%</td></tr></tfoot>
        </table></div>
        {resolution === 'hour' && <div className="platform-hour-chart" aria-label="Gráfico ilustrativo de actividad por hora">{hourlyRows.map(row => <div key={row.hour} title={`${String(row.hour).padStart(2, '0')}:00 · depósitos ${currency.format(row.deposits)} · retiros ${currency.format(row.withdrawals)}`}><i style={{ height: `${Math.max(3, row.deposits / maxHour * 48)}px` }} /><i className="withdrawals" style={{ height: `${Math.max(3, row.withdrawals / maxHour * 48)}px` }} /><small>{row.hour % 3 === 0 ? String(row.hour).padStart(2, '0') : ''}</small></div>)}</div>}
      </section>
    </>}
  </section>
}

export default PlatformStatistics
