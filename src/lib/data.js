import { supabase } from './supabase'

const APP_CONFIG_BUCKET = 'app-assets'
const APP_IMAGE_PATH = 'app-config/application-original'
const APP_IMAGE_MINI_PATH = 'app-config/application-mini.webp'

function requireSupabase() {
  if (!supabase) throw new Error('Supabase no está configurado')
}

function requireNonNegativeAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) throw new Error('Ingresá un monto válido')
  if (amount < 0) throw new Error('El monto no puede ser negativo')
  return amount
}

function roundAmountToCents(amount) {
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

function requireFiniteAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) throw new Error('Ingresá un monto válido')
  return amount
}

async function query(table, columns, configure = () => {}) {
  requireSupabase()
  let request = supabase.from(table).select(columns)
  request = configure(request) || request
  const { data, error } = await request
  if (error) throw error
  return data ?? []
}

async function queryAll(table, columns, configure = () => {}) {
  const pageSize = 1000
  const rows = []
  for (let offset = 0; ; offset += pageSize) {
    const page = await query(table, columns, request => {
      const configuredRequest = configure(request) || request
      return configuredRequest.range(offset, offset + pageSize - 1)
    })
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

export async function loadObjectiveConfiguration() {
  const [types, series, allocations, turns, days, instances, instanceAllocations, instanceTurns, instanceDays] = await Promise.all([
    queryAll('tipos_objetivo', 'id, nombre, metrica, es_maximo, color_cumplido, color_exceso, activo, creado_en', request => request.order('id', { ascending: true })),
    queryAll('objetivo_series', 'id, nombre, orden, tipo_objetivo_id, objetivo, fecha_inicio, fecha_fin, zona_horaria, incluir_bono, recurrencia, recurrencia_dias, padre_id, hijo_aporta_padre, activa, tipos_objetivo(id, nombre, metrica, es_maximo, color_cumplido, color_exceso)', request => request.order('orden', { ascending: true }).order('id', { ascending: true })),
    queryAll('objetivo_asignaciones_serie', 'id, serie_id, caja_id, plataforma_origen, porcentaje', request => request.order('id', { ascending: true })),
    queryAll('objetivo_turnos_serie', 'id, serie_id, caja_id, tipo_turno_id, porcentaje', request => request.order('id', { ascending: true })),
    queryAll('objetivo_dias_serie', 'id, serie_id, dia_indice, porcentaje', request => request.order('dia_indice', { ascending: true })),
    queryAll('objetivos', 'id, serie_id, nombre, fecha_inicio, fecha_fin, objetivo_final, tipo_objetivo_id, incluir_bono, configuracion_snapshot', request => request.not('serie_id', 'is', null).order('fecha_inicio', { ascending: true })),
    queryAll('objetivo_asignaciones', 'id, objetivo_id, caja_id, plataforma_origen, porcentaje', request => request.order('id', { ascending: true })),
    queryAll('objetivo_turnos', 'id, objetivo_id, caja_id, tipo_turno_id, porcentaje', request => request.order('id', { ascending: true })),
    queryAll('objetivo_dias', 'id, objetivo_id, fecha, porcentaje', request => request.order('fecha', { ascending: true })),
  ])
  return { types, series, allocations, turns, days, instances, instanceAllocations, instanceTurns, instanceDays }
}

export async function saveObjectiveType({ id, name, metric, isMaximum, successColor, excessColor }) {
  requireSupabase()
  const values = {
    nombre: String(name || '').trim(),
    metrica: metric,
    es_maximo: Boolean(isMaximum),
    color_cumplido: successColor,
    color_exceso: excessColor,
    activo: true,
  }
  if (!values.nombre) throw new Error('Ingresá un nombre para el tipo de objetivo')
  const request = id == null
    ? supabase.from('tipos_objetivo').insert(values)
    : supabase.from('tipos_objetivo').update(values).eq('id', id)
  const { data, error } = await request.select().single()
  if (error) throw error
  return data
}

export async function archiveObjectiveType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_objetivo').update({ activo: false }).eq('id', id)
  if (error) throw error
}

export async function saveObjectiveSeries({ id, config, allocations, turns, days }) {
  requireSupabase()
  const { data, error } = await supabase.rpc('save_objective_series', {
    p_series_id: id ?? null,
    p_config: config,
    p_allocations: allocations,
    p_turns: turns,
    p_days: days,
  })
  if (error) throw error
  return data
}

export async function reorderObjectiveSeries(seriesIds) {
  requireSupabase()
  const { error } = await supabase.rpc('reorder_objective_series', {
    p_series_ids: seriesIds,
  })
  if (error) throw error
}

export async function archiveObjectiveSeries(id) {
  requireSupabase()
  const { error } = await supabase.from('objetivo_series').update({ activa: false }).eq('id', id)
  if (error) throw error
}

export async function loadObjectiveProgress(objectiveId) {
  requireSupabase()
  const { data, error } = await supabase.rpc('objective_progress', { p_objetivo_id: objectiveId })
  if (error) throw error
  return data ?? []
}

function loadBonusLinesForShift(shiftId) {
  return query(
    'lineas_bonos',
    'id, bono_id, valor, monto_carga, recuperado, es_publicidad, plataforma_origen, notas, fecha_hora_creacion, bonos!inner(turno_id)',
    request => request.eq('bonos.turno_id', shiftId).order('fecha_hora_creacion', { ascending: false }),
  )
}

function loadChipsForShift(shiftId) {
  return query(
    'fichas',
    'id, fichas_inicial, fichas_final, plataforma_id, plataformas(nombre), cargas_fichas(valor, fecha_hora_creacion)',
    request => request.eq('turno_id', shiftId).order('id', { ascending: true }),
  )
}

async function queryBoxScopedEntities(table, columns, linkTable, entityColumn, boxId, configure) {
  let linkedIds = null
  if (boxId != null) {
    const links = await query(linkTable, entityColumn, request => request.eq('caja_id', boxId))
    linkedIds = [...new Set(links.map(link => link[entityColumn]))]
    if (!linkedIds.length) return []
  }
  return query(table, columns, request => {
    let scopedRequest = request.eq('is_off', false)
    if (linkedIds) scopedRequest = scopedRequest.in('id', linkedIds)
    return configure(scopedRequest)
  })
}

export async function loadShiftHistory(boxId = null) {
  return queryAll(
    'turnos',
    'id, abierto, fecha_hora_inicio, fecha_hora_fin, caja_id, dia_turno_id, cajas(id, nombre), dias_turno(id, nombre, hora_inicio, hora_fin, tipos_turno(nombre))',
    request => {
      let historyRequest = request.order('fecha_hora_inicio', { ascending: false })
      if (boxId != null) historyRequest = historyRequest.eq('caja_id', boxId)
      return historyRequest
    },
  )
}

export async function loadCurrentShiftData(boxId = null, shiftId = null) {
  requireSupabase()
  const boxes = await query('cajas', 'id, nombre, color_id, imagen_mini, colores(nombre, hex)', request => request.order('id', { ascending: true }))
  const [users, panels, userCategories, salaryHolders, salaryAccounts, salaryFranchiseDays, objectiveConfiguration] = await Promise.all([
    query('usuarios', 'id, fecha_creacion, bloqueado, nombres_usuario(id, nombre), telefonos_usuario(id, numero), titulares_usuario(id, nombre), paneles_x_usuario(id, caja_id, panel_id, paneles(id, nombre, caja_id), cajas(id, nombre, colores(hex))), categorias_x_usuario(categoria_id, categorias_usuario(id, nombre, color_id, emote_tipo, colores(nombre, hex))), subplataformas_x_usuario(subplataforma_id, subplataformas(id, nombre, plataforma_id, plataformas(id, nombre, caja_id)))', request => request.order('fecha_creacion', { ascending: false })),
    query('paneles', 'id, nombre, caja_id', request => request.order('id', { ascending: true })),
    query('categorias_usuario', 'id, nombre, color_id, emote_tipo, colores(nombre, hex)', request => request.order('id', { ascending: true })),
    query('titulares_sueldo', 'id, nombre, orden_num, is_off', request => request.eq('is_off', false).order('orden_num', { ascending: true }).order('id', { ascending: true })),
    query('cuentas_sueldo', 'id, titular_sueldo_id, alias, cuil, patron, notas, meta, activa, modo_asignacion, caja_id, tipo_turno_id, titulares_sueldo(nombre, is_off)', request => request.order('id', { ascending: true })),
    query('cuentas_sueldo_franquero', 'id, cuenta_sueldo_id, dia_semana, es_franco, dia_turno_id', request => request.order('dia_semana', { ascending: true })),
    loadObjectiveConfiguration(),
  ])
  for (const account of salaryAccounts) {
    account.dias_franquero = salaryFranchiseDays.filter(day => String(day.cuenta_sueldo_id) === String(account.id))
  }
  let shiftRequest = supabase
    .from('turnos')
    .select('id, abierto, fecha_hora_inicio, fecha_hora_fin, caja_inicial, caja_final, redondeo, caja_id, cajas(id, nombre), dias_turno(id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id, tipos_turno(id, nombre, caja_id))')
    .order('fecha_hora_inicio', { ascending: false })
    .limit(1)
  if (shiftId != null) shiftRequest = shiftRequest.eq('id', shiftId)
  else shiftRequest = shiftRequest.eq('abierto', true)
  if (boxId != null) shiftRequest = shiftRequest.eq('caja_id', boxId)
  const { data: shift, error: shiftError } = await shiftRequest.maybeSingle()
  if (shiftError) throw shiftError
  if (!shift) {
    const [holders, wallets, walletTypes, accountTypes, expenseTypes, shiftTypes, shiftDays, colors, appConfig, activeTurns, platforms, subplatforms, bonusConditions, bonusTypes] = await Promise.all([
      queryBoxScopedEntities('titulares', 'id, nombre, orden_num, is_off', 'titulares_x_caja', 'titular_id', boxId, request => request.order('orden_num', { ascending: true }).order('id', { ascending: true })),
      queryBoxScopedEntities('billeteras', 'id, nombre, orden_num, is_off, tipo_billetera_id, tipos_billetera(nombre, cobros, retiros)', 'billeteras_x_caja', 'billetera_id', boxId, request => request.order('orden_num', { ascending: true }).order('id', { ascending: true })),
      query('tipos_billetera', 'id, nombre, cobros, retiros, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
      query('tipos_cuenta', 'id, nombre, es_compartido, es_deposito, es_publicidad, cobros, retiros, ahorro, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
      query('tipos_gasto', 'id, nombre, invertir_signo', request => request.order('id', { ascending: true })),
      query('tipos_turno', 'id, caja_id, nombre, color_id'),
      query('dias_turno', 'id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id'),
      query('colores', 'id, nombre, hex'),
      query('app_config', 'id, nombre, icono, imagen, imagen_mini, tema, ver_notas, singleton'),
      query('turnos', 'id, abierto, fecha_hora_inicio, fecha_hora_fin, caja_inicial, caja_final, redondeo, caja_id, dia_turno_id, dias_turno(id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id, tipos_turno(id, nombre, caja_id, cajas(nombre)))', request => request.eq('abierto', true).order('fecha_hora_inicio', { ascending: false })),
      query('plataformas', 'id, nombre, caja_id, color_id', request => request.order('id', { ascending: true })),
      query('subplataformas', 'id, nombre, plataforma_id, color_id', request => request.order('id', { ascending: true })),
      query('condiciones_bono', 'id, nombre, plataforma', request => request.order('id', { ascending: true })),
      query('tipos_estado', 'id, nombre, cantidad_porcentaje', request => request.order('id', { ascending: true })),
    ])
    return { shift: null, boxes, accounts: [], activeTurnAccountLinks: [], sharedAccountBalances: {}, advertising: [], bonuses: [], tips: [], expenses: [], expenseTypes, logistics: [], users, panels, userCategories, salaryHolders, salaryAccounts, salaryAccountValues: [], tasks: [], previousTasks: [], goals: [], objectiveConfiguration, chips: [], holders, wallets, platforms, subplatforms, bonusConditions, bonusTypes, walletTypes, accountTypes, shiftTypes, shiftDays, colors, appConfig, activeTurns, taCharges: [], foundMoney: [], shiftNotes: null, movements: [] }
  }

  if (shift.abierto) {
    await ensureActiveDepositAccountsAcrossBoxes()
    await ensureShiftSalaryAccounts(shift.id)
    await ensureShiftTasks(shift.id, shift.caja_id)
    await ensureAdvertisingLines(shift.id)
    await ensureShiftChips(shift.id, shift.caja_id)
  }

  const previousShifts = await query('turnos', 'id, fecha_hora_inicio, dias_turno!inner(tipos_turno!inner(nombre))', request => request
    .eq('caja_id', shift.caja_id)
    .eq('abierto', false)
    .lte('fecha_hora_fin', shift.fecha_hora_inicio)
    .order('fecha_hora_fin', { ascending: false })
    .limit(1))
  if (shift.abierto && previousShifts.length) {
    await ensurePreviousPendingShiftTasks(shift.id, previousShifts[0])
  }
  const tasks = await query('tareas_x_turno', 'id, tarea_id, origen_tarea_x_turno_id, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo, cuenta_sueldo_id, titular_sueldo_nombre, cuenta_sueldo_asignacion_manual, fecha_turno_origen, nombre_turno_origen, completada, ignorada, eliminada, monto, notas, tareas(titulo, tipos_turno_ids)', request => request
    .eq('turno_id', shift.id)
    .eq('eliminada', false)
    .order('id', { ascending: true }))
  const previousTasks = tasks.filter(task => task.origen_tarea_x_turno_id != null)

  const salaryAccountValues = await query(
    'cuentas_sueldo_x_turno',
    'id, turno_id, cuenta_sueldo_id, valor, cuentas_sueldo!inner(id, titular_sueldo_id, alias, cuil, patron, notas, meta, activa, titulares_sueldo(id, nombre, is_off))',
    request => request.eq('turno_id', shift.id).order('id', { ascending: true }),
  )
  const sharedSalaryValues = await query(
    'valores_sueldo_compartidos',
    'cuenta_sueldo_id, valor, extraido_quincena',
  )
  const sharedSalaryValueByAccountId = new Map(
    sharedSalaryValues.map(row => [String(row.cuenta_sueldo_id), {
      value: Number(row.valor || 0),
      extracted: Number(row.extraido_quincena || 0),
    }]),
  )
  for (const row of salaryAccountValues) {
    const sharedBalance = sharedSalaryValueByAccountId.get(String(row.cuenta_sueldo_id))
    row.valor = sharedBalance?.value ?? Number(row.valor || 0)
    row.extraido_quincena = sharedBalance?.extracted ?? 0
  }

  const [accountLinks, advertising, bonuses, tips, expenses, expenseTypes, logistics, goals, chips, holders, wallets, platforms, subplatforms, bonusConditions, bonusTypes, accountTypes, walletTypes, shiftTypes, shiftDays, colors, appConfig, activeTurns, taCharges, foundMoney, shiftNotes, movements] = await Promise.all([
    query('cuentas_x_turno', 'id, cuenta_id, caja_id, valor, valor_actualizado_en, caja_id_actualizado_en, cobros, retiros', request => request.eq('turno_id', shift.id)),
    query('lineas_publicidad', 'id, publicidad_id, total_llegados, nuevos, repetidos, sin_respuesta, total_derivados, lineas_publicidad_x_caja(caja_id, num_derivado), publicidad!inner(turno_id)', request => request.eq('publicidad.turno_id', shift.id).order('id', { ascending: true })),
    loadBonusLinesForShift(shift.id),
    query('propinas', 'id, monto, notas, usuario_texto, fecha_hora_creacion', request => request.eq('turno_id', shift.id).order('fecha_hora_creacion', { ascending: false })),
    query('gastos', 'id, tipo_gasto_id, monto, notas, fecha_hora_creacion, tarea_x_turno_id, tipos_gasto(nombre, invertir_signo)', request => request.eq('turno_id', shift.id).order('fecha_hora_creacion', { ascending: false })),
    query('tipos_gasto', 'id, nombre, invertir_signo', request => request.order('id', { ascending: true })),
    query('lineas_logistica', 'id, aclaracion, ultimo_reinicio_cobros, ultimo_reinicio_retiros, ultimo_reinicio_caja, ultimo_reinicio_general, num_orden, is_off, cuenta_x_turno_id, logistica!inner(turno_id)', request => request.eq('logistica.turno_id', shift.id).order('num_orden', { ascending: true }).order('id', { ascending: true })),
    query('subobjetivos_x_turno', 'objetivo_alcanzado_turno, objetivo_final_turno, subobjetivos(fecha, objetivos(nombre, objetivo_alcanzado, objetivo_final))', request => request.eq('turno_id', shift.id)),
    loadChipsForShift(shift.id),
    queryBoxScopedEntities('titulares', 'id, nombre, orden_num, is_off', 'titulares_x_caja', 'titular_id', boxId, request => request.order('orden_num', { ascending: true }).order('id', { ascending: true })),
    queryBoxScopedEntities('billeteras', 'id, nombre, orden_num, is_off, tipo_billetera_id, tipos_billetera(nombre, cobros, retiros)', 'billeteras_x_caja', 'billetera_id', boxId, request => request.order('orden_num', { ascending: true }).order('id', { ascending: true })),
    query('plataformas', 'id, nombre, caja_id, color_id', request => request.order('id', { ascending: true })),
    query('subplataformas', 'id, nombre, plataforma_id, color_id', request => request.order('id', { ascending: true })),
    query('condiciones_bono', 'id, nombre, plataforma', request => request.order('id', { ascending: true })),
    query('tipos_estado', 'id, nombre, cantidad_porcentaje', request => request.order('id', { ascending: true })),
    query('tipos_cuenta', 'id, nombre, es_compartido, es_deposito, es_publicidad, cobros, retiros, ahorro, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
    query('tipos_billetera', 'id, nombre, cobros, retiros, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
    query('tipos_turno', 'id, caja_id, nombre, color_id'),
    query('dias_turno', 'id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id'),
    query('colores', 'id, nombre, hex'),
    query('app_config', 'id, nombre, icono, imagen, imagen_mini, tema, ver_notas, singleton'),
    query('turnos', 'id, abierto, fecha_hora_inicio, fecha_hora_fin, caja_inicial, caja_final, redondeo, caja_id, dia_turno_id, dias_turno(id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id, tipos_turno(id, nombre, caja_id, cajas(nombre)))', request => request.eq('abierto', true).order('fecha_hora_inicio', { ascending: false })),
    query('cargas_ta', 'id, usuario_texto, monto, notas, fecha_hora_creacion', request => request.eq('turno_id', shift.id).order('fecha_hora_creacion', { ascending: false })),
    query('dinero_encontrado', 'id, cuenta_x_turno_id, monto, notas, fecha_hora_creacion, cuentas_x_turno!inner(turno_id)', request => request.eq('cuentas_x_turno.turno_id', shift.id).order('fecha_hora_creacion', { ascending: false })),
    query('notas_turno', 'id, nota_general, nota_heredable', request => request.eq('turno_id', shift.id)),
    query('movimientos', 'id, caja_desde_id, caja_hasta_id, turno_id, turno_destino_id, fecha_hora_creacion, monto, es_ahorro, cuenta_x_turno_id, tarea_x_turno_id, notas', request => request.or(`turno_id.eq.${shift.id},turno_destino_id.eq.${shift.id}`).order('fecha_hora_creacion', { ascending: false })),
  ])

  const closeSnapshots = shift.abierto
    ? []
    : await query(
      'cuentas_x_turno_cierre',
      'turno_id, cuenta_x_turno_id, cuenta_id, valor, caja_id, caja_propietaria_id, es_compartido, es_deposito, ahorro',
      request => request.eq('turno_id', shift.id),
    )
  const closeSnapshotByLinkId = new Map(
    closeSnapshots.map(snapshot => [String(snapshot.cuenta_x_turno_id), snapshot]),
  )

  const activeTurnAccountLinks = activeTurns.length
    ? await query('cuentas_x_turno', 'id, turno_id', request => request.in('turno_id', activeTurns.map(turn => turn.id)).order('id', { ascending: true }))
    : []
  const accountIds = accountLinks.map(account => account.cuenta_id)
  const accounts = accountIds.length
    ? await query('cuentas', 'id, alias, cuil, patron, notas, tipo_cuenta_id, activa, titular_id, billetera_id, titulares(id, nombre), billeteras(id, nombre)', request => request.in('id', accountIds))
    : []
  const accountBoxLinks = accountIds.length
    ? await query('cuentas_x_caja', 'cuenta_id, activa', request => request
      .eq('caja_id', shift.caja_id)
      .in('cuenta_id', accountIds))
    : []
  const accountBoxActiveById = new Map(accountBoxLinks.map(link => [String(link.cuenta_id), Boolean(link.activa)]))
  const accountById = new Map(accounts.map(account => [account.id, account]))
  const linkedAccounts = accountLinks.map(link => ({
    ...link,
    ...(closeSnapshotByLinkId.has(String(link.id))
      ? {
        valor: closeSnapshotByLinkId.get(String(link.id)).valor,
        caja_id: closeSnapshotByLinkId.get(String(link.id)).caja_id,
      }
      : {}),
    caja_activa: accountBoxActiveById.get(String(link.cuenta_id)) ?? false,
    cuentas: accountById.get(link.cuenta_id) || null,
  }))
  const sharedAccountIds = accounts
    .filter(account => accountTypes.some(type => (
      String(type.id) === String(account.tipo_cuenta_id)
      && (type.es_compartido || type.es_deposito || type.ahorro)
    )))
    .map(account => account.id)
  const crossBoxAccountIds = accounts
    .filter(account => accountTypes.some(type => (
      String(type.id) === String(account.tipo_cuenta_id)
      && (type.es_compartido || type.es_deposito)
    )))
    .map(account => account.id)
  const savingsAccountIds = accounts
    .filter(account => accountTypes.some(type => (
      String(type.id) === String(account.tipo_cuenta_id) && type.ahorro
    )))
    .map(account => account.id)
  const canonicalSharedValues = crossBoxAccountIds.length
    ? await query(
      'saldos_cuentas_compartidas',
      'cuenta_id, valor, caja_id, actualizado_en',
      request => request.in('cuenta_id', crossBoxAccountIds),
    )
    : []
  const canonicalSharedValueByAccountId = new Map(
    canonicalSharedValues.map(row => [String(row.cuenta_id), row]),
  )
  const sharedValueLinks = shift.abierto && savingsAccountIds.length
    ? await query(
      'cuentas_x_turno',
      'id, cuenta_id, caja_id, valor, valor_actualizado_en, caja_id_actualizado_en, turnos!cuentas_x_turno_turno_id_fkey!inner(id, caja_id, abierto)',
      request => request.in('cuenta_id', savingsAccountIds).eq('turnos.abierto', true),
    )
    : linkedAccounts.map(link => ({ ...link, turnos: { caja_id: shift.caja_id } }))
  const sharedAccountBalances = {}
  const accountTypeById = new Map(accountTypes.map(type => [String(type.id), type]))
  for (const accountId of sharedAccountIds) {
    const balanceAccountType = accountTypeById.get(String(accountById.get(accountId)?.tipo_cuenta_id))
    if (balanceAccountType?.es_compartido || balanceAccountType?.es_deposito) {
      const snapshot = closeSnapshots.find(row => String(row.cuenta_id) === String(accountId))
      const canonical = canonicalSharedValueByAccountId.get(String(accountId))
      const savedBalance = !shift.abierto && snapshot
        ? {
          value: Number(snapshot.valor || 0),
          ownerBoxId: snapshot.caja_propietaria_id,
          valueLinkId: snapshot.cuenta_x_turno_id,
        }
        : shift.abierto && canonical
          ? {
            value: Number(canonical.valor || 0),
            ownerBoxId: canonical.caja_id,
            valueLinkId: null,
          }
          : null
      if (savedBalance) {
        sharedAccountBalances[accountId] = savedBalance
        continue
      }
    }

    const candidates = sharedValueLinks
      .filter(link => String(link.cuenta_id) === String(accountId))
      .sort((left, right) => Number(left.id) - Number(right.id))
    const assignedLinks = candidates
      .filter(link => link.caja_id_actualizado_en)
      .sort((left, right) => new Date(right.caja_id_actualizado_en) - new Date(left.caja_id_actualizado_en))
    const explicitlyAssignedLink = assignedLinks[0]
    const accountType = accountTypeById.get(String(accountById.get(accountId)?.tipo_cuenta_id))
    const legacyOwnerLink = candidates.find(link => (
      link.caja_id == null || String(link.caja_id) !== String(link.turnos?.caja_id)
    )) || (!accountType?.es_deposito && candidates.find(link => Number(link.valor) !== 0))
    const valueLinks = candidates
      .filter(link => link.valor_actualizado_en)
      .sort((left, right) => new Date(right.valor_actualizado_en) - new Date(left.valor_actualizado_en))
    const selectedLink = valueLinks[0]
      || candidates.find(link => Number(link.valor) !== 0)
      || candidates.find(link => String(link.caja_id) === String((explicitlyAssignedLink || legacyOwnerLink)?.caja_id))
      || explicitlyAssignedLink
      || legacyOwnerLink
      || accountLinks.find(link => String(link.cuenta_id) === String(accountId))
    if (selectedLink) {
      sharedAccountBalances[accountId] = {
        value: Number(selectedLink.valor || 0),
        valueLinkId: selectedLink.id,
        ownerBoxId: (explicitlyAssignedLink || legacyOwnerLink)?.caja_id ?? null,
      }
    }
  }

  const sharedAccountLinkIds = new Set()
  for (const accountId of sharedAccountIds) {
    const accountLinksForShift = linkedAccounts.filter(link => String(link.cuenta_id) === String(accountId))
    const sharedBalance = sharedAccountBalances[accountId]
    const accountType = accountTypeById.get(String(accountById.get(accountId)?.tipo_cuenta_id))
    const selectedLink = accountType?.ahorro
      ? accountLinksForShift.find(link => String(link.caja_id) === String(shift.caja_id))
        || accountLinksForShift.find(link => String(link.id) === String(sharedBalance?.valueLinkId))
        || accountLinksForShift[0]
      : accountLinksForShift.find(link => (
        sharedBalance?.ownerBoxId != null && String(link.caja_id) === String(sharedBalance.ownerBoxId)
      )) || accountLinksForShift.find(link => String(link.id) === String(sharedBalance?.valueLinkId))
        || accountLinksForShift.find(link => link.caja_id == null)
        || accountLinksForShift[0]
    if (selectedLink) sharedAccountLinkIds.add(String(selectedLink.id))
  }

  const accountsForShift = linkedAccounts.filter(link => {
    const accountType = accountTypes.find(type => String(type.id) === String(link.cuentas?.tipo_cuenta_id))
    if (accountType?.es_compartido || accountType?.es_deposito || accountType?.ahorro) {
      return sharedAccountLinkIds.has(String(link.id))
    }
    return !shift.abierto || (
      link.caja_activa && String(link.caja_id) === String(shift.caja_id)
    )
  }).map(link => {
    const accountType = accountTypes.find(type => String(type.id) === String(link.cuentas?.tipo_cuenta_id))
    if (!(accountType?.es_compartido || accountType?.es_deposito || accountType?.ahorro)) return link
    const sharedBalance = sharedAccountBalances[link.cuenta_id]
    return {
      ...link,
      valor: sharedBalance && !accountType?.ahorro && String(sharedBalance.ownerBoxId) !== String(shift.caja_id)
        ? 0
        : sharedBalance?.value ?? Number(link.valor || 0),
    }
  })

  const logisticsWithAccounts = logistics.map(line => {
    const accountLink = accountsForShift.find(link => link.id === line.cuenta_x_turno_id)
    return { ...line, cuentas_x_turno: { ...(accountLink || {}), cuentas: accountById.get(accountLink?.cuenta_id) || null } }
  })
  const platformColorById = new Map(platforms.map(platform => [
    String(platform.id),
    colors.find(color => String(color.id) === String(platform.color_id))?.hex || null,
  ]))
  const chipsWithPlatformColors = chips.map(chip => ({
    ...chip,
    colorHex: platformColorById.get(String(chip.plataforma_id)) || null,
  }))

  return { shift, boxes, accounts: accountsForShift, activeTurnAccountLinks, sharedAccountBalances, advertising, bonuses, tips, expenses, expenseTypes, logistics: logisticsWithAccounts, users, panels, userCategories, salaryHolders, salaryAccounts, salaryAccountValues, tasks, previousTasks, goals, objectiveConfiguration, chips: chipsWithPlatformColors, holders, wallets, platforms, subplatforms, bonusConditions, bonusTypes, accountTypes, walletTypes, shiftTypes, shiftDays, colors, appConfig, activeTurns, taCharges, foundMoney, shiftNotes: shiftNotes[0] || null, movements }
}

export async function loadConfigurationData() {
  const [boxes, holders, wallets, walletTypes, accountTypes, expenses, platforms, bonusConditions, bonusTypes, states, shiftTypes, shiftDays, colors, appConfig] = await Promise.all([
    query('cajas', 'id, nombre, imagen, imagen_mini, color_id, es_publicidad'),
    query('titulares', 'id, nombre, orden_num, is_off', request => request.eq('is_off', false).order('orden_num', { ascending: true }).order('id', { ascending: true })),
    query('billeteras', 'id, nombre, orden_num, is_off, tipo_billetera_id, tipos_billetera(nombre, cobros, retiros)', request => request.eq('is_off', false).order('orden_num', { ascending: true }).order('id', { ascending: true })),
    query('tipos_billetera', 'id, nombre, cobros, retiros, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
    query('tipos_cuenta', 'id, nombre, es_compartido, es_deposito, es_publicidad, cobros, retiros, ahorro, is_off', request => request.eq('is_off', false).order('id', { ascending: true })),
    query('tipos_gasto', 'id, nombre, invertir_signo', request => request.order('id', { ascending: true })),
    query('plataformas', 'id, nombre, caja_id, color_id'),
    query('condiciones_bono', 'id, nombre, plataforma'),
    query('tipos_estado', 'id, nombre, cantidad_porcentaje', request => request.order('id', { ascending: true })),
    query('estados', 'id, caja_id, nombre, imagen_mini, tipo_estado_id, tipos_estado(nombre, cantidad_porcentaje)'),
    query('tipos_turno', 'id, caja_id, nombre, color_id'),
    query('dias_turno', 'id, nombre, dia_semana, hora_inicio, hora_fin, cruza_medianoche, tipo_turno_id'),
    query('colores', 'id, nombre, hex'),
    query('app_config', 'id, nombre, icono, imagen, imagen_mini, tema, ver_notas, singleton'),
  ])
  return { boxes, holders, wallets, walletTypes, accountTypes, expenses, platforms, bonusConditions, bonusTypes, states, shiftTypes, shiftDays, colors, appConfig }
}

export async function loadBonusCatalog(boxId) {
  const parsedBoxId = Number(boxId)
  if (!Number.isInteger(parsedBoxId) || parsedBoxId <= 0) throw new Error('Seleccioná una caja para cargar sus estados')
  const [states, bonusTypes, bonusConditions, subplatforms] = await Promise.all([
    query('estados', 'id, caja_id, nombre, imagen, imagen_mini, tipo_estado_id, tipos_estado(nombre, cantidad_porcentaje), lineas_estado(id, porcentaje, condicion_bono_id, subplataforma_id, condiciones_bono(id, nombre, plataforma), subplataformas(id, nombre, plataforma_id, plataformas(nombre)))', request => request.eq('caja_id', parsedBoxId).order('id', { ascending: true })),
    query('tipos_estado', 'id, nombre, cantidad_porcentaje', request => request.order('id', { ascending: true })),
    query('condiciones_bono', 'id, nombre, plataforma', request => request.order('id', { ascending: true })),
    query('subplataformas', 'id, nombre, plataforma_id, plataformas(nombre)', request => request.order('id', { ascending: true })),
  ])
  return { states, bonusTypes, bonusConditions, subplatforms }
}

function requireStateLines(lines) {
  if (!Array.isArray(lines)) throw new Error('Agregá los porcentajes y condiciones del estado')
  return lines.map((line) => {
    const percentage = Number(line.percentage)
    const conditionId = Number(line.conditionId)
    const subplatformId = line.subplatformId ? Number(line.subplatformId) : null
    if (String(line.percentage).trim() === '' || !Number.isFinite(percentage) || percentage < 0 || percentage > 100 || Math.abs(Math.round(percentage * 100) - percentage * 100) > 1e-8) {
      throw new Error('Cada porcentaje debe estar entre 0 y 100, con hasta dos decimales')
    }
    if (!Number.isInteger(conditionId) || conditionId <= 0) throw new Error('Seleccioná una condición para cada porcentaje')
    if (subplatformId !== null && (!Number.isInteger(subplatformId) || subplatformId <= 0)) throw new Error('Seleccioná una subplataforma válida')
    return { porcentaje: percentage, condicion_bono_id: conditionId, subplataforma_id: subplatformId }
  })
}

async function validateStateLines(typeId, lines) {
  const [typeResult, conditionsResult] = await Promise.all([
    supabase.from('tipos_estado')
      .select('cantidad_porcentaje')
      .eq('id', typeId)
      .maybeSingle(),
    lines.length
      ? supabase.from('condiciones_bono')
        .select('id, nombre, plataforma')
        .in('id', [...new Set(lines.map(line => line.condicion_bono_id))])
      : Promise.resolve({ data: [], error: null }),
  ])
  if (typeResult.error) throw typeResult.error
  if (conditionsResult.error) throw conditionsResult.error
  const type = typeResult.data
  const conditions = conditionsResult.data
  if (!type) throw new Error('El tipo de estado seleccionado ya no existe')
  if (lines.length !== Number(type.cantidad_porcentaje)) {
    throw new Error('La cantidad de porcentajes no coincide con el tipo de estado')
  }
  const conditionsById = new Map((conditions || []).map(condition => [Number(condition.id), condition]))
  return lines.map(line => {
    const condition = conditionsById.get(line.condicion_bono_id)
    if (!condition) throw new Error('Una de las condiciones seleccionadas ya no existe')
    if (condition.plataforma && !line.subplataforma_id) throw new Error(`La condición "${condition.nombre || 'seleccionada'}" requiere una plataforma`)
    return { ...line, subplataforma_id: condition.plataforma ? line.subplataforma_id : null }
  })
}

function stateImageExtension(file) {
  const allowed = new Map([['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp'], ['image/gif', 'gif'], ['image/avif', 'avif']])
  const extension = allowed.get(file.type)
  if (!extension) throw new Error('La imagen debe ser PNG, JPG, WEBP, GIF o AVIF')
  return extension
}

async function uploadStateImages(stateId, original, imageMini) {
  const extension = stateImageExtension(original)
  if (imageMini?.type !== 'image/webp') throw new Error('No se pudo generar la miniatura WEBP del estado')
  const basePath = `estados/${stateId}/${crypto.randomUUID()}`
  const paths = {
    original: `${basePath}.${extension}`,
    imageMini: `${basePath}-mini.webp`,
  }
  const uploads = await Promise.all([
    supabase.storage.from(APP_CONFIG_BUCKET).upload(paths.original, original, {
      contentType: original.type,
      upsert: false,
      cacheControl: '3600',
    }),
    supabase.storage.from(APP_CONFIG_BUCKET).upload(paths.imageMini, imageMini, {
      contentType: 'image/webp',
      upsert: false,
      cacheControl: '3600',
    }),
  ])
  const failedUpload = uploads.find(({ error }) => error)
  if (failedUpload) {
    const uploadedPaths = uploads.flatMap((result, index) => result.error ? [] : [index === 0 ? paths.original : paths.imageMini])
    if (uploadedPaths.length) {
      const { error: cleanupError } = await supabase.storage.from(APP_CONFIG_BUCKET).remove(uploadedPaths)
      if (cleanupError) throw new Error(`${failedUpload.error.message}. También falló la limpieza: ${cleanupError.message}`)
    }
    throw failedUpload.error
  }
  return paths
}

async function removeStateImage(path) {
  if (!path || /^(data:|https?:\/\/)/i.test(path)) return
  const { error } = await supabase.storage.from(APP_CONFIG_BUCKET).remove([path])
  if (error) throw error
}

export async function createState({ boxId, name, typeId, lines, imageFile, imageMiniFile }) {
  requireSupabase()
  const parsedBoxId = Number(boxId)
  const trimmedName = String(name || '').trim()
  const parsedTypeId = Number(typeId)
  if (!Number.isInteger(parsedBoxId) || parsedBoxId <= 0) throw new Error('Seleccioná una caja para el estado')
  if (!trimmedName) throw new Error('El nombre del estado es obligatorio')
  if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) throw new Error('Seleccioná un tipo de estado')
  const validLines = await validateStateLines(parsedTypeId, requireStateLines(lines))
  if (imageFile) {
    stateImageExtension(imageFile)
    if (!imageMiniFile) throw new Error('No se generó la miniatura del estado')
  }
  const { data: state, error } = await supabase.from('estados')
    .insert({ caja_id: parsedBoxId, nombre: trimmedName, tipo_estado_id: parsedTypeId })
    .select()
    .single()
  if (error) throw error

  let imagePaths = null
  try {
    if (imageFile) {
      imagePaths = await uploadStateImages(state.id, imageFile, imageMiniFile)
      const { error: imageError } = await supabase.from('estados').update({ imagen: imagePaths.original, imagen_mini: imagePaths.imageMini }).eq('id', state.id)
      if (imageError) throw imageError
    }
    if (validLines.length) {
      const { error: linesError } = await supabase.from('lineas_estado')
        .insert(validLines.map(line => ({ ...line, estado_id: state.id })))
      if (linesError) throw linesError
    }
    return state
  } catch (error) {
    const cleanupErrors = []
    const { error: stateCleanupError } = await supabase.from('estados').delete().eq('id', state.id)
    if (stateCleanupError) cleanupErrors.push(stateCleanupError)
    if (imagePaths) {
      try {
        await Promise.all([removeStateImage(imagePaths.original), removeStateImage(imagePaths.imageMini)])
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError)
      }
    }
    if (cleanupErrors.length) throw new Error(`${error.message || 'No se pudo guardar el estado'}. También falló la limpieza: ${cleanupErrors.map(item => item.message).join('; ')}`)
    throw error
  }
}

export async function updateState(id, { name, typeId, lines, imageFile, imageMiniFile }) {
  requireSupabase()
  const trimmedName = String(name || '').trim()
  const parsedTypeId = Number(typeId)
  if (!trimmedName) throw new Error('El nombre del estado es obligatorio')
  if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) throw new Error('Seleccioná un tipo de estado')
  const validLines = await validateStateLines(parsedTypeId, requireStateLines(lines))
  if (imageFile) {
    stateImageExtension(imageFile)
    if (!imageMiniFile) throw new Error('No se generó la miniatura del estado')
  }
  const { data: oldState, error: loadStateError } = await supabase.from('estados')
    .select('id, nombre, tipo_estado_id, imagen, imagen_mini')
    .eq('id', id)
    .single()
  if (loadStateError) throw loadStateError
  const { data: oldLines, error: loadLinesError } = await supabase.from('lineas_estado')
    .select('id')
    .eq('estado_id', id)
  if (loadLinesError) throw loadLinesError

  let imagePaths = { original: oldState.imagen || null, imageMini: oldState.imagen_mini || null }
  let uploadedImagePaths = null
  let insertedLineIds = []
  let stateUpdated = false
  try {
    if (imageFile) {
      uploadedImagePaths = await uploadStateImages(id, imageFile, imageMiniFile)
      imagePaths = uploadedImagePaths
    }
    if (validLines.length) {
      const { data: insertedLines, error: insertLinesError } = await supabase.from('lineas_estado')
        .insert(validLines.map(line => ({ ...line, estado_id: id })))
        .select('id')
      if (insertLinesError) throw insertLinesError
      insertedLineIds = (insertedLines || []).map(line => line.id)
    }
    const { error: updateError } = await supabase.from('estados')
      .update({ nombre: trimmedName, tipo_estado_id: parsedTypeId, imagen: imagePaths.original, imagen_mini: imagePaths.imageMini })
      .eq('id', id)
    if (updateError) throw updateError
    stateUpdated = true

    if (oldLines?.length) {
      const { error: deleteLinesError } = await supabase.from('lineas_estado').delete().in('id', oldLines.map(line => line.id))
      if (deleteLinesError) throw deleteLinesError
    }
  } catch (error) {
    const cleanupErrors = []
    if (stateUpdated) {
      const { error: restoreError } = await supabase.from('estados')
        .update({ nombre: oldState.nombre, tipo_estado_id: oldState.tipo_estado_id, imagen: oldState.imagen, imagen_mini: oldState.imagen_mini })
        .eq('id', id)
      if (restoreError) cleanupErrors.push(restoreError)
    }
    if (insertedLineIds.length) {
      const { error: lineCleanupError } = await supabase.from('lineas_estado').delete().in('id', insertedLineIds)
      if (lineCleanupError) cleanupErrors.push(lineCleanupError)
    }
    if (uploadedImagePaths) {
      try {
        await Promise.all([removeStateImage(uploadedImagePaths.original), removeStateImage(uploadedImagePaths.imageMini)])
      } catch (cleanupError) {
        cleanupErrors.push(cleanupError)
      }
    }
    if (cleanupErrors.length) throw new Error(`${error.message || 'No se pudo actualizar el estado'}. También falló la limpieza: ${cleanupErrors.map(item => item.message).join('; ')}`)
    throw error
  }
  const oldImagePaths = [...new Set([oldState.imagen, oldState.imagen_mini].filter(path => path && path !== imagePaths.original && path !== imagePaths.imageMini))]
  if (uploadedImagePaths && oldImagePaths.length) {
    try {
      for (const path of oldImagePaths) await removeStateImage(path)
    } catch (error) {
      throw new Error(`El estado se guardó, pero no se pudo eliminar la imagen anterior: ${error.message}`)
    }
  }
  return { id, nombre: trimmedName, tipo_estado_id: parsedTypeId, imagen: imagePaths.original, imagen_mini: imagePaths.imageMini }
}

export async function deleteState(id, { image, imageMini } = {}) {
  requireSupabase()
  const { error } = await supabase.from('estados').delete().eq('id', id)
  if (error) throw error
  const paths = [...new Set([image, imageMini].filter(Boolean))]
  try {
    for (const path of paths) await removeStateImage(path)
  } catch (error) {
    throw new Error(`El estado se eliminó, pero no se pudo eliminar su imagen: ${error.message}`)
  }
}

async function updateRow(table, id, values) {
  requireSupabase()
  const { data, error } = await supabase.from(table).update(values).eq('id', id).select().maybeSingle()
  if (error) throw error
  return data
}

export function updateShiftRounding(shiftId, value) {
  return updateRow('turnos', shiftId, { redondeo: Number(value) || 0 })
}

export async function updateAccountValue(accountShiftId, value) {
  requireSupabase()
  const amount = requireNonNegativeAmount(value)
  const { data: accountLink, error: accountLinkError } = await supabase
    .from('cuentas_x_turno')
    .select('id, cuenta_id, caja_id, turnos!cuentas_x_turno_turno_id_fkey!inner(abierto)')
    .eq('id', accountShiftId)
    .single()
  if (accountLinkError) throw accountLinkError
  if (!accountLink.turnos?.abierto) throw new Error('No se puede modificar el saldo de un turno cerrado')

  const { data: account, error: accountError } = await supabase
    .from('cuentas')
    .select('tipo_cuenta_id')
    .eq('id', accountLink.cuenta_id)
    .single()
  if (accountError) throw accountError

  const { data: accountType, error: accountTypeError } = await supabase
    .from('tipos_cuenta')
    .select('es_compartido, es_deposito, ahorro')
    .eq('id', account.tipo_cuenta_id)
    .single()
  if (accountTypeError) throw accountTypeError
  if (accountType.es_compartido || accountType.es_deposito) {
    const { error } = await supabase.rpc('set_shared_account_balance', {
      p_cuenta_x_turno_id: accountShiftId,
      p_valor: amount,
    })
    if (error) throw error
    return { ...accountLink, valor: amount }
  }

  return updateRow('cuentas_x_turno', accountShiftId, {
    valor: amount,
    ...(accountType.ahorro ? { valor_actualizado_en: new Date().toISOString() } : {}),
  })
}

export async function updateAccountValueOwner(accountShiftId, ownerBoxId) {
  requireSupabase()
  const { data: currentLink, error: currentError } = await supabase
    .from('cuentas_x_turno')
    .select('id, cuenta_id, caja_id')
    .eq('id', accountShiftId)
    .single()
  if (currentError) throw currentError

  const { data: account, error: accountError } = await supabase
    .from('cuentas')
    .select('tipo_cuenta_id')
    .eq('id', currentLink.cuenta_id)
    .single()
  if (accountError) throw accountError
  const { data: accountType, error: typeError } = await supabase
    .from('tipos_cuenta')
    .select('es_compartido, es_deposito')
    .eq('id', account.tipo_cuenta_id)
    .single()
  if (typeError) throw typeError
  if (!(accountType.es_compartido || accountType.es_deposito)) {
    throw new Error('La selección de caja solo está disponible para cuentas compartidas o de depósito')
  }

  const { data: activeLinks, error: linksError } = await supabase
    .from('cuentas_x_turno')
    .select('id, turno_id, cuenta_id, caja_id, valor, turnos!cuentas_x_turno_turno_id_fkey!inner(id, caja_id, abierto)')
    .eq('cuenta_id', currentLink.cuenta_id)
    .eq('turnos.abierto', true)
  if (linksError) throw linksError

  if (ownerBoxId != null) {
    const { data: accountDetails, error: accountDetailsError } = await supabase
      .from('cuentas')
      .select('titular_id, billetera_id')
      .eq('id', currentLink.cuenta_id)
      .single()
    if (accountDetailsError) throw accountDetailsError
    const { data: boxMembership, error: membershipError } = await supabase
      .from('cuentas_x_caja')
      .select('cuenta_id')
      .eq('cuenta_id', currentLink.cuenta_id)
      .eq('caja_id', ownerBoxId)
      .maybeSingle()
    if (membershipError) throw membershipError
    if (!boxMembership) await ensureAccountBoxLink({ accountId: currentLink.cuenta_id, boxId: ownerBoxId })
    await ensureBoxMembership('titulares_x_caja', 'titular_id', accountDetails.titular_id, ownerBoxId)
    await ensureBoxMembership('billeteras_x_caja', 'billetera_id', accountDetails.billetera_id, ownerBoxId)
  }

  const { error: ownerError } = await supabase.rpc('set_shared_account_owner', {
    p_cuenta_x_turno_id: accountShiftId,
    p_caja_id: ownerBoxId,
  })
  if (ownerError) throw ownerError

  if (!activeLinks?.length) {
    throw new Error('No se encontró ningún vínculo activo para la cuenta compartida')
  }
}

async function updateAccountFlagsAndLogisticsReset(accountShiftId, field, enabled) {
  if (!['cobros', 'retiros'].includes(field)) {
    throw new Error('Campo de disponibilidad no permitido')
  }
  const checked = Boolean(enabled)
  const { data: updatedAccount, error: accountError } = await supabase
    .from('cuentas_x_turno')
    .update({ [field]: checked })
    .eq('id', accountShiftId)
    .select('id, turno_id')
    .maybeSingle()
  if (accountError) throw accountError
  if (!updatedAccount) throw new Error('No se encontró la billetera del turno seleccionado')
  if (!checked) return

  let logistics = null
  const { data: logisticsResult, error: logisticsError } = await supabase
    .from('logistica')
    .select('id')
    .eq('turno_id', updatedAccount.turno_id)
    .maybeSingle()
  if (logisticsError) throw logisticsError
  if (logisticsResult) {
    logistics = logisticsResult
  } else {
    const { data: createdLogistics, error: createLogisticsError } = await supabase
      .from('logistica')
      .insert({ turno_id: updatedAccount.turno_id })
      .select('id')
      .single()
    if (createLogisticsError) throw createLogisticsError
    logistics = createdLogistics
  }
  if (!logistics?.id) throw new Error('No se pudo vincular la logística del turno')

  const timestampField = field === 'cobros'
    ? 'ultimo_reinicio_cobros'
    : 'ultimo_reinicio_retiros'
  const now = new Date().toISOString()
  const { data: existingLine, error: existingLineError } = await supabase
    .from('lineas_logistica')
    .select('id')
    .eq('logistica_id', logistics.id)
    .eq('cuenta_x_turno_id', accountShiftId)
    .maybeSingle()
  if (existingLineError) throw existingLineError

  if (existingLine) {
    const { error: lineError } = await supabase
      .from('lineas_logistica')
      .update({
        [timestampField]: now,
        ultimo_reinicio_general: now,
      })
      .eq('id', existingLine.id)
    if (lineError) throw lineError
  } else {
    const { error: lineError } = await supabase
    .from('lineas_logistica')
      .insert({
        logistica_id: logistics.id,
        cuenta_x_turno_id: accountShiftId,
      [timestampField]: now,
      ultimo_reinicio_general: now,
        num_orden: 1,
        is_off: false,
      })
    if (lineError) throw lineError
  }
}

export function updateAccountFlags(accountShiftId, field, enabled) {
  return updateAccountFlagsAndLogisticsReset(accountShiftId, field, enabled)
}

export async function createLogisticsLine(shiftId, accountShiftId, orderNum) {
  requireSupabase()
  const { data: shift, error: shiftError } = await supabase
    .from('turnos')
    .select('id')
    .eq('id', shiftId)
    .eq('abierto', true)
    .maybeSingle()
  if (shiftError) throw shiftError
  if (!shift) throw new Error('La logística solo se puede modificar en el turno abierto actual')

  const { data: accountLink, error: accountError } = await supabase
    .from('cuentas_x_turno')
    .select('id')
    .eq('id', accountShiftId)
    .eq('turno_id', shiftId)
    .maybeSingle()
  if (accountError) throw accountError
  if (!accountLink) throw new Error('La billetera no pertenece al turno abierto actual')

  const { data: logistics, error: logisticsError } = await supabase
    .from('logistica')
    .upsert({ turno_id: shiftId }, { onConflict: 'turno_id' })
    .select('id')
    .single()
  if (logisticsError) throw logisticsError

  const { data: existing, error: existingError } = await supabase
    .from('lineas_logistica')
    .select('id')
    .eq('logistica_id', logistics.id)
    .eq('cuenta_x_turno_id', accountShiftId)
    .maybeSingle()
  if (existingError) throw existingError
  if (existing) return updateRow('lineas_logistica', existing.id, { is_off: false, num_orden: orderNum })

  const { data, error } = await supabase.from('lineas_logistica').insert({
    logistica_id: logistics.id,
    cuenta_x_turno_id: accountShiftId,
    num_orden: orderNum,
    is_off: false,
  }).select().single()
  if (error) throw error
  return data
}

export function updateLogisticsLine(lineId, values) {
  const allowedFields = ['aclaracion', 'ultimo_reinicio_general', 'ultimo_reinicio_cobros', 'ultimo_reinicio_retiros', 'is_off', 'num_orden']
  const invalidField = Object.keys(values).find(field => !allowedFields.includes(field))
  if (invalidField) throw new Error('Campo de logística no permitido')
  return updateRow('lineas_logistica', lineId, values)
}

export function updateChipFinal(chipId, value) {
  const finalValue = value == null ? null : Number(value)
  if (finalValue != null && (!Number.isFinite(finalValue) || finalValue < 0)) {
    throw new Error('La ficha final debe ser un valor igual o mayor a cero')
  }
  return updateRow('fichas', chipId, { fichas_final: finalValue })
}

export function updateAdvertisingLine(lineId, field, value) {
  if (!['total_llegados', 'nuevos', 'repetidos'].includes(field)) {
    throw new Error('Campo de publicidad no permitido')
  }
  const amount = Number(value)
  if (!Number.isInteger(amount) || amount < 0) throw new Error('Ingresá una cantidad igual o mayor a cero')
  return updateAdvertisingCount(lineId, field, amount)
}

async function updateAdvertisingCount(lineId, field, value) {
  requireSupabase()
  const { data: current, error: readError } = await supabase
    .from('lineas_publicidad')
    .select('total_llegados, nuevos, repetidos')
    .eq('id', lineId)
    .single()
  if (readError) throw readError

  const counts = { ...current, [field]: value }
  return updateRow('lineas_publicidad', lineId, {
    [field]: value,
    sin_respuesta: counts.total_llegados - counts.nuevos - counts.repetidos,
  })
}

export async function updateAdvertisingDistribution(lineId, boxId, value) {
  requireSupabase()
  const amount = Number(value)
  if (!Number.isInteger(amount) || amount < 0) throw new Error('Ingresá una cantidad igual o mayor a cero')

  const { error } = await supabase.from('lineas_publicidad_x_caja').upsert({
    caja_id: boxId,
    linea_publicidad_id: lineId,
    num_derivado: amount,
  }, { onConflict: 'caja_id,linea_publicidad_id' })
  if (error) throw error

  const { data: distributions, error: distributionsError } = await supabase
    .from('lineas_publicidad_x_caja')
    .select('num_derivado')
    .eq('linea_publicidad_id', lineId)
  if (distributionsError) throw distributionsError

  const total = (distributions || []).reduce((sum, item) => sum + Number(item.num_derivado || 0), 0)
  return updateRow('lineas_publicidad', lineId, { total_derivados: total })
}

async function recalculateBonusTotals(bonusId) {
  const { data: lines, error: linesError } = await supabase
    .from('lineas_bonos')
    .select('valor, recuperado, es_publicidad')
    .eq('bono_id', bonusId)
  if (linesError) throw linesError

  const totals = (lines || []).reduce((sum, line) => {
    const cents = Math.round(Number(line.valor || 0) * 100)
    if (line.recuperado) sum.recovered += cents
    else if (line.es_publicidad) sum.publicity += cents
    else sum.granted += cents
    return sum
  }, { granted: 0, recovered: 0, publicity: 0 })

  const { error } = await supabase.from('bonos').update({
    total_otorgado: totals.granted / 100,
    total_recuperado: totals.recovered / 100,
    total_publicidad: totals.publicity / 100,
    numero_bonos: lines?.length || 0,
  }).eq('id', bonusId)
  if (error) throw error
}

function bonusTypeFields(type) {
  if (!['granted', 'recovered', 'publicity'].includes(type)) {
    throw new Error('Tipo de bono no válido')
  }
  return { recuperado: type === 'recovered', es_publicidad: type === 'publicity' }
}

function bonusPlatformOrigin(value) {
  if (value == null || value === '') return null
  const platformOrigin = Number(value)
  if (![1, 2].includes(platformOrigin)) throw new Error('Plataforma de origen del bono no válida')
  return platformOrigin
}

function bonusLoadAmount(value) {
  if (value == null || value === '') return null
  const amount = Number(value)
  if (!Number.isFinite(amount)) {
    throw new Error('El monto de la carga del bono no es válido')
  }
  return roundAmountToCents(amount)
}

export async function createBonusLine(shiftId, { value, loadValue = null, type = 'granted', notes, bonusId, platformOrigin = null }) {
  requireSupabase()
  if (bonusId == null) {
    const { data: bonus, error: bonusError } = await supabase.from('bonos')
      .upsert({ turno_id: shiftId }, { onConflict: 'turno_id' })
      .select('id')
      .single()
    if (bonusError) throw bonusError
    bonusId = bonus.id
  }
  const { data, error } = await supabase.from('lineas_bonos').insert({
    bono_id: bonusId,
    valor: Math.max(0, Number(value) || 0),
    monto_carga: bonusLoadAmount(loadValue),
    ...bonusTypeFields(type),
    plataforma_origen: bonusPlatformOrigin(platformOrigin),
    notas: notes?.trim() || null,
  }).select().single()
  if (error) throw error
  await recalculateBonusTotals(bonusId)
  return data
}

export async function updateBonusLine(id, { type, notes, value, loadValue, platformOrigin }) {
  const values = {}
  if (type !== undefined) Object.assign(values, bonusTypeFields(type))
  if (notes !== undefined) values.notas = notes?.trim() || null
  if (value !== undefined) values.valor = Math.max(0, Number(value) || 0)
  if (loadValue !== undefined) values.monto_carga = bonusLoadAmount(loadValue)
  if (platformOrigin !== undefined) values.plataforma_origen = bonusPlatformOrigin(platformOrigin)
  const line = await updateRow('lineas_bonos', id, values)
  await recalculateBonusTotals(line.bono_id)
  return line
}

export async function deleteBonusLine(id) {
  requireSupabase()
  const { data: line, error: loadError } = await supabase.from('lineas_bonos').select('id, bono_id').eq('id', id).single()
  if (loadError) throw loadError
  const { error } = await supabase.from('lineas_bonos').delete().eq('id', id)
  if (error) throw error
  await recalculateBonusTotals(line.bono_id)
}

export async function createTip(shiftId, { value, user, notes }) {
  requireSupabase()
  const amount = requireNonNegativeAmount(value)
  const { data, error } = await supabase.from('propinas').insert({ turno_id: shiftId, monto: amount, usuario_texto: user?.trim() || null, notas: notes?.trim() || null }).select().single()
  if (error) throw error
  return data
}

export async function updateTipLine(id, { user, value, notes }) {
  const values = {}
  if (user !== undefined) values.usuario_texto = user?.trim() || null
  if (value !== undefined) values.monto = requireNonNegativeAmount(value)
  if (notes !== undefined) values.notas = notes?.trim() || null
  return updateRow('propinas', id, values)
}

export async function deleteTipLine(id) {
  requireSupabase()
  const { error } = await supabase.from('propinas').delete().eq('id', id)
  if (error) throw error
}

export async function createExpense(shiftId, { typeId, value, notes }) {
  requireSupabase()
  if (!typeId) throw new Error('Seleccioná un tipo de gasto')
  const amount = requireNonNegativeAmount(value)
  const { data, error } = await supabase.from('gastos').insert({ turno_id: shiftId, tipo_gasto_id: typeId, monto: amount, notas: notes?.trim() || null }).select().single()
  if (error) throw error
  return data
}

export async function updateExpenseLine(id, { typeId, value, notes }) {
  const values = {}
  if (typeId !== undefined) values.tipo_gasto_id = typeId
  if (value !== undefined) {
    const amount = Number(value)
    if (!Number.isFinite(amount) || amount < 0) throw new Error('El monto del gasto no puede ser negativo')
    values.monto = amount
  }
  if (notes !== undefined) values.notas = notes?.trim() || null
  return updateRow('gastos', id, values)
}

export async function deleteExpenseLine(id) {
  requireSupabase()
  const { error } = await supabase.from('gastos').delete().eq('id', id)
  if (error) throw error
}

export async function createTaCharge(shiftId, { value, user, notes }) {
  requireSupabase()
  const amount = requireFiniteAmount(value)
  const { data, error } = await supabase.from('cargas_ta').insert({
    turno_id: shiftId,
    usuario_texto: user?.trim() || null,
    monto: amount,
    notas: notes?.trim() || null,
  }).select().single()
  if (error) throw error
  return data
}

export async function updateTaChargeLine(id, { user, value, notes }) {
  const values = {}
  if (user !== undefined) values.usuario_texto = user?.trim() || null
  if (value !== undefined) values.monto = requireFiniteAmount(value)
  if (notes !== undefined) values.notas = notes?.trim() || null
  return updateRow('cargas_ta', id, values)
}

export async function deleteTaChargeLine(id) {
  requireSupabase()
  const { error } = await supabase.from('cargas_ta').delete().eq('id', id)
  if (error) throw error
}

export async function createFoundMoney({ accountShiftId, value, notes }) {
  requireSupabase()
  const amount = requireFiniteAmount(value)
  const { data, error } = await supabase.from('dinero_encontrado').insert({
    cuenta_x_turno_id: accountShiftId,
    monto: amount,
    notas: notes?.trim() || null,
  }).select().single()
  if (error) throw error
  return data
}

export async function updateFoundMoneyLine(id, { accountShiftId, value, notes }) {
  const values = {}
  if (accountShiftId !== undefined) values.cuenta_x_turno_id = accountShiftId
  if (value !== undefined) values.monto = requireFiniteAmount(value)
  if (notes !== undefined) values.notas = notes?.trim() || null
  return updateRow('dinero_encontrado', id, values)
}

export async function deleteFoundMoneyLine(id) {
  requireSupabase()
  const { error } = await supabase.from('dinero_encontrado').delete().eq('id', id)
  if (error) throw error
}

export async function saveShiftNotes(shiftId, { general, inheritable }) {
  requireSupabase()
  const { data, error } = await supabase.from('notas_turno').upsert({
    turno_id: shiftId,
    nota_general: general?.trim() || null,
    nota_heredable: inheritable?.trim() || null,
  }, { onConflict: 'turno_id' }).select().single()
  if (error) throw error
  return data
}

export async function createTransferMovement(shiftId, { fromBoxId, toBoxId, destinationShiftId, accountShiftId, value, notes, savings }) {
  requireSupabase()
  if (String(fromBoxId) === String(toBoxId)) throw new Error('Elegí dos cajas distintas')
  const { data, error } = await supabase.from('movimientos').insert({
    turno_id: shiftId,
    caja_desde_id: fromBoxId,
    caja_hasta_id: toBoxId,
    turno_destino_id: savings ? null : destinationShiftId,
    cuenta_x_turno_id: accountShiftId,
    monto: Number(value) || 0,
    notas: notes?.trim() || null,
    es_ahorro: Boolean(savings),
  }).select().single()
  if (error) throw error
  return data
}

export async function updateSavingsMovement(id, { fromBoxId, toBoxId, accountShiftId, value, notes }) {
  requireSupabase()
  if (String(fromBoxId) === String(toBoxId)) throw new Error('Elegí dos cajas distintas')
  if (accountShiftId == null) throw new Error('Seleccioná una billetera de ahorro')
  const amount = requireNonNegativeAmount(value)
  if (amount <= 0) throw new Error('Ingresá un monto mayor a cero')
  const { data, error } = await supabase.from('movimientos').update({
    caja_desde_id: fromBoxId,
    caja_hasta_id: toBoxId,
    cuenta_x_turno_id: accountShiftId,
    monto: amount,
    notas: notes?.trim() || null,
  }).eq('id', id).eq('es_ahorro', true).select().maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No se encontró el movimiento de ahorro')
  return data
}

export async function deleteSavingsMovement(id) {
  requireSupabase()
  const { data, error } = await supabase.from('movimientos').delete()
    .eq('id', id)
    .eq('es_ahorro', true)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No se encontró el movimiento de ahorro')
}

export async function updateTransferMovement(id, { originShiftId, fromBoxId, destinationShiftId, toBoxId, accountShiftId, value }) {
  requireSupabase()
  if (originShiftId == null || destinationShiftId == null || accountShiftId == null) {
    throw new Error('Seleccioná turnos abiertos de origen y destino')
  }
  if (String(fromBoxId) === String(toBoxId)) throw new Error('Elegí dos cajas distintas')
  const amount = requireNonNegativeAmount(value)
  if (amount <= 0) throw new Error('Ingresá un monto mayor a cero')
  const { data, error } = await supabase.from('movimientos').update({
    turno_id: originShiftId,
    caja_desde_id: fromBoxId,
    turno_destino_id: destinationShiftId,
    caja_hasta_id: toBoxId,
    cuenta_x_turno_id: accountShiftId,
    monto: amount,
  }).eq('id', id).eq('es_ahorro', false).is('tarea_x_turno_id', null).select().maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No se pudo actualizar: el turno de origen puede estar cerrado o faltan aplicar las políticas de movimientos en Supabase')
  return data
}

export async function deleteTransferMovement(id) {
  requireSupabase()
  const { data, error } = await supabase.from('movimientos').delete()
    .eq('id', id)
    .eq('es_ahorro', false)
    .is('tarea_x_turno_id', null)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No se pudo eliminar: el turno de origen puede estar cerrado o faltan aplicar las políticas de movimientos en Supabase')
}

export async function createChipLoad(chipId, value) {
  requireSupabase()
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Ingresá un monto mayor a cero')
  const { data, error } = await supabase.rpc('create_chip_load', {
    p_chip_id: chipId,
    p_value: amount,
  })
  if (error) throw error
  return data
}

function colorHex(color) {
  const palette = {
    teal: '#72d7ca',
    blue: '#82b8ff',
    green: '#83d5a2',
    orange: '#f5ad69',
    pink: '#ed9fc1',
    red: '#ef8888',
    yellow: '#e8d477',
    violet: '#c2a0ed',
    slate: '#aebdca',
  }
  return palette[color] || '#72d7ca'
}

async function ensureColor(name, color = 'teal') {
  requireSupabase()
  const { data: existing, error: findError } = await supabase.from('colores').select('id, hex').eq('nombre', name).limit(1).maybeSingle()
  if (findError) throw findError
  if (existing) {
    const hex = colorHex(color)
    if (existing.hex?.toLowerCase() !== hex.toLowerCase()) {
      const { error: updateError } = await supabase.from('colores').update({ hex }).eq('id', existing.id)
      if (updateError) throw updateError
    }
    return existing.id
  }
  const { data, error } = await supabase.from('colores').insert({ nombre: name, hex: colorHex(color) }).select('id').single()
  if (error) throw error
  return data.id
}

export async function createBox({ name, colorId = null }) {
  requireSupabase()
  const { data, error } = await supabase.from('cajas').insert({ nombre: name.trim(), color_id: colorId, es_publicidad: false }).select().single()
  if (error) throw error
  return data
}

export async function updateBox(id, { name, colorId = null }) {
  requireSupabase()
  const { data, error } = await supabase.from('cajas').update({ nombre: name.trim(), color_id: colorId }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteBox(id) {
  requireSupabase()
  const { error } = await supabase.from('cajas').delete().eq('id', id)
  if (error) throw error
}

function normalizeEntityName(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

function isReservedPlaceholderName(value) {
  const normalized = normalizeEntityName(value).toLowerCase()
  return normalized === 'nuevo titular' || normalized === 'nueva billetera'
}

function nextAvailableOrderNumber(rows = []) {
  const numbers = rows
    .map((row) => Number(row.orden_num))
    .filter((value) => Number.isFinite(value) && value > 0)

  return Math.max(0, ...numbers) + 1
}

async function persistEntityOrder(table, orderedRows) {
  const maxOrder = Math.max(0, ...orderedRows.map((row) => Number(row.orden_num) || 0))
  const temporaryStart = maxOrder + orderedRows.length + 1

  for (const [index, row] of orderedRows.entries()) {
    const { error } = await supabase.from(table).update({ orden_num: temporaryStart + index }).eq('id', row.id)
    if (error) throw error
  }

  for (const [index, row] of orderedRows.entries()) {
    const { error } = await supabase.from(table).update({ orden_num: index + 1 }).eq('id', row.id)
    if (error) throw error
  }
}

async function reindexEntityOrders(table, rows = []) {
  requireSupabase()
  const ordered = [...rows]
    .filter((row) => !Boolean(row.is_off))
    .sort((left, right) => {
      const leftValue = Number(left.orden_num) || Number.MAX_SAFE_INTEGER
      const rightValue = Number(right.orden_num) || Number.MAX_SAFE_INTEGER
      return leftValue - rightValue || Number(left.id) - Number(right.id)
    })
    .map((row, index) => ({ id: row.id, orden_num: index + 1 }))

  await persistEntityOrder(table, ordered)

  return ordered
}

export async function reorderEntityOrder(table, orderedIds = []) {
  requireSupabase()
  if (!orderedIds.length) return []

  const { data: rows = [], error } = await supabase
    .from(table)
    .select('id, orden_num, is_off')
    .eq('is_off', false)
    .order('orden_num', { ascending: true })
    .order('id', { ascending: true })

  if (error) throw error

  const byId = new Map((rows || []).map((row) => [String(row.id), row]))
  const includedIds = new Set(orderedIds.map(String))
  const orderedRows = orderedIds.map((id) => byId.get(String(id))).filter(Boolean)
  orderedRows.push(...rows.filter((row) => !includedIds.has(String(row.id))))
  await persistEntityOrder(table, orderedRows)

  return orderedRows.map((row) => row.id)
}

async function ensureHolderWalletCombination({ holderId, walletId, boxId = null, shiftId = null, active = false }) {
  requireSupabase()
  if (!holderId || !walletId) return null
  const account = await createAccount({ holderId, walletId, active })
  if (boxId) {
    await ensureAccountBoxLink({ accountId: account.id, boxId })
  }
  if (boxId && shiftId) {
    await setAccountAvailability({ shiftId, boxId, accountId: account.id, enabled: Boolean(active), value: 0, canCollect: false, canWithdraw: false })
  }
  return account
}

async function ensureBoxMembership(table, entityColumn, entityId, boxId) {
  const { error } = await supabase.from(table).upsert(
    { [entityColumn]: entityId, caja_id: boxId },
    { onConflict: `${entityColumn},caja_id`, ignoreDuplicates: true },
  )
  if (error) throw error
}

async function getBoxMembershipIds(table, entityColumn, boxId) {
  const { data, error } = await supabase.from(table).select(entityColumn).eq('caja_id', boxId)
  if (error) throw error
  return [...new Set((data || []).map(link => link[entityColumn]))]
}

async function ensureHolderAccountsForBox(holderId, boxId, shiftId) {
  const walletIds = await getBoxMembershipIds('billeteras_x_caja', 'billetera_id', boxId)
  if (!walletIds.length) return
  const { data: wallets, error } = await supabase.from('billeteras').select('id').in('id', walletIds).eq('is_off', false)
  if (error) throw error
  for (const wallet of wallets || []) {
    await ensureHolderWalletCombination({ holderId, walletId: wallet.id, boxId, shiftId, active: false })
  }
}

async function ensureWalletAccountsForBox(walletId, boxId, shiftId) {
  const holderIds = await getBoxMembershipIds('titulares_x_caja', 'titular_id', boxId)
  if (!holderIds.length) return
  const { data: holders, error } = await supabase.from('titulares').select('id').in('id', holderIds).eq('is_off', false)
  if (error) throw error
  for (const holder of holders || []) {
    await ensureHolderWalletCombination({ holderId: holder.id, walletId, boxId, shiftId, active: false })
  }
}

export async function createHolder({ name, boxId = null, shiftId = null }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del titular no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para el titular')

  const { data: activeRows = [], error: listError } = await supabase
    .from('titulares')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)
    .order('orden_num', { ascending: true })
    .order('id', { ascending: true })

  if (listError) throw listError

  const existing = activeRows.find((row) => normalizeEntityName(row.nombre) === trimmedName)
  if (existing) {
    const { data, error } = await supabase
      .from('titulares')
      .update({ nombre: trimmedName, is_off: false, orden_num: Number(existing.orden_num) || nextAvailableOrderNumber(activeRows) })
      .eq('id', existing.id)
      .select()
      .maybeSingle()
    if (error) throw error
    if (boxId) {
      await ensureBoxMembership('titulares_x_caja', 'titular_id', data.id, boxId)
      await ensureHolderAccountsForBox(data.id, boxId, shiftId)
    }
    return data
  }

  const { data, error } = await supabase
    .from('titulares')
    .insert({ nombre: trimmedName, orden_num: nextAvailableOrderNumber(activeRows), is_off: false })
    .select()
    .maybeSingle()

  if (error) throw error

  if (boxId) {
    await ensureBoxMembership('titulares_x_caja', 'titular_id', data.id, boxId)
    await ensureHolderAccountsForBox(data.id, boxId, shiftId)
  }

  return data
}

export async function updateHolder(id, { name, orderNum = null }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del titular no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para el titular')

  const { data: activeRows = [], error: listError } = await supabase
    .from('titulares')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)

  if (listError) throw listError

  const duplicate = activeRows.find((row) => row.id !== id && normalizeEntityName(row.nombre) === trimmedName)
  if (duplicate) {
    const { error: disableError } = await supabase.from('titulares').update({ is_off: true }).eq('id', id)
    if (disableError) throw disableError
    return duplicate
  }

  const nextOrder = orderNum !== null && orderNum !== undefined ? Number(orderNum) : Number(activeRows.find((row) => row.id === id)?.orden_num || nextAvailableOrderNumber(activeRows))
  const { data, error } = await supabase
    .from('titulares')
    .update({ nombre: trimmedName, orden_num: nextOrder, is_off: false })
    .eq('id', id)
    .select()
    .maybeSingle()

  if (error) throw error
  return data
}

export async function deleteHolder(id) {
  requireSupabase()
  const { data: activeRows = [], error: listError } = await supabase
    .from('titulares')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)
    .order('orden_num', { ascending: true })
    .order('id', { ascending: true })

  if (listError) throw listError

  const { error } = await supabase
    .from('titulares')
    .update({ is_off: true })
    .eq('id', id)

  if (error) throw error

  const remaining = activeRows.filter((row) => row.id !== id)
  await reindexEntityOrders('titulares', remaining)
  return { id }
}

export async function createSalaryHolder({ name }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del titular no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para el titular')

  const activeHolders = await query(
    'titulares_sueldo',
    'id, nombre, orden_num',
    request => request.eq('is_off', false).order('orden_num', { ascending: true }).order('id', { ascending: true }),
  )
  if (activeHolders.some(holder => normalizeEntityName(holder.nombre).toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error('Ya existe un titular de sueldo con ese nombre')
  }

  const { data: holder, error: holderError } = await supabase
    .from('titulares_sueldo')
    .insert({ nombre: trimmedName, orden_num: nextAvailableOrderNumber(activeHolders), is_off: false })
    .select()
    .single()
  if (holderError) throw holderError

  const { error: accountError } = await supabase
    .from('cuentas_sueldo')
    .insert({ titular_sueldo_id: holder.id, activa: false })
  if (accountError) {
    const { error: rollbackError } = await supabase.from('titulares_sueldo').delete().eq('id', holder.id)
    if (rollbackError) {
      throw new Error(`${accountError.message}. No se pudo revertir el titular creado: ${rollbackError.message}`)
    }
    throw accountError
  }

  return holder
}

export async function updateSalaryHolder(id, { name, orderNum = null }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del titular no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para el titular')

  const activeHolders = await query('titulares_sueldo', 'id, nombre, orden_num', request => request.eq('is_off', false))
  if (activeHolders.some(holder => String(holder.id) !== String(id) && normalizeEntityName(holder.nombre).toLowerCase() === trimmedName.toLowerCase())) {
    throw new Error('Ya existe un titular de sueldo con ese nombre')
  }

  const nextOrder = orderNum != null ? Number(orderNum) : Number(activeHolders.find(holder => String(holder.id) === String(id))?.orden_num || nextAvailableOrderNumber(activeHolders))
  const { data, error } = await supabase
    .from('titulares_sueldo')
    .update({ nombre: trimmedName, orden_num: nextOrder, is_off: false })
    .eq('id', id)
    .select()
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('El titular de sueldo ya no existe')
  return data
}

export async function updateSalaryAccount(id, changes) {
  requireSupabase()
  const values = {}
  if (Object.prototype.hasOwnProperty.call(changes, 'alias')) values.alias = String(changes.alias ?? '').trim()
  if (Object.prototype.hasOwnProperty.call(changes, 'cuil')) values.cuil = String(changes.cuil ?? '').trim()
  if (Object.prototype.hasOwnProperty.call(changes, 'password')) values.patron = String(changes.password ?? '').trim()
  if (Object.prototype.hasOwnProperty.call(changes, 'notes')) values.notas = String(changes.notes ?? '').trim()
  if (Object.prototype.hasOwnProperty.call(changes, 'meta')) values.meta = roundAmountToCents(requireNonNegativeAmount(changes.meta))
  if (Object.prototype.hasOwnProperty.call(changes, 'active')) values.activa = Boolean(changes.active)
  if (!Object.keys(values).length) throw new Error('No hay cambios para guardar en la cuenta de sueldo')
  const updatedAccount = await updateRow('cuentas_sueldo', id, values)
  if (!updatedAccount) throw new Error('La cuenta de sueldo ya no existe o no se pudo actualizar')
  return updatedAccount
}

export async function saveSalaryAccountAssignment(id, {
  mode,
  boxId = null,
  shiftTypeId = null,
  weekdays = [],
}) {
  requireSupabase()
  const { error } = await supabase.rpc('save_salary_account_assignment', {
    p_cuenta_sueldo_id: id,
    p_modo_asignacion: mode,
    p_caja_id: boxId,
    p_tipo_turno_id: shiftTypeId,
    p_dias_franquero: weekdays.map(day => ({
      dia_semana: Number(day.weekday),
      dia_turno_id: day.dayShiftId ? Number(day.dayShiftId) : null,
    })),
  })
  if (error) throw error
}

export async function extractSalary(valueLinkId, value) {
  requireSupabase()
  const amount = roundAmountToCents(requireFiniteAmount(value))
  if (amount === 0) throw new Error('El monto a extraer no puede ser cero')
  const { data, error } = await supabase.rpc('extract_salary', {
    p_cuenta_sueldo_id: valueLinkId,
    p_monto: amount,
  })
  if (error) throw error
  return Array.isArray(data) ? data[0] : data
}

export async function resetSalaryQuincena() {
  requireSupabase()
  const { data, error } = await supabase.rpc('reset_salary_quincena')
  if (error) throw error
  return Number(data || 0)
}

export async function updateSalaryAccountValue(valueLinkId, value) {
  requireSupabase()
  const amount = roundAmountToCents(requireNonNegativeAmount(value))
  const { data: valueLink, error } = await supabase
    .from('cuentas_sueldo_x_turno')
    .select('id, cuenta_sueldo_id, turnos!inner(abierto)')
    .eq('id', valueLinkId)
    .single()
  if (error) throw error
  if (!valueLink.turnos?.abierto) throw new Error('No se puede modificar una cuenta de un turno cerrado')

  const { data: sharedValue, error: sharedValueError } = await supabase
    .from('valores_sueldo_compartidos')
    .upsert({
      cuenta_sueldo_id: valueLink.cuenta_sueldo_id,
      valor: amount,
      actualizado_en: new Date().toISOString(),
    }, { onConflict: 'cuenta_sueldo_id' })
    .select()
    .single()
  if (sharedValueError) throw sharedValueError

  return sharedValue
}

async function resolveSalaryAccountForShift(shiftId) {
  const { data: shift, error: shiftError } = await supabase.from('turnos')
    .select('id, caja_id, dia_turno_id, dias_turno(tipo_turno_id, dia_semana, hora_inicio, tipos_turno(nombre))')
    .eq('id', shiftId)
    .single()
  if (shiftError) throw shiftError
  const day = shift.dias_turno
  if (!day) return null

  let franchiseDayId = shift.dia_turno_id
  const shiftTypeName = String(day.tipos_turno?.nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
  const startHour = Number.parseInt(String(day.hora_inicio || '').split(':')[0], 10)
  const isEarlyNight = shiftTypeName.includes('noche')
    && Number.isInteger(startHour)
    && startHour >= 0
    && startHour < 8

  if (isEarlyNight) {
    const weekday = Number(day.dia_semana)
    if (Number.isInteger(weekday) && weekday >= 1 && weekday <= 7) {
      const previousWeekday = weekday === 1 ? 7 : weekday - 1
      const { data: previousDay, error: previousDayError } = await supabase.from('dias_turno')
        .select('id')
        .eq('tipo_turno_id', day.tipo_turno_id)
        .eq('dia_semana', previousWeekday)
        .maybeSingle()
      if (previousDayError) throw previousDayError
      if (previousDay?.id != null) franchiseDayId = previousDay.id
    }
  }

  const [accounts, franchiseRows] = await Promise.all([
    query('cuentas_sueldo', 'id, titular_sueldo_id, modo_asignacion, caja_id, tipo_turno_id, titulares_sueldo!inner(nombre, is_off)', request => request
      .eq('activa', true)
      .eq('titulares_sueldo.is_off', false)),
    query('cuentas_sueldo_franquero', 'cuenta_sueldo_id, es_franco, dia_turno_id', request => (
      request.eq('dia_turno_id', franchiseDayId)
    )),
  ])
  const accountById = new Map(accounts.map(account => [String(account.id), account]))
  const franchiseAccount = franchiseRows
    .filter(row => !row.es_franco)
    .map(row => accountById.get(String(row.cuenta_sueldo_id)))
    .find(account => account?.modo_asignacion === 'franquero')
  if (franchiseAccount) {
    return {
      id: franchiseAccount.id,
      holderName: franchiseAccount.titulares_sueldo?.nombre || 'Titular',
    }
  }

  const fixedAccount = accounts.find(account => (
    account.modo_asignacion === 'fijo'
      && String(account.caja_id) === String(shift.caja_id)
      && String(account.tipo_turno_id) === String(day.tipo_turno_id)
  ))
  return fixedAccount
    ? { id: fixedAccount.id, holderName: fixedAccount.titulares_sueldo?.nombre || 'Titular' }
    : null
}

async function resolveSalaryAccountById(accountId) {
  const accounts = await query(
    'cuentas_sueldo',
    'id, titulares_sueldo!inner(nombre)',
    request => request.eq('id', accountId),
  )
  const account = accounts[0]
  if (!account) throw new Error('La cuenta sueldo seleccionada ya no existe')
  return {
    id: account.id,
    holderName: account.titulares_sueldo?.nombre || 'Titular',
  }
}

function getSalaryTaskBaseTitle(task) {
  const suffix = ` - (${task.titular_sueldo_nombre || 'Sin titular asignado'})`
  return task.titulo.endsWith(suffix)
    ? task.titulo.slice(0, -suffix.length)
    : task.titulo
}

async function ensureShiftTasks(shiftId, boxId) {
  const tasks = await query('tareas', 'id, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo, tipos_turno_ids', request => request
    .eq('caja_id', boxId)
    .eq('activa', true)
    .order('id', { ascending: true }))
  if (!tasks.length) return

  const { data: shift, error: shiftError } = await supabase.from('turnos')
    .select('id, dias_turno!inner(tipo_turno_id)')
    .eq('id', shiftId)
    .single()
  if (shiftError) throw shiftError
  const shiftTypeId = Number(shift.dias_turno?.tipo_turno_id)
  const applicableTasks = tasks.filter(task => (
    task.tipos_turno_ids == null
    || task.tipos_turno_ids.some(typeId => Number(typeId) === shiftTypeId)
  ))
  if (!applicableTasks.length) return

  const salaryAssignment = applicableTasks.some(task => task.es_sueldo)
    ? await resolveSalaryAccountForShift(shiftId)
    : null

  const { error } = await supabase.from('tareas_x_turno').upsert(
    applicableTasks.map(task => ({
      turno_id: shiftId,
      tarea_id: task.id,
      titulo: task.es_sueldo
        ? `${task.titulo} - (${salaryAssignment?.holderName || 'Sin titular asignado'})`
        : task.titulo,
      alias: task.alias,
      titular: task.titular,
      monto_a_transferir: task.monto_a_transferir,
      es_ahorro: task.es_ahorro,
      cuenta_ahorro_id: task.cuenta_ahorro_id,
      es_sueldo: task.es_sueldo,
      cobro_directo: task.es_sueldo && task.cobro_directo,
      cuenta_sueldo_id: task.es_sueldo ? salaryAssignment?.id ?? null : null,
      titular_sueldo_nombre: task.es_sueldo ? salaryAssignment?.holderName ?? null : null,
      cuenta_sueldo_asignacion_manual: false,
    })),
    { onConflict: 'turno_id,tarea_id', ignoreDuplicates: true },
  )
  if (error) throw error

  const salaryTaskIds = applicableTasks.filter(task => task.es_sueldo).map(task => task.id)
  if (salaryTaskIds.length) {
    const { data: taskLines, error: taskLinesError } = await supabase.from('tareas_x_turno')
      .select('id, tarea_id, completada, titulo, cuenta_sueldo_id, titular_sueldo_nombre, cuenta_sueldo_asignacion_manual')
      .eq('turno_id', shiftId)
      .in('tarea_id', salaryTaskIds)
      .eq('eliminada', false)
      .eq('completada', false)
    if (taskLinesError) throw taskLinesError
    const titleById = new Map(applicableTasks.map(task => [String(task.id), task.titulo]))
    const updates = await Promise.all((taskLines || []).filter(line => !line.cuenta_sueldo_asignacion_manual).map(line => {
      const baseTitle = titleById.get(String(line.tarea_id))
      if (!baseTitle) return Promise.resolve({ error: null })
      const nextTitle = `${baseTitle} - (${salaryAssignment?.holderName || 'Sin titular asignado'})`
      const nextAccountId = salaryAssignment?.id ?? null
      const nextHolderName = salaryAssignment?.holderName ?? null
      if (
        line.titulo === nextTitle
        && String(line.cuenta_sueldo_id) === String(nextAccountId)
        && line.titular_sueldo_nombre === nextHolderName
      ) return Promise.resolve({ error: null })
      return supabase.from('tareas_x_turno').update({
        titulo: nextTitle,
        cuenta_sueldo_id: nextAccountId,
        titular_sueldo_nombre: nextHolderName,
      }).eq('id', line.id)
    }))
    const failedUpdate = updates.find(result => result.error)
    if (failedUpdate) throw failedUpdate.error
  }
}

function getCalendarDateInBuenosAires(timestamp) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp))
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function formatTaskOriginDate(date) {
  const [year, month, day] = String(date).split('-')
  if (!year || !month || !day) throw new Error('No se pudo determinar la fecha original de la tarea')
  return `${day}/${month}`
}

function getPreviousTaskBaseTitle(task) {
  const title = task.es_sueldo ? getSalaryTaskBaseTitle(task) : task.titulo
  return task.origen_tarea_x_turno_id == null
    ? title
    : title.replace(/\s\((?:Turno Anterior|\d{2}\/\d{2} - .+)\)$/, '')
}

async function ensurePreviousPendingShiftTasks(shiftId, previousShift) {
  const previousShiftId = previousShift.id
  const [previousTasks, existingCopies] = await Promise.all([
    query('tareas_x_turno', 'id, origen_tarea_x_turno_id, fecha_turno_origen, nombre_turno_origen, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo, cuenta_sueldo_id, titular_sueldo_nombre, cuenta_sueldo_asignacion_manual, monto, notas', request => request
      .eq('turno_id', previousShiftId)
      .eq('completada', false)
      .eq('ignorada', false)
      .eq('eliminada', false)
      .order('id', { ascending: true })),
    query('tareas_x_turno', 'origen_tarea_x_turno_id', request => request
      .eq('turno_id', shiftId)
      .not('origen_tarea_x_turno_id', 'is', null)),
  ])
  const existingOriginIds = new Set(existingCopies.map(task => String(task.origen_tarea_x_turno_id)))
  const copies = previousTasks
    .filter(task => !existingOriginIds.has(String(task.id)))
    .map(task => {
      const originDate = task.fecha_turno_origen || getCalendarDateInBuenosAires(previousShift.fecha_hora_inicio)
      const originShiftName = task.nombre_turno_origen || previousShift.dias_turno?.tipos_turno?.nombre
      if (!originShiftName) throw new Error('No se pudo determinar el turno original de la tarea')
      const title = getPreviousTaskBaseTitle(task)
      const carryLabel = task.origen_tarea_x_turno_id == null
        ? 'Turno Anterior'
        : `${formatTaskOriginDate(originDate)} - ${originShiftName}`
      return {
        turno_id: shiftId,
        tarea_id: null,
        origen_tarea_x_turno_id: task.id,
        fecha_turno_origen: originDate,
        nombre_turno_origen: originShiftName,
        titulo: task.es_sueldo
          ? `${title} (${carryLabel}) - (${task.titular_sueldo_nombre || 'Sin titular asignado'})`
          : `${title} (${carryLabel})`,
        alias: task.alias,
        titular: task.titular,
        monto_a_transferir: task.monto_a_transferir,
        es_ahorro: task.es_ahorro,
        cuenta_ahorro_id: task.cuenta_ahorro_id,
        es_sueldo: task.es_sueldo,
        cobro_directo: task.cobro_directo,
        cuenta_sueldo_id: task.cuenta_sueldo_id,
        titular_sueldo_nombre: task.titular_sueldo_nombre,
        cuenta_sueldo_asignacion_manual: task.cuenta_sueldo_asignacion_manual,
        completada: false,
        ignorada: false,
        eliminada: false,
        monto: task.monto,
        notas: task.notas,
      }
    })
  if (!copies.length) return

  const { error } = await supabase.from('tareas_x_turno').upsert(copies, {
    onConflict: 'turno_id,origen_tarea_x_turno_id',
    ignoreDuplicates: true,
  })
  if (error) throw error
}

async function requireSavingsAccountForShift(shiftId, accountId) {
  if (accountId == null || accountId === '') throw new Error('Seleccioná un titular y una billetera de ahorro')

  const { data: account, error: accountError } = await supabase.from('cuentas')
    .select('id, tipo_cuenta_id')
    .eq('id', accountId)
    .single()
  if (accountError) throw accountError

  const { data: accountType, error: typeError } = await supabase.from('tipos_cuenta')
    .select('ahorro')
    .eq('id', account.tipo_cuenta_id)
    .single()
  if (typeError) throw typeError
  if (!accountType.ahorro) throw new Error('La cuenta seleccionada no es una cuenta de ahorro')

  const { data: shiftAccount, error: shiftAccountError } = await supabase.from('cuentas_x_turno')
    .select('id')
    .eq('turno_id', shiftId)
    .eq('cuenta_id', account.id)
    .limit(1)
    .maybeSingle()
  if (shiftAccountError) throw shiftAccountError
  if (!shiftAccount) throw new Error('La cuenta de ahorro no está disponible en este turno')
  return account.id
}

async function validateTaskShiftTypeIds(boxId, shiftTypeIds) {
  if (shiftTypeIds == null) return null
  if (!Array.isArray(shiftTypeIds) || !shiftTypeIds.length) {
    throw new Error('Seleccioná al menos un turno para la tarea')
  }
  const normalizedIds = [...new Set(shiftTypeIds.map(Number))]
  if (normalizedIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error('La selección de turnos de la tarea no es válida')
  }
  const { data, error } = await supabase.from('tipos_turno')
    .select('id')
    .eq('caja_id', boxId)
    .in('id', normalizedIds)
  if (error) throw error
  if ((data || []).length !== normalizedIds.length) {
    throw new Error('Uno o más turnos seleccionados ya no pertenecen a esta caja')
  }
  return normalizedIds
}

export async function createShiftTask(shiftId, { title, alias, holder, transferAmount, isSavings = false, isSalary = false, directCharge = false, savingsAccountId = null, shiftTypeIds = null }) {
  requireSupabase()
  const trimmedTitle = normalizeEntityName(title)
  if (!trimmedTitle) throw new Error('El título de la tarea no puede estar vacío')
  const taskAlias = normalizeEntityName(alias) || null
  const taskIsSavings = Boolean(isSavings)
  const taskIsSalary = Boolean(isSalary)
  const taskDirectCharge = taskIsSalary && Boolean(directCharge)
  if (taskIsSavings && taskIsSalary) throw new Error('Una tarea no puede ser de ahorro y sueldo a la vez')
  const taskHolder = taskIsSavings || taskIsSalary ? null : normalizeEntityName(holder) || null
  const transferValue = transferAmount == null || transferAmount === ''
    ? null
    : requireNonNegativeAmount(transferAmount)

  const { data: shift, error: shiftError } = await supabase.from('turnos')
    .select('id, caja_id, abierto, dias_turno!inner(tipo_turno_id)')
    .eq('id', shiftId)
    .single()
  if (shiftError) throw shiftError
  if (!shift.abierto) throw new Error('No se pueden agregar tareas a un turno cerrado')
  const taskShiftTypeIds = await validateTaskShiftTypeIds(shift.caja_id, shiftTypeIds)
  const currentShiftTypeId = Number(shift.dias_turno?.tipo_turno_id)
  const appliesToCurrentShift = taskShiftTypeIds == null || taskShiftTypeIds.includes(currentShiftTypeId)

  const taskSavingsAccountId = taskIsSavings
    ? await requireSavingsAccountForShift(shiftId, savingsAccountId)
    : null
  const salaryAssignment = taskIsSalary && appliesToCurrentShift
    ? await resolveSalaryAccountForShift(shiftId)
    : null
  const { data: task, error: taskError } = await supabase.from('tareas')
    .insert({
      caja_id: shift.caja_id,
      titulo: trimmedTitle,
      alias: taskAlias,
      titular: taskHolder,
      monto_a_transferir: transferValue,
      es_ahorro: taskIsSavings,
      cuenta_ahorro_id: taskSavingsAccountId,
      es_sueldo: taskIsSalary,
      cobro_directo: taskDirectCharge,
      tipos_turno_ids: taskShiftTypeIds,
      activa: true,
    })
    .select('id, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo')
    .single()
  if (taskError) throw taskError

  if (!appliesToCurrentShift) return null

  const { data: line, error: lineError } = await supabase.from('tareas_x_turno')
    .insert({
      turno_id: shiftId,
      tarea_id: task.id,
      titulo: taskIsSalary
        ? `${task.titulo} - (${salaryAssignment?.holderName || 'Sin titular asignado'})`
        : task.titulo,
      alias: task.alias,
      titular: task.titular,
      monto_a_transferir: task.monto_a_transferir,
      es_ahorro: task.es_ahorro,
      cuenta_ahorro_id: task.cuenta_ahorro_id,
      es_sueldo: taskIsSalary,
      cobro_directo: taskDirectCharge,
      cuenta_sueldo_id: salaryAssignment?.id ?? null,
      titular_sueldo_nombre: salaryAssignment?.holderName ?? null,
      cuenta_sueldo_asignacion_manual: false,
    })
    .select('id, tarea_id, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo, cuenta_sueldo_id, titular_sueldo_nombre, cuenta_sueldo_asignacion_manual, completada, ignorada, eliminada, monto, notas')
    .single()
  if (lineError) {
    const { error: rollbackError } = await supabase.from('tareas').delete().eq('id', task.id)
    if (rollbackError) {
      throw new Error(`${lineError.message}. No se pudo revertir la tarea creada: ${rollbackError.message}`)
    }
    throw lineError
  }
  return line
}

export async function updateShiftTaskDefinition(id, { title, alias, holder, transferAmount, isSavings = false, isSalary = false, directCharge = false, savingsAccountId = null, salaryAccountId = null, shiftTypeIds = null }) {
  requireSupabase()
  const trimmedTitle = normalizeEntityName(title)
  if (!trimmedTitle) throw new Error('El título de la tarea no puede estar vacío')
  const taskAlias = normalizeEntityName(alias) || null
  const taskIsSavings = Boolean(isSavings)
  const taskIsSalary = Boolean(isSalary)
  const taskDirectCharge = taskIsSalary && Boolean(directCharge)
  if (taskIsSavings && taskIsSalary) throw new Error('Una tarea no puede ser de ahorro y sueldo a la vez')
  const taskHolder = taskIsSavings || taskIsSalary ? null : normalizeEntityName(holder) || null
  const transferValue = transferAmount == null || transferAmount === ''
    ? null
    : requireNonNegativeAmount(transferAmount)

  const { data: line, error: lineLoadError } = await supabase.from('tareas_x_turno')
    .select('id, tarea_id, turno_id, eliminada, cuenta_sueldo_id, cuenta_sueldo_asignacion_manual, turnos!inner(abierto, caja_id)')
    .eq('id', id)
    .single()
  if (lineLoadError) throw lineLoadError
  if (!line.turnos?.abierto) throw new Error('No se puede editar una tarea de un turno cerrado')
  if (line.eliminada) throw new Error('La tarea ya fue eliminada de este turno')
  const taskShiftTypeIds = await validateTaskShiftTypeIds(line.turnos.caja_id, shiftTypeIds)

  const { data: previousTask, error: taskLoadError } = await supabase.from('tareas')
    .select('id, titulo, alias, titular, monto_a_transferir, es_ahorro, cuenta_ahorro_id, es_sueldo, cobro_directo, tipos_turno_ids, activa')
    .eq('id', line.tarea_id)
    .single()
  if (taskLoadError) throw taskLoadError
  if (!previousTask.activa) throw new Error('La tarea ya no está activa')

  const taskSavingsAccountId = taskIsSavings
    ? await requireSavingsAccountForShift(line.turno_id, savingsAccountId)
    : null
  const hasManualSalaryAssignment = salaryAccountId != null && String(salaryAccountId).trim() !== ''
  const salaryAssignment = taskIsSalary
    ? hasManualSalaryAssignment
      ? await resolveSalaryAccountById(salaryAccountId)
      : line.cuenta_sueldo_id && !line.cuenta_sueldo_asignacion_manual
        ? await resolveSalaryAccountById(line.cuenta_sueldo_id)
        : await resolveSalaryAccountForShift(line.turno_id)
    : null
  const taskValues = {
    titulo: trimmedTitle,
    alias: taskAlias,
    titular: taskHolder,
    monto_a_transferir: transferValue,
    es_ahorro: taskIsSavings,
    cuenta_ahorro_id: taskSavingsAccountId,
    es_sueldo: taskIsSalary,
    cobro_directo: taskDirectCharge,
    tipos_turno_ids: taskShiftTypeIds,
  }
  const { data: updatedTask, error: taskUpdateError } = await supabase.from('tareas')
    .update(taskValues)
    .eq('id', line.tarea_id)
    .select('id')
    .maybeSingle()
  if (taskUpdateError) throw taskUpdateError
  if (!updatedTask) throw new Error('La tarea ya no existe')

  const { data: updatedLine, error: lineUpdateError } = await supabase.from('tareas_x_turno')
    .update({
      titulo: taskIsSalary
        ? `${trimmedTitle} - (${salaryAssignment?.holderName || 'Sin titular asignado'})`
        : trimmedTitle,
      alias: taskAlias,
      titular: taskHolder,
      monto_a_transferir: transferValue,
      es_ahorro: taskIsSavings,
      cuenta_ahorro_id: taskSavingsAccountId,
      es_sueldo: taskIsSalary,
      cobro_directo: taskDirectCharge,
      cuenta_sueldo_id: salaryAssignment?.id ?? null,
      titular_sueldo_nombre: salaryAssignment?.holderName ?? null,
      cuenta_sueldo_asignacion_manual: taskIsSalary && hasManualSalaryAssignment,
    })
    .eq('id', id)
    .eq('eliminada', false)
    .select('id')
    .maybeSingle()
  if (lineUpdateError || !updatedLine) {
    const { error: rollbackError } = await supabase.from('tareas').update({
      titulo: previousTask.titulo,
      alias: previousTask.alias,
      titular: previousTask.titular,
      monto_a_transferir: previousTask.monto_a_transferir,
      es_ahorro: previousTask.es_ahorro,
      cuenta_ahorro_id: previousTask.cuenta_ahorro_id,
      es_sueldo: previousTask.es_sueldo,
      cobro_directo: previousTask.cobro_directo,
      tipos_turno_ids: previousTask.tipos_turno_ids,
    }).eq('id', line.tarea_id)
    if (rollbackError) {
      throw new Error(`${lineUpdateError?.message || 'No se pudo actualizar la tarea del turno'}. No se pudo revertir la tarea: ${rollbackError.message}`)
    }
    if (lineUpdateError) throw lineUpdateError
    throw new Error('La tarea ya no existe en este turno')
  }
}

export async function updateShiftTask(id, changes) {
  requireSupabase()
  const { data: existing, error: loadError } = await supabase.from('tareas_x_turno')
    .select('id, completada, ignorada, eliminada, turnos!inner(abierto)')
    .eq('id', id)
    .single()
  if (loadError) throw loadError
  if (!existing.turnos?.abierto) throw new Error('No se puede modificar una tarea de un turno cerrado')
  if (existing.eliminada) throw new Error('La tarea ya fue eliminada de este turno')

  const values = {}
  if (Object.prototype.hasOwnProperty.call(changes, 'completed')) {
    values.completada = Boolean(changes.completed)
    if (values.completada) values.ignorada = false
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'ignored')) {
    values.ignorada = Boolean(changes.ignored)
    if (values.ignorada) values.completada = false
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'amount')) {
    if (changes.amount == null || changes.amount === '') values.monto = null
    else values.monto = requireNonNegativeAmount(changes.amount)
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'notes')) {
    values.notas = String(changes.notes ?? '').trim() || null
  }
  if (!Object.keys(values).length) throw new Error('No hay cambios para guardar en la tarea')
  return updateRow('tareas_x_turno', id, values)
}

export async function deleteShiftTask(id) {
  requireSupabase()
  const { data: existing, error: loadError } = await supabase.from('tareas_x_turno')
    .select('id, tarea_id, eliminada, turnos!inner(abierto), tareas!inner(activa)')
    .eq('id', id)
    .single()
  if (loadError) throw loadError
  if (!existing.turnos?.abierto) throw new Error('No se puede eliminar una tarea de un turno cerrado')
  if (existing.eliminada) return

  const { data: archivedTask, error: archiveError } = await supabase.from('tareas')
    .update({ activa: false })
    .eq('id', existing.tarea_id)
    .select('id')
    .maybeSingle()
  if (archiveError) throw archiveError
  if (!archivedTask) throw new Error('La tarea ya no existe')

  const { data: removedLine, error: removeError } = await supabase.from('tareas_x_turno')
    .update({ eliminada: true })
    .eq('id', id)
    .eq('eliminada', false)
    .select('id')
    .maybeSingle()
  if (removeError || !removedLine) {
    const rollback = await supabase.from('tareas').update({ activa: Boolean(existing.tareas?.activa) }).eq('id', existing.tarea_id)
    if (rollback.error) {
      throw new Error(`${removeError?.message || 'No se pudo quitar la tarea de este turno'}. No se pudo reactivar la tarea: ${rollback.error.message}`)
    }
    if (removeError) throw removeError
    throw new Error('La tarea ya no existe en este turno')
  }
}

export async function loadPendingShiftTasks(shiftId) {
  return query('tareas_x_turno', 'id, titulo', request => request
    .eq('turno_id', shiftId)
    .eq('completada', false)
    .eq('ignorada', false)
    .eq('eliminada', false)
    .order('id', { ascending: true }))
}

export async function createWallet({ name, typeName = 'Cobros y retiros', boxId = null, shiftId = null }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre de la billetera no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para la billetera')

  const { data: typeRow, error: typeError } = await supabase.from('tipos_billetera').select('id').eq('nombre', typeName).eq('is_off', false).limit(1).maybeSingle()
  if (typeError) throw typeError
  let typeId = typeRow?.id
  if (!typeId) {
    const { data: createdType, error: createdTypeError } = await supabase.from('tipos_billetera').insert({ nombre: typeName, cobros: true, retiros: true, is_off: false }).select('id').maybeSingle()
    if (createdTypeError) throw createdTypeError
    typeId = createdType.id
  }

  const { data: activeRows = [], error: listError } = await supabase
    .from('billeteras')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)
    .order('orden_num', { ascending: true })
    .order('id', { ascending: true })

  if (listError) throw listError

  const existing = activeRows.find((row) => normalizeEntityName(row.nombre) === trimmedName)
  if (existing) {
    const { data, error } = await supabase
      .from('billeteras')
      .update({ nombre: trimmedName, is_off: false, orden_num: Number(existing.orden_num) || nextAvailableOrderNumber(activeRows), tipo_billetera_id: typeId })
      .eq('id', existing.id)
      .select()
      .maybeSingle()
    if (error) throw error
    if (boxId) {
      await ensureBoxMembership('billeteras_x_caja', 'billetera_id', data.id, boxId)
      await ensureWalletAccountsForBox(data.id, boxId, shiftId)
    }
    return data
  }

  const { data, error } = await supabase
    .from('billeteras')
    .insert({ nombre: trimmedName, orden_num: nextAvailableOrderNumber(activeRows), tipo_billetera_id: typeId, is_off: false })
    .select()
    .maybeSingle()

  if (error) throw error

  if (boxId) {
    await ensureBoxMembership('billeteras_x_caja', 'billetera_id', data.id, boxId)
    await ensureWalletAccountsForBox(data.id, boxId, shiftId)
  }

  return data
}

export async function updateWallet(id, { name, typeName = 'Cobros y retiros', orderNum = null }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre de la billetera no puede estar vacío')
  if (isReservedPlaceholderName(trimmedName)) throw new Error('Ingresá un nombre real para la billetera')

  const { data: typeRow, error: typeError } = await supabase.from('tipos_billetera').select('id').eq('nombre', typeName).eq('is_off', false).limit(1).maybeSingle()
  if (typeError) throw typeError
  let typeId = typeRow?.id
  if (!typeId) {
    const { data: createdType, error: createdTypeError } = await supabase.from('tipos_billetera').insert({ nombre: typeName, cobros: true, retiros: true, is_off: false }).select('id').maybeSingle()
    if (createdTypeError) throw createdTypeError
    typeId = createdType.id
  }

  const { data: activeRows = [], error: listError } = await supabase
    .from('billeteras')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)

  if (listError) throw listError

  const duplicate = activeRows.find((row) => row.id !== id && normalizeEntityName(row.nombre) === trimmedName)
  if (duplicate) {
    const { error: disableError } = await supabase.from('billeteras').update({ is_off: true }).eq('id', id)
    if (disableError) throw disableError
    return duplicate
  }

  const nextOrder = orderNum !== null && orderNum !== undefined ? Number(orderNum) : Number(activeRows.find((row) => row.id === id)?.orden_num || nextAvailableOrderNumber(activeRows))
  const { data, error } = await supabase
    .from('billeteras')
    .update({ nombre: trimmedName, orden_num: nextOrder, tipo_billetera_id: typeId, is_off: false })
    .eq('id', id)
    .select()
    .maybeSingle()

  if (error) throw error
  return data
}

export async function deleteWallet(id) {
  requireSupabase()
  const { data: activeRows = [], error: listError } = await supabase
    .from('billeteras')
    .select('id, nombre, orden_num, is_off')
    .eq('is_off', false)
    .order('orden_num', { ascending: true })
    .order('id', { ascending: true })

  if (listError) throw listError

  const { error } = await supabase
    .from('billeteras')
    .update({ is_off: true })
    .eq('id', id)

  if (error) throw error

  const remaining = activeRows.filter((row) => row.id !== id)
  await reindexEntityOrders('billeteras', remaining)
  return { id }
}

export async function createExpenseType({ name, inverted = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_gasto').insert({ nombre: name.trim(), invertir_signo: Boolean(inverted) }).select().single()
  if (error) throw error
  return data
}

export async function updateExpenseType(id, { name, inverted = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_gasto').update({ nombre: name.trim(), invertir_signo: Boolean(inverted) }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteExpenseType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_gasto').delete().eq('id', id)
  if (error) throw error
}

export async function createPlatform({ name, colorId = null, boxId }) {
  requireSupabase()
  if (boxId == null) throw new Error('Seleccioná una caja para asociar la plataforma')
  const { data, error } = await supabase.from('plataformas').insert({ nombre: name.trim(), caja_id: boxId, color_id: colorId }).select().single()
  if (error) throw error
  return data
}

export async function updatePlatform(id, { name, colorId = null }) {
  requireSupabase()
  const { data, error } = await supabase.from('plataformas').update({ nombre: name.trim(), color_id: colorId }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deletePlatform(id) {
  requireSupabase()
  const { error } = await supabase.from('plataformas').delete().eq('id', id)
  if (error) throw error
}

export async function createPanel({ name, boxId }) {
  requireSupabase()
  if (boxId == null) throw new Error('Seleccioná una caja para asociar el panel')
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ingresá un nombre para el panel')
  const { data, error } = await supabase.from('paneles').insert({ nombre: trimmedName, caja_id: boxId }).select().single()
  if (error) throw error
  return data
}

export async function updatePanel(id, { name }) {
  requireSupabase()
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ingresá un nombre para el panel')
  const { data, error } = await supabase.from('paneles').update({ nombre: trimmedName }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deletePanel(id) {
  requireSupabase()
  const { error } = await supabase.from('paneles').delete().eq('id', id)
  if (error) throw error
}

export async function createUserCategory({ name, colorId = null, emoteType = null }) {
  requireSupabase()
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ingresá un nombre para la categoría')
  const { data, error } = await supabase.from('categorias_usuario').insert({
    nombre: trimmedName,
    color_id: colorId || null,
    emote_tipo: emoteType?.trim() || null,
  }).select().single()
  if (error) throw error
  return data
}

export async function updateUserCategory(id, { name, colorId = null, emoteType = null }) {
  requireSupabase()
  const trimmedName = name.trim()
  if (!trimmedName) throw new Error('Ingresá un nombre para la categoría')
  const { data, error } = await supabase.from('categorias_usuario').update({
    nombre: trimmedName,
    color_id: colorId || null,
    emote_tipo: emoteType?.trim() || null,
  }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteUserCategory(id) {
  requireSupabase()
  const { error } = await supabase.from('categorias_usuario').delete().eq('id', id)
  if (error) throw error
}

export async function createSubplatform({ name, platformId, colorId = null }) {
  requireSupabase()
  if (platformId == null) throw new Error('Seleccioná una plataforma para asociar la subplataforma')
  const { data, error } = await supabase.from('subplataformas')
    .insert({ nombre: name.trim(), plataforma_id: platformId, color_id: colorId })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateSubplatform(id, { name, platformId, colorId = null }) {
  requireSupabase()
  if (platformId == null) throw new Error('Seleccioná una plataforma para asociar la subplataforma')
  const { data, error } = await supabase.from('subplataformas')
    .update({ nombre: name.trim(), plataforma_id: platformId, color_id: colorId })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteSubplatform(id) {
  requireSupabase()
  const { error } = await supabase.from('subplataformas').delete().eq('id', id)
  if (error) throw error
}

export async function createBonusCondition({ name, platform = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('condiciones_bono').insert({ nombre: name.trim(), plataforma: Boolean(platform) }).select().single()
  if (error) throw error
  return data
}

export async function updateBonusCondition(id, { name, platform = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('condiciones_bono').update({ nombre: name.trim(), plataforma: Boolean(platform) }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteBonusCondition(id) {
  requireSupabase()
  const { error } = await supabase.from('condiciones_bono').delete().eq('id', id)
  if (error) throw error
}

function requireBonusType(name, percentageCount) {
  const trimmedName = String(name || '').trim()
  const count = Number(percentageCount)
  if (!trimmedName) throw new Error('El nombre del tipo de bono es obligatorio')
  if (!Number.isInteger(count) || count < 0) throw new Error('La cantidad de porcentajes debe ser un entero igual o mayor a cero')
  return { nombre: trimmedName, cantidad_porcentaje: count }
}

export async function createBonusType({ name, percentageCount }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_estado').insert(requireBonusType(name, percentageCount)).select().single()
  if (error) throw error
  return data
}

export async function updateBonusType(id, { name, percentageCount }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_estado').update(requireBonusType(name, percentageCount)).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteBonusType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_estado').delete().eq('id', id)
  if (error) throw error
}

export async function createColor({ name, hex }) {
  requireSupabase()
  const { data, error } = await supabase.from('colores').insert({ nombre: name.trim(), hex: hex.trim() }).select().single()
  if (error) throw error
  return data
}

export async function updateColor(id, { name, hex }) {
  requireSupabase()
  const { data, error } = await supabase.from('colores').update({ nombre: name.trim(), hex: hex.trim() }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteColor(id) {
  requireSupabase()
  const { error } = await supabase.from('colores').delete().eq('id', id)
  if (error) throw error
}

export async function createShiftType({ boxId, name, colorId = null }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_turno').insert({ caja_id: boxId, nombre: name.trim(), color_id: colorId }).select().single()
  if (error) throw error
  return data
}

export async function updateShiftType(id, { name, colorId = null }) {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_turno').update({ nombre: name.trim(), color_id: colorId }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteShiftType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_turno').delete().eq('id', id)
  if (error) throw error
}

export async function createDayShift({ typeId, name, weekday, start, end, crossesMidnight = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('dias_turno').insert({
    tipo_turno_id: typeId,
    nombre: name.trim(),
    dia_semana: Number(weekday) || 1,
    hora_inicio: start,
    hora_fin: end,
    cruza_medianoche: Boolean(crossesMidnight),
  }).select().single()
  if (error) throw error
  return data
}

export async function createDayShifts({ typeId, name, weekdays, start, end, crossesMidnight = false }) {
  requireSupabase()
  const selectedDays = [...new Set((weekdays || []).map(Number).filter(day => day >= 1 && day <= 7))]
  if (!selectedDays.length) throw new Error('Seleccioná al menos un día')
  const { data, error } = await supabase.from('dias_turno').insert(selectedDays.map(weekday => ({
    tipo_turno_id: typeId,
    nombre: name.trim(),
    dia_semana: weekday,
    hora_inicio: start,
    hora_fin: end,
    cruza_medianoche: Boolean(crossesMidnight),
  }))).select()
  if (error) throw error
  return data
}

export async function updateDayShift(id, { name, weekday, start, end, crossesMidnight = false }) {
  requireSupabase()
  const { data, error } = await supabase.from('dias_turno').update({
    nombre: name.trim(),
    dia_semana: Number(weekday) || 1,
    hora_inicio: start,
    hora_fin: end,
    cruza_medianoche: Boolean(crossesMidnight),
  }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteDayShift(id) {
  requireSupabase()
  const { error } = await supabase.from('dias_turno').delete().eq('id', id)
  if (error) throw error
}

async function getEligibleShiftAccountIds(boxId) {
  const { data: boxWalletLinks, error: boxWalletLinksError } = await supabase
    .from('billeteras_x_caja')
    .select('billetera_id')
    .eq('caja_id', boxId)
  if (boxWalletLinksError) throw boxWalletLinksError

  const boxWalletIds = [...new Set((boxWalletLinks || []).map((link) => link.billetera_id))]
  if (!boxWalletIds.length) return new Set()

  const { data: activeWallets, error: walletsError } = await supabase
    .from('billeteras')
    .select('id')
    .in('id', boxWalletIds)
    .eq('is_off', false)
  if (walletsError) throw walletsError

  const activeWalletIds = new Set((activeWallets || []).map((wallet) => String(wallet.id)))
  if (!activeWalletIds.size) return new Set()

  const { data: boxAccounts, error: boxAccountsError } = await supabase
    .from('cuentas_x_caja')
    .select('cuenta_id, activa')
    .eq('caja_id', boxId)
  if (boxAccountsError) throw boxAccountsError

  const accountIds = [...new Set((boxAccounts || []).map(link => String(link.cuenta_id)))]
  if (!accountIds.length) return new Set()

  const [accounts, accountTypes] = await Promise.all([
    query('cuentas', 'id, activa, billetera_id, tipo_cuenta_id', request => request.in('id', accountIds)),
    query('tipos_cuenta', 'id, es_compartido, es_deposito, ahorro', request => request.order('id', { ascending: true })),
  ])
  const accountById = new Map(accounts.map(account => [String(account.id), account]))
  const typeById = new Map(accountTypes.map(type => [String(type.id), type]))
  const boxActiveByAccountId = new Map((boxAccounts || []).map(link => [String(link.cuenta_id), Boolean(link.activa)]))

  return new Set(accountIds.filter(accountId => {
    const account = accountById.get(accountId)
    const accountType = typeById.get(String(account?.tipo_cuenta_id))
    if (!account || !activeWalletIds.has(String(account.billetera_id))) return false
    const isSharedAcrossBoxes = accountType?.es_compartido || accountType?.es_deposito || accountType?.ahorro
    return isSharedAcrossBoxes ? Boolean(account.activa) : boxActiveByAccountId.get(accountId) === true
  }))
}

async function ensureShiftAccounts(shiftId, boxId) {
  const accountIds = await getEligibleShiftAccountIds(boxId)
  if (!accountIds.size) return

  const { data: existingLinks, error: existingLinksError } = await supabase
    .from('cuentas_x_turno')
    .select('cuenta_id, caja_id')
    .eq('turno_id', shiftId)
  if (existingLinksError) throw existingLinksError

  const existingAccountKeys = new Set((existingLinks || []).map((link) => `${String(link.cuenta_id)}:${String(link.caja_id)}`))
  const missingAccountIds = [...accountIds].filter((accountId) => !existingAccountKeys.has(`${accountId}:${String(boxId)}`))
  if (!missingAccountIds.length) return

  const { error: insertError } = await supabase.from('cuentas_x_turno').upsert(
    missingAccountIds.map((accountId) => ({
      turno_id: shiftId,
      cuenta_id: accountId,
      caja_id: boxId,
      valor: 0,
      cobros: false,
      retiros: false,
    })),
    { onConflict: 'turno_id,cuenta_id,caja_id', ignoreDuplicates: true },
  )
  if (insertError) throw insertError
}

async function ensureShiftSalaryAccounts(shiftId) {
  const activeAccounts = await query(
    'cuentas_sueldo',
    'id, titulares_sueldo!inner(is_off)',
    request => request.eq('activa', true).eq('titulares_sueldo.is_off', false).order('id', { ascending: true }),
  )
  if (!activeAccounts.length) return

  const sharedValues = await query(
    'valores_sueldo_compartidos',
    'cuenta_sueldo_id, valor',
  )
  const sharedValueByAccountId = new Map(
    sharedValues.map(row => [String(row.cuenta_sueldo_id), Number(row.valor || 0)]),
  )

  const { data: existingLinks, error: existingLinksError } = await supabase
    .from('cuentas_sueldo_x_turno')
    .select('cuenta_sueldo_id')
    .eq('turno_id', shiftId)
  if (existingLinksError) throw existingLinksError

  const existingAccountIds = new Set((existingLinks || []).map(link => String(link.cuenta_sueldo_id)))
  const missingAccountIds = activeAccounts
    .map(account => account.id)
    .filter(accountId => !existingAccountIds.has(String(accountId)))
  if (!missingAccountIds.length) return

  const { error } = await supabase.from('cuentas_sueldo_x_turno').upsert(
    missingAccountIds.map(accountId => ({
      turno_id: shiftId,
      cuenta_sueldo_id: accountId,
      valor: sharedValueByAccountId.get(String(accountId)) ?? 0,
    })),
    { onConflict: 'turno_id,cuenta_sueldo_id', ignoreDuplicates: true },
  )
  if (error) throw error
}

async function ensureShiftChips(shiftId, boxId) {
  const { data: platforms, error: platformsError } = await supabase
    .from('plataformas')
    .select('id')
    .eq('caja_id', boxId)
  if (platformsError) throw platformsError
  if (!platforms?.length) return

  const { error } = await supabase.from('fichas').upsert(
    platforms.map((platform) => ({
      turno_id: shiftId,
      plataforma_id: platform.id,
      fichas_inicial: 0,
      fichas_final: 0,
    })),
    { onConflict: 'turno_id,plataforma_id', ignoreDuplicates: true },
  )
  if (error) throw error
}

export async function createShift({ dayId, initialAmount = 0, startedAt = new Date().toISOString() }) {
  requireSupabase()
  const { data, error } = await supabase.from('turnos').insert({
    dia_turno_id: dayId,
    abierto: true,
    fecha_hora_inicio: startedAt,
    caja_inicial: Math.max(0, Number(initialAmount) || 0),
    redondeo: 0,
  }).select().single()
  if (error) throw error
  await ensureShiftAccounts(data.id, data.caja_id)
  await ensureShiftSalaryAccounts(data.id)
  await ensureShiftTasks(data.id, data.caja_id)
  await ensureAdvertisingLines(data.id)
  await ensureShiftChips(data.id, data.caja_id)
  return data
}

export async function closeAndStartNextShift({ shiftId, dayId, finalAmount, startedAt = new Date().toISOString() }) {
  requireSupabase()
  const closingAmount = requireNonNegativeAmount(finalAmount)
  const { data: previousShift, error: shiftError } = await supabase
    .from('turnos')
    .select('id, caja_id, abierto, dia_turno_id')
    .eq('id', shiftId)
    .single()
  if (shiftError) throw shiftError
  if (!previousShift.abierto) throw new Error('El turno seleccionado ya está cerrado')

  const [previousDayResult, nextDayResult] = await Promise.all([
    supabase.from('dias_turno')
      .select('id, tipos_turno!inner(nombre)')
      .eq('id', previousShift.dia_turno_id)
      .single(),
    supabase.from('dias_turno')
      .select('id, tipos_turno!inner(caja_id, nombre)')
      .eq('id', dayId)
      .single(),
  ])
  if (previousDayResult.error) throw previousDayResult.error
  if (nextDayResult.error) throw nextDayResult.error
  const previousDay = previousDayResult.data
  const nextDay = nextDayResult.data
  if (String(nextDay.tipos_turno?.caja_id) !== String(previousShift.caja_id)) {
    throw new Error('El siguiente turno configurado no pertenece a esta caja')
  }
  const inheritAdvertising = shouldInheritAdvertising(
    advertisingPeriod(previousDay.tipos_turno?.nombre),
    advertisingPeriod(nextDay.tipos_turno?.nombre),
  )
  let previousAdvertisingLines = []
  if (inheritAdvertising) {
    const { data, error } = await supabase
      .from('lineas_publicidad')
      .select('total_llegados, nuevos, repetidos, sin_respuesta, total_derivados, lineas_publicidad_x_caja(caja_id, num_derivado), publicidad!inner(turno_id)')
      .eq('publicidad.turno_id', shiftId)
      .order('id', { ascending: true })
    if (error) throw error
    previousAdvertisingLines = data || []
  }

  const [accountsResult, chipsResult, notesResult, logisticsResult] = await Promise.all([
    supabase.from('cuentas_x_turno')
      .select('id, cuenta_id, caja_id, valor, cobros, retiros, valor_actualizado_en, caja_id_actualizado_en')
      .eq('turno_id', shiftId),
    supabase.from('fichas')
      .select('plataforma_id, fichas_final')
      .eq('turno_id', shiftId),
    supabase.from('notas_turno')
      .select('nota_heredable')
      .eq('turno_id', shiftId)
      .maybeSingle(),
    supabase.from('logistica')
      .select('id')
      .eq('turno_id', shiftId)
      .maybeSingle(),
  ])
  for (const result of [accountsResult, chipsResult, notesResult, logisticsResult]) {
    if (result.error) throw result.error
  }

  const previousAccounts = accountsResult.data || []
  const previousChips = chipsResult.data || []
  const { data: previousLines, error: linesError } = logisticsResult.data
    ? await supabase.from('lineas_logistica')
      .select('id, cuenta_x_turno_id, aclaracion, ultimo_reinicio_cobros, ultimo_reinicio_retiros, ultimo_reinicio_caja, ultimo_reinicio_general, num_orden, is_off')
      .eq('logistica_id', logisticsResult.data.id)
    : { data: [], error: null }
  if (linesError) throw linesError

  const accountIdsByLinkId = new Map(previousAccounts.map((account) => [String(account.id), String(account.cuenta_id)]))

  const { data: closeResult, error: closeError } = await supabase.rpc('close_and_start_next_shift', {
    p_turno_id: shiftId,
    p_dia_turno_id: dayId,
    p_expected_amount: closingAmount,
    p_started_at: startedAt,
  })
  if (closeError) throw closeError
  const newShiftId = Number(closeResult?.new_shift_id)
  const rollbackToken = closeResult?.rollback_token
  if (!Number.isFinite(newShiftId) || !rollbackToken) {
    throw new Error('Supabase no devolvió los datos necesarios para completar el cierre')
  }

  try {
    const { data: newShift, error: newShiftError } = await supabase
      .from('turnos')
      .select('*')
      .eq('id', newShiftId)
      .single()
    if (newShiftError) throw newShiftError

    await ensureShiftAccounts(newShift.id, newShift.caja_id)
    await ensureShiftSalaryAccounts(newShift.id)
    await ensureShiftTasks(newShift.id, newShift.caja_id)
    await ensureAdvertisingLines(newShift.id, Math.max(2, previousAdvertisingLines.length))
    if (inheritAdvertising && previousAdvertisingLines.length) {
      const { data: nextAdvertisingLines, error: nextAdvertisingError } = await supabase
        .from('lineas_publicidad')
        .select('id, publicidad!inner(turno_id)')
        .eq('publicidad.turno_id', newShift.id)
        .order('id', { ascending: true })
      if (nextAdvertisingError) throw nextAdvertisingError

      const lineUpdates = await Promise.all(previousAdvertisingLines.map((line, index) => {
        const nextLine = nextAdvertisingLines?.[index]
        if (!nextLine) throw new Error('No se pudieron preparar las líneas de publicidad del nuevo turno')
        return supabase.from('lineas_publicidad').update({
          total_llegados: line.total_llegados,
          nuevos: line.nuevos,
          repetidos: line.repetidos,
          sin_respuesta: line.sin_respuesta,
          total_derivados: line.total_derivados,
        }).eq('id', nextLine.id)
      }))
      const lineUpdateError = lineUpdates.find(result => result.error)?.error
      if (lineUpdateError) throw lineUpdateError

      const inheritedDistributions = previousAdvertisingLines.flatMap((line, index) => (
        (line.lineas_publicidad_x_caja || []).map(distribution => ({
          caja_id: distribution.caja_id,
          linea_publicidad_id: nextAdvertisingLines[index].id,
          num_derivado: distribution.num_derivado,
        }))
      ))
      if (inheritedDistributions.length) {
        const { error } = await supabase.from('lineas_publicidad_x_caja').upsert(
          inheritedDistributions,
          { onConflict: 'caja_id,linea_publicidad_id' },
        )
        if (error) throw error
      }
    }
    await ensureShiftChips(newShift.id, newShift.caja_id)
    const { error: syncSharedError } = await supabase.rpc('sync_shared_account_values_for_shift', {
      p_turno_id: newShift.id,
    })
    if (syncSharedError) throw syncSharedError

    const { data: nextAccounts, error: nextAccountsError } = await supabase
      .from('cuentas_x_turno')
      .select('id, cuenta_id, caja_id')
      .eq('turno_id', newShift.id)
    if (nextAccountsError) throw nextAccountsError

    const previousChipByPlatform = new Map(previousChips.map((chip) => [String(chip.plataforma_id), chip]))
    const { data: nextChips, error: nextChipsError } = await supabase
      .from('fichas')
      .select('id, plataforma_id')
      .eq('turno_id', newShift.id)
    if (nextChipsError) throw nextChipsError
    for (const chip of nextChips || []) {
      const previous = previousChipByPlatform.get(String(chip.plataforma_id))
      const inheritedFinal = Number(previous?.fichas_final || 0)
      const { error } = await supabase.from('fichas').update({
        fichas_inicial: inheritedFinal,
        fichas_final: inheritedFinal,
      }).eq('id', chip.id)
      if (error) throw error
    }

    const { error: notesError } = await supabase.from('notas_turno').upsert({
      turno_id: newShift.id,
      nota_general: notesResult.data?.nota_heredable || null,
      nota_heredable: null,
    }, { onConflict: 'turno_id' })
    if (notesError) throw notesError

    if (logisticsResult.data) {
      const nextAccountById = new Map((nextAccounts || []).map((account) => [
        `${String(account.cuenta_id)}:${String(newShift.caja_id)}`,
        account.id,
      ]))
      const nextAccountByLinkId = new Map((nextAccounts || []).map((account) => [String(account.id), account]))
      const inheritableLinesByAccountLinkId = new Map()
      for (const line of previousLines || []) {
        const previousAccount = previousAccounts.find(account => String(account.id) === String(line.cuenta_x_turno_id))
        const accountId = accountIdsByLinkId.get(String(line.cuenta_x_turno_id))
        const nextAccountLinkId = accountId
          ? nextAccountById.get(`${accountId}:${String(newShift.caja_id)}`)
            || nextAccountById.get(`${accountId}:${String(previousAccount?.caja_id)}`)
            || null
          : null
        if (!nextAccountLinkId) continue

        const { id, ...lineData } = line
        const inheritedLine = {
          line: { ...lineData, cuenta_x_turno_id: nextAccountLinkId },
          sourceMatchesDestination: String(previousAccount?.caja_id) === String(nextAccountByLinkId.get(String(nextAccountLinkId))?.caja_id),
        }
        const existingLine = inheritableLinesByAccountLinkId.get(String(nextAccountLinkId))
        if (!existingLine || (!existingLine.sourceMatchesDestination && inheritedLine.sourceMatchesDestination)) {
          inheritableLinesByAccountLinkId.set(String(nextAccountLinkId), inheritedLine)
        }
      }
      const inheritableLines = [...inheritableLinesByAccountLinkId.values()].map(({ line }) => line)
      const { data: nextLogistics, error: nextLogisticsError } = await supabase
        .from('logistica')
        .insert({ turno_id: newShift.id })
        .select('id')
        .single()
      if (nextLogisticsError) throw nextLogisticsError
      if (inheritableLines.length) {
        const { error } = await supabase.from('lineas_logistica').insert(
          inheritableLines.map((line) => ({ ...line, logistica_id: nextLogistics.id })),
        )
        if (error) throw error
      }
    }

    const { error: finalizeError } = await supabase.rpc('finalize_shift_close', {
      p_token: rollbackToken,
    })
    if (finalizeError) throw finalizeError

    return newShift
  } catch (error) {
    const { error: rollbackError } = await supabase.rpc('rollback_shift_close', {
      p_token: rollbackToken,
    })
    if (rollbackError) {
      throw new Error(`${error.message}. No se pudo revertir el cierre: ${rollbackError.message}`)
    }
    throw error
  }
}

export async function closeShift(id, finalAmount) {
  requireSupabase()
  const amount = requireNonNegativeAmount(finalAmount)
  const { data, error } = await supabase.rpc('close_shift_with_snapshot', {
    p_turno_id: id,
    p_final_amount: amount,
    p_ended_at: new Date().toISOString(),
  })
  if (error) throw error
  return data
}

export async function resetShiftHistory({ boxId, shiftId, dayId, startedAt = new Date().toISOString() }) {
  requireSupabase()
  if (!boxId) throw new Error('No se pudo identificar la caja')
  if (!dayId) throw new Error('No se pudo identificar el turno configurado para el horario actual')

  const { data, error } = await supabase.rpc('reset_shift_history', {
    p_box_id: boxId,
    p_current_shift_id: shiftId,
    p_day_id: dayId,
    p_started_at: startedAt,
  })
  if (error) throw error
  if (!data) throw new Error('Supabase no devolvió el identificador del turno nuevo')
  await ensureShiftTasks(data, boxId)
  return data
}

function exclusiveAccountTypeFlags(shared, deposit, saving) {
  if (shared) return { es_compartido: true, es_deposito: false, ahorro: false }
  if (deposit) return { es_compartido: false, es_deposito: true, ahorro: false }
  if (saving) return { es_compartido: false, es_deposito: false, ahorro: true }
  return { es_compartido: false, es_deposito: false, ahorro: false }
}

export async function createAccountType({ name, shared = false, deposit = false, advertising = false, saving = false, canCollect = false, canWithdraw = false }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del tipo de cuenta no puede estar vacío')
  const { data: existing, error: existingError } = await supabase
    .from('tipos_cuenta')
    .select('id')
    .eq('nombre', trimmedName)
    .eq('is_off', true)
    .limit(1)
    .maybeSingle()
  if (existingError) throw existingError

  const payload = {
    nombre: trimmedName,
    ...exclusiveAccountTypeFlags(Boolean(shared), Boolean(deposit), Boolean(saving)),
    es_publicidad: Boolean(advertising),
    cobros: Boolean(canCollect),
    retiros: Boolean(canWithdraw),
    is_off: false,
  }
  const { data, error } = existing
    ? await supabase.from('tipos_cuenta').update(payload).eq('id', existing.id).select().single()
    : await supabase.from('tipos_cuenta').insert(payload).select().single()
  if (error) throw error
  return data
}

export async function updateAccountType(id, { name, shared = false, deposit = false, advertising = false, saving = false, canCollect = false, canWithdraw = false }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del tipo de cuenta no puede estar vacío')
  const { data: activeRows = [], error: listError } = await supabase
    .from('tipos_cuenta')
    .select('id, nombre, is_off')
    .eq('is_off', false)
  if (listError) throw listError

  const duplicate = activeRows.find((row) => row.id !== id && normalizeEntityName(row.nombre) === trimmedName)
  if (duplicate) {
    const { error: disableError } = await supabase.from('tipos_cuenta').update({ is_off: true }).eq('id', id)
    if (disableError) throw disableError
    return duplicate
  }

  const { data, error } = await supabase.from('tipos_cuenta').update({
    nombre: trimmedName,
    ...exclusiveAccountTypeFlags(Boolean(shared), Boolean(deposit), Boolean(saving)),
    es_publicidad: Boolean(advertising),
    cobros: Boolean(canCollect),
    retiros: Boolean(canWithdraw),
    is_off: false,
  }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteAccountType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_cuenta').update({ is_off: true }).eq('id', id)
  if (error) throw error
}

export async function createWalletType({ name, canCollect = true, canWithdraw = true }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del tipo de billetera no puede estar vacío')
  const { data: existing, error: existingError } = await supabase
    .from('tipos_billetera')
    .select('id')
    .eq('nombre', trimmedName)
    .eq('is_off', true)
    .limit(1)
    .maybeSingle()
  if (existingError) throw existingError

  const payload = {
    nombre: trimmedName,
    cobros: Boolean(canCollect),
    retiros: Boolean(canWithdraw),
    is_off: false,
  }
  const { data, error } = existing
    ? await supabase.from('tipos_billetera').update(payload).eq('id', existing.id).select().single()
    : await supabase.from('tipos_billetera').insert(payload).select().single()
  if (error) throw error
  return data
}

export async function updateWalletType(id, { name, canCollect = true, canWithdraw = true }) {
  requireSupabase()
  const trimmedName = normalizeEntityName(name)
  if (!trimmedName) throw new Error('El nombre del tipo de billetera no puede estar vacío')
  const { data: activeRows = [], error: listError } = await supabase
    .from('tipos_billetera')
    .select('id, nombre, is_off')
    .eq('is_off', false)
  if (listError) throw listError

  const duplicate = activeRows.find((row) => row.id !== id && normalizeEntityName(row.nombre) === trimmedName)
  if (duplicate) {
    const { error: disableError } = await supabase.from('tipos_billetera').update({ is_off: true }).eq('id', id)
    if (disableError) throw disableError
    return duplicate
  }

  const { data, error } = await supabase.from('tipos_billetera').update({
    nombre: trimmedName,
    cobros: Boolean(canCollect),
    retiros: Boolean(canWithdraw),
    is_off: false,
  }).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function deleteWalletType(id) {
  requireSupabase()
  const { error } = await supabase.from('tipos_billetera').update({ is_off: true }).eq('id', id)
  if (error) throw error
}

export async function getDefaultAccountTypeId() {
  requireSupabase()
  const { data, error } = await supabase.from('tipos_cuenta').select('id').eq('is_off', false).limit(1).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No hay tipos de cuenta configurados')
  return data.id
}

export async function createAccount({ holderId, walletId, alias = null, cuil = null, password = null, notes = null, typeId = null, active = false }) {
  requireSupabase()
  const resolvedTypeId = typeId ?? await getDefaultAccountTypeId()
  const payload = {
    titular_id: holderId,
    billetera_id: walletId,
    alias: alias?.trim() || null,
    cuil: cuil?.trim() || null,
    patron: password?.trim() || null,
    notas: notes?.trim() || null,
    tipo_cuenta_id: resolvedTypeId,
    activa: Boolean(active),
  }

  const { data, error } = await supabase.from('cuentas').upsert(payload, { onConflict: 'titular_id,billetera_id' }).select().maybeSingle()
  if (error) throw error
  await ensureSharedOrDepositAccountBoxLinks(data.id)
  return data
}

export async function getAccountByHolderWallet(holderId, walletId) {
  requireSupabase()
  const { data, error } = await supabase
    .from('cuentas')
    .select('id, alias, cuil, patron, notas, tipo_cuenta_id, activa, titular_id, billetera_id')
    .eq('titular_id', holderId)
    .eq('billetera_id', walletId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function updateAccount(id, { alias = null, cuil = null, password = null, notes = null, typeId = null, active = null }) {
  requireSupabase()
  const payload = {
    alias: alias?.trim() || null,
    cuil: cuil?.trim() || null,
    patron: password?.trim() || null,
    notas: notes?.trim() || null,
  }
  if (typeId !== null && typeId !== undefined) payload.tipo_cuenta_id = Number(typeId)
  if (active !== null && active !== undefined) payload.activa = Boolean(active)

  const { data, error } = await supabase.from('cuentas').update(payload).eq('id', id).select().maybeSingle()
  if (error) throw error
  if (payload.tipo_cuenta_id !== undefined || payload.activa !== undefined) {
    await ensureSharedOrDepositAccountBoxLinks(data.id)
  }
  return data
}

export async function deleteAccount(id) {
  requireSupabase()
  const { error } = await supabase.from('cuentas').delete().eq('id', id)
  if (error) throw error
}

export async function ensureAccountBoxLink({ accountId, boxId }) {
  requireSupabase()
  if (!accountId || !boxId) return null
  const { data, error } = await supabase.from('cuentas_x_caja').upsert({
    cuenta_id: accountId,
    caja_id: boxId,
  }, { onConflict: 'cuenta_id,caja_id' }).select().single()
  if (error) throw error
  return data
}

async function ensureSharedOrDepositAccountBoxLinks(accountId) {
  const { data: account, error: accountError } = await supabase
    .from('cuentas')
    .select('id, titular_id, billetera_id, activa, tipo_cuenta_id')
    .eq('id', accountId)
    .single()
  if (accountError) throw accountError

  const { data: accountType, error: typeError } = await supabase
    .from('tipos_cuenta')
    .select('es_compartido, es_deposito')
    .eq('id', account.tipo_cuenta_id)
    .single()
  if (typeError) throw typeError
  if (!(accountType.es_compartido || accountType.es_deposito)) return

  const { data: boxes, error: boxesError } = await supabase.from('cajas').select('id')
  if (boxesError) throw boxesError
  const boxIds = [...new Set((boxes || []).map(box => box.id))]
  if (!boxIds.length) return

  const membershipTables = [
    ['titulares_x_caja', 'titular_id', account.titular_id],
    ['billeteras_x_caja', 'billetera_id', account.billetera_id],
    ['cuentas_x_caja', 'cuenta_id', account.id],
  ]
  for (const [table, column, entityId] of membershipTables) {
    const { error } = await supabase.from(table).upsert(
      boxIds.map(boxId => ({ [column]: entityId, caja_id: boxId })),
      { onConflict: `${column},caja_id`, ignoreDuplicates: true },
    )
    if (error) throw error
  }

  if (!account.activa) return
  const { data: wallet, error: walletError } = await supabase
    .from('billeteras')
    .select('is_off')
    .eq('id', account.billetera_id)
    .single()
  if (walletError) throw walletError
  if (wallet.is_off) return

  const { data: openShifts, error: shiftsError } = await supabase
    .from('turnos')
    .select('id, caja_id')
    .eq('abierto', true)
    .in('caja_id', boxIds)
  if (shiftsError) throw shiftsError
  if (!openShifts?.length) return
  const { error: shiftLinksError } = await supabase.from('cuentas_x_turno').upsert(
    openShifts.map(shift => ({
      turno_id: shift.id,
      cuenta_id: account.id,
      caja_id: shift.caja_id,
      valor: 0,
      cobros: false,
      retiros: false,
    })),
    { onConflict: 'turno_id,cuenta_id,caja_id', ignoreDuplicates: true },
  )
  if (shiftLinksError) throw shiftLinksError
}

async function ensureActiveDepositAccountsAcrossBoxes() {
  const { data: depositTypes, error: typesError } = await supabase
    .from('tipos_cuenta')
    .select('id')
    .eq('es_deposito', true)
  if (typesError) throw typesError
  const depositTypeIds = (depositTypes || []).map(type => type.id)
  if (!depositTypeIds.length) return

  const { data: accounts, error: accountsError } = await supabase
    .from('cuentas')
    .select('id, titular_id, billetera_id')
    .eq('activa', true)
    .in('tipo_cuenta_id', depositTypeIds)
  if (accountsError) throw accountsError
  if (!accounts?.length) return

  const walletIds = [...new Set(accounts.map(account => account.billetera_id))]
  const { data: activeWallets, error: walletsError } = await supabase
    .from('billeteras')
    .select('id')
    .in('id', walletIds)
    .eq('is_off', false)
  if (walletsError) throw walletsError
  const activeWalletIds = new Set((activeWallets || []).map(wallet => String(wallet.id)))
  const activeAccounts = accounts.filter(account => activeWalletIds.has(String(account.billetera_id)))
  if (!activeAccounts.length) return

  const { data: boxes, error: boxesError } = await supabase.from('cajas').select('id')
  if (boxesError) throw boxesError
  const boxIds = [...new Set((boxes || []).map(box => box.id))]
  if (!boxIds.length) return

  const membershipTables = [
    ['titulares_x_caja', 'titular_id', [...new Set(activeAccounts.map(account => account.titular_id))]],
    ['billeteras_x_caja', 'billetera_id', [...new Set(activeAccounts.map(account => account.billetera_id))]],
    ['cuentas_x_caja', 'cuenta_id', activeAccounts.map(account => account.id)],
  ]
  for (const [table, column, entityIds] of membershipTables) {
    const { error } = await supabase.from(table).upsert(
      entityIds.flatMap(entityId => boxIds.map(boxId => ({ [column]: entityId, caja_id: boxId }))),
      { onConflict: `${column},caja_id`, ignoreDuplicates: true },
    )
    if (error) throw error
  }

  const { data: openShifts, error: shiftsError } = await supabase
    .from('turnos')
    .select('id, caja_id')
    .eq('abierto', true)
    .in('caja_id', boxIds)
  if (shiftsError) throw shiftsError
  if (!openShifts?.length) return

  const { error: shiftLinksError } = await supabase.from('cuentas_x_turno').upsert(
    activeAccounts.flatMap(account => openShifts.map(shift => ({
      turno_id: shift.id,
      cuenta_id: account.id,
      caja_id: shift.caja_id,
      valor: 0,
      cobros: false,
      retiros: false,
    }))),
    { onConflict: 'turno_id,cuenta_id,caja_id', ignoreDuplicates: true },
  )
  if (shiftLinksError) throw shiftLinksError
}

export async function setAccountAvailability({ shiftId, boxId, accountId, enabled = true, value = 0, canCollect = false, canWithdraw = false }) {
  requireSupabase()
  if (!accountId || !shiftId || !boxId) return null

  if (enabled) {
    await ensureAccountBoxLink({ accountId, boxId })
    const { data, error } = await supabase.from('cuentas_x_turno').upsert({
      turno_id: shiftId,
      cuenta_id: accountId,
      caja_id: boxId,
      valor: Number(value) || 0,
      cobros: Boolean(canCollect),
      retiros: Boolean(canWithdraw),
    }, { onConflict: 'turno_id,cuenta_id,caja_id' }).select().single()
    if (error) throw error
    return data
  }

  const { error } = await supabase
    .from('cuentas_x_turno')
    .update({ cobros: false, retiros: false })
    .eq('turno_id', shiftId)
    .eq('cuenta_id', accountId)
    .eq('caja_id', boxId)
  if (error) throw error
  return null
}

export async function setAccountBoxAvailability({ shiftId = null, boxId, accountId, enabled }) {
  requireSupabase()
  if (!accountId || !boxId) return null

  await ensureAccountBoxLink({ accountId, boxId })
  const { error: availabilityError } = await supabase
    .from('cuentas_x_caja')
    .update({ activa: Boolean(enabled) })
    .eq('cuenta_id', accountId)
    .eq('caja_id', boxId)
  if (availabilityError) throw availabilityError

  if (!shiftId) return null
  if (!enabled) {
    const { error } = await supabase
      .from('cuentas_x_turno')
      .update({ cobros: false, retiros: false })
      .eq('turno_id', shiftId)
      .eq('cuenta_id', accountId)
      .eq('caja_id', boxId)
    if (error) throw error
    return null
  }

  const { error } = await supabase.from('cuentas_x_turno').upsert({
    turno_id: shiftId,
    cuenta_id: accountId,
    caja_id: boxId,
    valor: 0,
    cobros: false,
    retiros: false,
  }, { onConflict: 'turno_id,cuenta_id,caja_id', ignoreDuplicates: true })
  if (error) throw error
  return null
}

export async function saveAppConfig({ name, image, imageMini, theme, showNotes }) {
  requireSupabase()
  const { data: existing, error: loadError } = await supabase.from('app_config').select('id').limit(1).maybeSingle()
  if (loadError) throw loadError

  const payload = {}
  if (name !== undefined) payload.nombre = name.trim() || 'Caja Europa'
  if (image !== undefined) payload.imagen = image
  if (imageMini !== undefined) payload.imagen_mini = imageMini
  if (theme !== undefined) payload.tema = Boolean(theme)
  if (showNotes !== undefined) payload.ver_notas = Boolean(showNotes)

  let promise
  if (existing) {
    promise = supabase.from('app_config').update(payload).eq('id', existing.id).select().single()
  } else {
    promise = supabase.from('app_config').insert({ nombre: 'Caja Europa', singleton: true, ...payload }).select().single()
  }

  const { data, error } = await promise
  if (error) throw error
  return data
}

export function getStoragePublicUrl(path) {
  if (!path) return null
  if (/^(data:|https?:\/\/)/i.test(path)) return path
  requireSupabase()
  return supabase.storage.from(APP_CONFIG_BUCKET).getPublicUrl(path).data.publicUrl
}

export async function replaceAppImage(original, imageMini) {
  requireSupabase()
  const storage = supabase.storage.from(APP_CONFIG_BUCKET)
  const uploads = [
    storage.upload(APP_IMAGE_PATH, original, { contentType: original.type || 'application/octet-stream', upsert: true, cacheControl: '0' }),
    storage.upload(APP_IMAGE_MINI_PATH, imageMini, { contentType: 'image/webp', upsert: true, cacheControl: '0' }),
  ]
  const results = await Promise.all(uploads)
  const failedUpload = results.find(({ error }) => error)
  if (failedUpload) throw failedUpload.error
  return saveAppConfig({ image: APP_IMAGE_PATH, imageMini: APP_IMAGE_MINI_PATH })
}

export async function deleteAppImage() {
  requireSupabase()
  const { error } = await supabase.storage.from(APP_CONFIG_BUCKET).remove([APP_IMAGE_PATH, APP_IMAGE_MINI_PATH])
  if (error) throw error
  return saveAppConfig({ image: null, imageMini: null })
}

export async function formatDatabase() {
  requireSupabase()
  const { error } = await supabase.rpc('format_caja_database')
  if (error) throw error
}

async function findOrCreate(table, match, values) {
  requireSupabase()
  let request = supabase.from(table).select('*')
  Object.entries(match).forEach(([column, value]) => {
    request = request.eq(column, value)
  })
  const { data: existing, error: findError } = await request.limit(1).maybeSingle()
  if (findError) throw findError
  if (existing) return existing

  const { data, error } = await supabase.from(table).insert(values).select().maybeSingle()
  if (error) throw error
  return data
}

export async function createUser({ names, phones, holders, createdAt, panelIds = [], boxIds = [], categoryIds = [], subplatformIds = [] }) {
  requireSupabase()
  const userNames = names.map(name => name.trim()).filter(Boolean)
  const userPhones = phones.map(phone => phone.trim()).filter(Boolean)
  const userHolders = holders.map(holder => holder.trim()).filter(Boolean)
  if (!userNames.length) throw new Error('Ingresá al menos un nombre de usuario')

  const userValues = {}
  if (createdAt) {
    const creationDate = new Date(createdAt)
    if (Number.isNaN(creationDate.getTime())) throw new Error('Ingresá una fecha de creación válida')
    userValues.fecha_creacion = creationDate.toISOString()
  }

  const selectedBoxes = new Set(boxIds.map(String))
  const selectedPanelIds = [...new Set(panelIds.map(Number).filter(Number.isFinite))]
  let panelRelations = []
  if (selectedPanelIds.length) {
    const { data: selectedPanels, error } = await supabase.from('paneles')
      .select('id, caja_id')
      .in('id', selectedPanelIds)
    if (error) throw error
    if (selectedPanels.length !== selectedPanelIds.length) throw new Error('Uno o más paneles seleccionados ya no existen')
    panelRelations = selectedPanels.map(panel => {
      selectedBoxes.add(String(panel.caja_id))
      return { caja_id: Number(panel.caja_id), panel_id: panel.id }
    })
  }
  const panelBoxIds = new Set(panelRelations.map(relation => String(relation.caja_id)))
  const userBoxRelations = [
    ...panelRelations,
    ...[...selectedBoxes].filter(cajaId => !panelBoxIds.has(cajaId)).map(cajaId => ({ caja_id: Number(cajaId), panel_id: null })),
  ]
  const { data: user, error: userError } = await supabase.from('usuarios')
    .insert(userValues)
    .select('id')
    .single()
  if (userError) throw userError

  const userSubplatformIds = [...new Set(subplatformIds.map(Number))]
  const writes = [
    { table: 'nombres_usuario', rows: userNames.map(nombre => ({ usuario_id: user.id, nombre })) },
    { table: 'telefonos_usuario', rows: userPhones.map(numero => ({ usuario_id: user.id, numero })) },
    { table: 'titulares_usuario', rows: userHolders.map(nombre => ({ usuario_id: user.id, nombre })) },
    { table: 'paneles_x_usuario', rows: userBoxRelations.map(relation => ({ ...relation, usuario_id: user.id })) },
    { table: 'categorias_x_usuario', rows: [...new Set(categoryIds.map(Number).filter(Number.isFinite))].map(categoria_id => ({ usuario_id: user.id, categoria_id })) },
    { table: 'subplataformas_x_usuario', rows: userSubplatformIds.map(subplataforma_id => ({ usuario_id: user.id, subplataforma_id })) },
  ].filter(write => write.rows.length)

  const results = await Promise.allSettled(writes.map(async ({ table, rows }) => {
    const { error } = await supabase.from(table).insert(rows)
    if (error) throw error
  }))
  const failedWrite = results.find(result => result.status === 'rejected')
  if (failedWrite) {
    const { error: rollbackError } = await supabase.from('usuarios').delete().eq('id', user.id)
    if (rollbackError) {
      throw new Error(`${failedWrite.reason.message}. No se pudo revertir el alta incompleta: ${rollbackError.message}`)
    }
    throw failedWrite.reason
  }
  return user
}

export async function updateUser({ userId, names, phones, holders, createdAt, panelIds = [], boxIds = [], categoryIds = [], subplatformIds = [] }) {
  requireSupabase()
  const userNames = names.map(name => name.trim()).filter(Boolean)
  const userPhones = phones.map(phone => phone.trim()).filter(Boolean)
  const userHolders = holders.map(holder => holder.trim()).filter(Boolean)
  if (!userNames.length) throw new Error('Ingresá al menos un nombre de usuario')

  const creationDate = new Date(createdAt)
  if (!createdAt || Number.isNaN(creationDate.getTime())) throw new Error('Ingresá una fecha de creación válida')

  const selectedBoxes = new Set(boxIds.map(String))
  const selectedPanelIds = [...new Set(panelIds.map(Number).filter(Number.isFinite))]
  let panelRelations = []
  if (selectedPanelIds.length) {
    const { data: selectedPanels, error } = await supabase.from('paneles')
      .select('id, caja_id')
      .in('id', selectedPanelIds)
    if (error) throw error
    if (selectedPanels.length !== selectedPanelIds.length) throw new Error('Uno o más paneles seleccionados ya no existen')
    panelRelations = selectedPanels.map(panel => {
      selectedBoxes.add(String(panel.caja_id))
      return { caja_id: Number(panel.caja_id), panel_id: panel.id, usuario_id: userId }
    })
  }
  const panelBoxIds = new Set(panelRelations.map(relation => String(relation.caja_id)))
  const boxRelations = [
    ...panelRelations,
    ...[...selectedBoxes].filter(cajaId => !panelBoxIds.has(cajaId)).map(cajaId => ({
      caja_id: Number(cajaId),
      panel_id: null,
      usuario_id: userId,
    })),
  ]
  const categories = [...new Set(categoryIds.map(Number).filter(Number.isFinite))]
    .map(categoria_id => ({ usuario_id: userId, categoria_id }))
  const subplatforms = [...new Set(subplatformIds.map(Number).filter(Number.isFinite))]
    .map(subplataforma_id => ({ usuario_id: userId, subplataforma_id }))

  const { error: userError } = await supabase.from('usuarios')
    .update({ fecha_creacion: creationDate.toISOString() })
    .eq('id', userId)
  if (userError) throw userError

  const replacements = [
    { table: 'nombres_usuario', rows: userNames.map(nombre => ({ usuario_id: userId, nombre })) },
    { table: 'telefonos_usuario', rows: userPhones.map(numero => ({ usuario_id: userId, numero })) },
    { table: 'titulares_usuario', rows: userHolders.map(nombre => ({ usuario_id: userId, nombre })) },
    { table: 'paneles_x_usuario', rows: boxRelations },
    { table: 'subplataformas_x_usuario', rows: subplatforms },
  ]
  for (const { table, rows } of replacements) {
    const { error } = await supabase.from(table).delete().eq('usuario_id', userId)
    if (error) throw error
    if (rows.length) {
      const { error: insertError } = await supabase.from(table).insert(rows)
      if (insertError) throw insertError
    }
  }

  const { data: existingCategories, error: existingCategoriesError } = await supabase
    .from('categorias_x_usuario')
    .select('categoria_id')
    .eq('usuario_id', userId)
  if (existingCategoriesError) throw existingCategoriesError

  const selectedCategoryIds = new Set(categories.map(category => String(category.categoria_id)))
  const removedCategoryIds = existingCategories
    .map(category => category.categoria_id)
    .filter(categoryId => !selectedCategoryIds.has(String(categoryId)))
  if (removedCategoryIds.length) {
    const { error: deleteCategoriesError } = await supabase.from('categorias_x_usuario')
      .delete()
      .eq('usuario_id', userId)
      .in('categoria_id', removedCategoryIds)
    if (deleteCategoriesError) throw deleteCategoriesError
  }

  if (categories.length) {
    const { error: upsertCategoriesError } = await supabase.from('categorias_x_usuario')
      .upsert(categories, {
        onConflict: 'categoria_id,usuario_id',
        ignoreDuplicates: true,
      })
    if (upsertCategoriesError) throw upsertCategoriesError
  }

  const { data: savedCategories, error: savedCategoriesError } = await supabase
    .from('categorias_x_usuario')
    .select('categoria_id')
    .eq('usuario_id', userId)
  if (savedCategoriesError) throw savedCategoriesError
  const savedCategoryIds = new Set(savedCategories.map(category => String(category.categoria_id)))
  if (savedCategoryIds.size !== selectedCategoryIds.size
    || [...selectedCategoryIds].some(categoryId => !savedCategoryIds.has(categoryId))) {
    throw new Error('No se pudieron actualizar las categorías. Verificá que la política de DELETE de categorias_x_usuario esté aplicada en Supabase (supabase_fix_categorias_x_usuario_rls.sql).')
  }
}

export async function setUserBlocked(userId, blocked) {
  requireSupabase()
  const { error } = await supabase.from('usuarios')
    .update({ bloqueado: Boolean(blocked) })
    .eq('id', userId)
  if (error) throw error
}

function advertisingPeriod(name) {
  const normalized = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  if (normalized.includes('noche')) return 'night'
  if (normalized.includes('manana')) return 'morning'
  if (normalized.includes('tarde')) return 'afternoon'
  return null
}

function shouldInheritAdvertising(previousPeriod, nextPeriod) {
  return (previousPeriod === 'night' && nextPeriod === 'morning')
    || (previousPeriod === 'morning' && nextPeriod === 'afternoon')
}

async function ensureAdvertisingLines(shiftId, minimumLines = 2) {
  const advertising = await findOrCreate('publicidad', { turno_id: shiftId }, { turno_id: shiftId })
  const { data: lines, error } = await supabase
    .from('lineas_publicidad')
    .select('id')
    .eq('publicidad_id', advertising.id)
    .order('id', { ascending: true })
  if (error) throw error

  const missingLines = Math.max(0, minimumLines - (lines || []).length)
  if (!missingLines) return

  const { error: insertError } = await supabase.from('lineas_publicidad').insert(
    Array.from({ length: missingLines }, () => ({ publicidad_id: advertising.id })),
  )
  if (insertError) throw insertError
}

async function ensureLink(table, match, values = match) {
  await findOrCreate(table, match, values)
}

export async function createInitialSetup({ boxName, shiftName = null, startTime = '00:00', endTime = '08:00', holderNames, walletNames, initialAmount = 0, createShift = true }) {
  requireSupabase()
  const color = await findOrCreate('colores', { nombre: 'Tema inicial' }, { nombre: 'Tema inicial', hex: '#C7A0FF' })
  await findOrCreate('app_config', { singleton: true }, { nombre: 'Caja Europa', icono: 'banknote', tema: false, ver_notas: true, singleton: true })
  const walletType = await findOrCreate('tipos_billetera', { nombre: 'Cobros y retiros' }, { nombre: 'Cobros y retiros', cobros: true, retiros: true, is_off: false })
  const accountType = await findOrCreate('tipos_cuenta', { nombre: 'Cuenta operativa' }, { nombre: 'Cuenta operativa', cobros: true, retiros: true, ahorro: false, es_deposito: false, is_off: false })
  const box = await findOrCreate('cajas', { nombre: boxName }, { nombre: boxName, color_id: color.id, es_publicidad: false })

  const wallets = []
  for (const name of walletNames) {
    wallets.push(await findOrCreate('billeteras', { nombre: name }, { nombre: name, tipo_billetera_id: walletType.id }))
  }
  const holders = []
  for (const name of holderNames) {
    holders.push(await findOrCreate('titulares', { nombre: name }, { nombre: name }))
  }
  for (const holder of holders) await ensureLink('titulares_x_caja', { titular_id: holder.id, caja_id: box.id })
  for (const wallet of wallets) await ensureLink('billeteras_x_caja', { billetera_id: wallet.id, caja_id: box.id })

  for (const holder of holders) {
    for (const wallet of wallets) {
      const account = await findOrCreate('cuentas', { titular_id: holder.id, billetera_id: wallet.id }, {
        titular_id: holder.id, billetera_id: wallet.id, alias: null, tipo_cuenta_id: accountType.id, activa: false,
      })
      await ensureLink('cuentas_x_caja', { cuenta_id: account.id, caja_id: box.id })
    }
  }

  if (!createShift) return null
  if (!shiftName?.trim()) throw new Error('El nombre del turno es obligatorio')

  const shiftType = await findOrCreate('tipos_turno', { caja_id: box.id, nombre: shiftName }, { caja_id: box.id, nombre: shiftName, color_id: color.id })
  const day = await findOrCreate('dias_turno', { tipo_turno_id: shiftType.id, nombre: `${shiftName} inicial` }, {
    nombre: `${shiftName} inicial`, dia_semana: new Date().getDay() || 7, hora_inicio: startTime, hora_fin: endTime, cruza_medianoche: false, tipo_turno_id: shiftType.id,
  })
  const { data: openShift, error: shiftError } = await supabase.from('turnos').select('*').eq('caja_id', box.id).eq('abierto', true).limit(1).maybeSingle()
  if (shiftError) throw shiftError
  const shift = openShift || (await supabase.from('turnos').insert({ dia_turno_id: day.id, abierto: true, caja_inicial: Number(initialAmount) || 0, redondeo: 0 }).select().single()).data
  if (!shift) throw new Error('No se pudo crear el turno inicial')
  await ensureShiftTasks(shift.id, box.id)

  for (const holder of holders) {
    for (const wallet of wallets) {
      const account = await findOrCreate('cuentas', { titular_id: holder.id, billetera_id: wallet.id }, {
        titular_id: holder.id, billetera_id: wallet.id, alias: null, tipo_cuenta_id: accountType.id, activa: false,
      })
      await ensureLink('cuentas_x_turno', { turno_id: shift.id, cuenta_id: account.id, caja_id: box.id }, {
        turno_id: shift.id, cuenta_id: account.id, caja_id: box.id, valor: 0, cobros: false, retiros: false,
      })
    }
  }

  await ensureAdvertisingLines(shift.id)
  await ensureShiftChips(shift.id, box.id)
  await findOrCreate('bonos', { turno_id: shift.id }, { turno_id: shift.id, total_otorgado: 0, total_recuperado: 0, total_publicidad: 0, numero_bonos: 0 })
  await findOrCreate('logistica', { turno_id: shift.id }, { turno_id: shift.id })
  return shift
}

export async function loadShiftBonusId(shiftId) {
  const bonuses = await query('bonos', 'id', request => request.eq('turno_id', shiftId).limit(1))
  return bonuses[0]?.id ?? null
}

export async function loadShiftRealtimeData(shiftId, changedTables) {
  requireSupabase()
  const [bonuses, chips] = await Promise.all([
    changedTables.includes('bonos')
      ? loadBonusLinesForShift(shiftId)
      : Promise.resolve(undefined),
    changedTables.includes('fichas')
      ? loadChipsForShift(shiftId)
      : Promise.resolve(undefined),
  ])
  return {
    ...(bonuses === undefined ? {} : { bonuses }),
    ...(chips === undefined ? {} : { chips }),
  }
}

export async function loadStatistics(from, to, cajaIds = null) {
  const [shifts, tips, expenses, bonuses] = await Promise.all([
    query('turnos', 'id, abierto, fecha_hora_inicio, fecha_hora_fin, caja_inicial, caja_final, redondeo, caja_id, dias_turno(nombre, hora_inicio, hora_fin, tipos_turno(nombre))', request => {
      let next = request.gte('fecha_hora_inicio', from).lte('fecha_hora_inicio', to).order('fecha_hora_inicio', { ascending: false })
      if (Array.isArray(cajaIds)) next = next.in('caja_id', cajaIds)
      else if (cajaIds != null) next = next.eq('caja_id', cajaIds)
      return next
    }),
    query('propinas', 'id, monto, fecha_hora_creacion, turno_id, turnos!inner(fecha_hora_inicio, caja_id)', request => {
      let next = request.gte('fecha_hora_creacion', from).lte('fecha_hora_creacion', to)
      if (Array.isArray(cajaIds)) next = next.in('turnos.caja_id', cajaIds)
      else if (cajaIds != null) next = next.eq('turnos.caja_id', cajaIds)
      return next
    }),
    query('gastos', 'id, monto, notas, tarea_x_turno_id, fecha_hora_creacion, turno_id, tipos_gasto(nombre, invertir_signo), turnos!inner(fecha_hora_inicio, caja_id)', request => {
      let next = request.gte('fecha_hora_creacion', from).lte('fecha_hora_creacion', to)
      if (Array.isArray(cajaIds)) next = next.in('turnos.caja_id', cajaIds)
      else if (cajaIds != null) next = next.eq('turnos.caja_id', cajaIds)
      return next
    }),
    queryAll('lineas_bonos', 'id, valor, monto_carga, recuperado, es_publicidad, plataforma_origen, fecha_hora_creacion, bonos!inner(turno_id, turnos!inner(fecha_hora_inicio, caja_id))', request => {
      let next = request.gte('fecha_hora_creacion', from).lte('fecha_hora_creacion', to)
      if (Array.isArray(cajaIds)) next = next.in('bonos.turnos.caja_id', cajaIds)
      else if (cajaIds != null) next = next.eq('bonos.turnos.caja_id', cajaIds)
      return next.order('id', { ascending: true })
    }),
  ])
  if (!shifts.length) return { shifts, tips, expenses, bonuses }

  const shiftIds = shifts.map(shift => shift.id)
  const [chips, taCharges, foundMoney, movements] = await Promise.all([
    query('fichas', 'id, turno_id, fichas_inicial, fichas_final, plataforma_id, plataformas(nombre), cargas_fichas(valor, fecha_hora_creacion)', request => request.in('turno_id', shiftIds)),
    query('cargas_ta', 'id, turno_id, monto, fecha_hora_creacion', request => request.in('turno_id', shiftIds)),
    query('dinero_encontrado', 'id, monto, fecha_hora_creacion, cuentas_x_turno!inner(turno_id)', request => request.in('cuentas_x_turno.turno_id', shiftIds)),
    query('movimientos', 'id, turno_id, turno_destino_id, caja_desde_id, caja_hasta_id, monto, es_ahorro, fecha_hora_creacion', request => request.gte('fecha_hora_creacion', from).lte('fecha_hora_creacion', to)),
  ])
  return { shifts, tips, expenses, bonuses, chips, taCharges, foundMoney, movements }
}
