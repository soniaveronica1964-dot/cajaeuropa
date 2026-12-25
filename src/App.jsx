import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ObjectiveSettings, ObjectiveStrip } from './Objectives'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  BarChart3,
  Banknote,
  Bell,
  Boxes,
  Camera,
  Check,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CircleDollarSign,
  Clock3,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Gift,
  GripVertical,
  LayoutGrid,
  ListTodo,
  LogOut,
  LockKeyhole,
  Megaphone,
  Pencil,
  Plus,
  Percent,
  RefreshCw,
  Search,
  Send,
  Settings2,
  LockKeyholeOpen,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Upload,
  UserRound,
  Users,
  WalletCards,
  X,
} from 'lucide-react'

const EmojiPicker = React.lazy(() => import('emoji-picker-react'))
const loadSpanishEmojiData = () => import('emoji-picker-react/data/emojis-es')
import {
  createAccount,
  createAccountType,
  createBonusLine,
  createBonusCondition,
  createBonusType,
  createColor,
  createBox,
  createDayShifts,
  createDayShift,
  createShift,
  createExpense,
  createExpenseType,
  createHolder,
  createWalletType,
  createInitialSetup,
  resetShiftHistory,
  resetSalaryQuincena,
  createPlatform,
  createPanel,
  createUserCategory,
  createSubplatform,
  createShiftType,
  createTip,
  extractSalary,
  createSalaryHolder,
  createShiftTask,
  deleteExpenseLine,
  deleteShiftTask,
  deleteTipLine,
  deleteTaChargeLine,
  deleteFoundMoneyLine,
  updateExpenseLine,
  updateTipLine,
  updateTaChargeLine,
  updateFoundMoneyLine,
  createTaCharge,
  createFoundMoney,
  createTransferMovement,
  updateSavingsMovement,
  deleteSavingsMovement,
  updateTransferMovement,
  deleteTransferMovement,
  createChipLoad,
  createLogisticsLine,
  saveShiftNotes,
  createWallet,
  deleteAccountType,
  deleteBonusLine,
  deleteBonusCondition,
  deleteBonusType,
  deleteColor,
  deleteBox,
  deleteDayShift,
  deleteWalletType,
  deleteExpenseType,
  deleteHolder,
  deletePlatform,
  deletePanel,
  deleteUserCategory,
  deleteSubplatform,
  deleteShiftType,
  deleteWallet,
  closeShift,
  closeAndStartNextShift,
  createState,
  createUser,
  updateUser,
  deleteState,
  formatDatabase,
  loadBonusCatalog,
  loadCurrentShiftData,
  loadPendingShiftTasks,
  loadShiftHistory,
  loadStatistics,
  getAccountByHolderWallet,
  deleteAppImage,
  getStoragePublicUrl,
  replaceAppImage,
  reorderEntityOrder,
  saveAppConfig,
  setUserBlocked,
  setAccountAvailability,
  setAccountBoxAvailability,
  updateAccount,
  updateAccountFlags,
  updateAccountType,
  updateAccountValue,
  updateAccountValueOwner,
  updateBonusLine,
  updateAdvertisingLine,
  updateAdvertisingDistribution,
  updateChipFinal,
  updateLogisticsLine,
  updateColor,
  updateWalletType,
  updateBonusCondition,
  updateSubplatform,
  updateBonusType,
  updateBox,
  updateDayShift,
  updateExpenseType,
  updateHolder,
  updatePlatform,
  updatePanel,
  updateUserCategory,
  updateShiftRounding,
  updateState,
  updateShiftType,
  updateWallet,
  updateSalaryHolder,
  updateSalaryAccount,
  updateSalaryAccountValue,
  updateShiftTask,
  updateShiftTaskDefinition,
  saveSalaryAccountAssignment,
  loadShiftBonusId,
  loadShiftRealtimeData,
} from './lib/data'
import {
  DATABASE_SAVE_EVENT,
  getPendingDatabaseWrites,
  supabase,
  trackPendingDatabaseWrite,
  waitForPendingDatabaseWrites,
} from './lib/supabase'
import SnapshotReport from './SnapshotReport'
import Statistics, { makeStatisticsRows } from './Statistics'
import { deleteGanamosAccount, loadGanamosAccounts, saveGanamosAccount } from './lib/platformApi'

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
const moneyWithCents = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numberWithCents = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const numberWithoutCents = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })
const numberCompact = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
const LAST_SAVED_STORAGE_KEY = 'caja:last-saved-at'

function PagePortal({ children }) {
  return createPortal(children, document.body)
}

function currentDateTimeInput() {
  const localDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  return localDate.toISOString().slice(0, 16)
}

function findCurrentShiftDay(days, now) {
  const currentWeekday = now.getDay() || 7
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const parseMinutes = (time) => {
    const [hour, minute] = String(time || '').split(':').map(Number)
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
    return hour * 60 + minute
  }
  const matchingDays = days.filter((day) => {
    const weekday = Number(day.dia_semana)
    const start = parseMinutes(day.hora_inicio)
    const end = parseMinutes(day.hora_fin)
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7 || start === null || end === null) return false

    if (day.cruza_medianoche) {
      const followingWeekday = weekday === 7 ? 1 : weekday + 1
      return (currentWeekday === weekday && currentMinutes >= start)
        || (currentWeekday === followingWeekday && currentMinutes < end)
    }

    return currentWeekday === weekday && currentMinutes >= start && currentMinutes < end
  })

  if (!matchingDays.length) throw new Error('No hay un turno configurado que cubra el día y horario actuales.')
  if (matchingDays.length > 1) throw new Error('Hay varios turnos configurados para el horario actual.')
  return matchingDays[0]
}

function findNextShiftDay(days, currentDay) {
  const parseMinutes = (time) => {
    const [hour, minute] = String(time || '').split(':').map(Number)
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null
    return hour * 60 + minute
  }
  const currentWeekday = Number(currentDay?.dia_semana)
  const currentStart = parseMinutes(currentDay?.hora_inicio)
  if (!Number.isInteger(currentWeekday) || currentWeekday < 1 || currentWeekday > 7 || currentStart === null) {
    throw new Error('No se pudo identificar el horario del turno actual.')
  }

  const orderedDays = days
    .map((day) => {
      const weekday = Number(day.dia_semana)
      const start = parseMinutes(day.hora_inicio)
      if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7 || start === null) return null
      return { day, weekdayOffset: (weekday - currentWeekday + 7) % 7, start }
    })
    .filter(Boolean)
    .filter(({ day, weekdayOffset, start }) => (
      String(day.id) !== String(currentDay.id)
      && (weekdayOffset > 0 || start > currentStart)
    ))
    .sort((left, right) => left.weekdayOffset - right.weekdayOffset || left.start - right.start || Number(left.day.id) - Number(right.day.id))

  if (orderedDays.length) return orderedDays[0].day

  const currentDayEntry = days.find((day) => String(day.id) === String(currentDay.id))
  if (currentDayEntry) return currentDayEntry
  throw new Error('No hay turnos configurados para esta caja.')
}

function getShiftCashTotal(data) {
  const boxId = data.shift?.caja_id
  return (data.accounts || []).reduce((total, account) => {
    const accountType = (data.accountTypes || []).find((type) => (
      String(type.id) === String(account.cuentas?.tipo_cuenta_id)
    ))
    if (accountType?.ahorro) return total

    if (accountType?.es_compartido || accountType?.es_deposito) {
      if (account.cuentas?.activa === false) return total
      const sharedBalance = data.sharedAccountBalances?.[account.cuenta_id]
      const ownerBoxId = sharedBalance
        ? sharedBalance.ownerBoxId
        : account.caja_id ?? boxId
      if (ownerBoxId == null || String(ownerBoxId) !== String(boxId)) return total
      return total + Number(sharedBalance?.value ?? account.valor ?? 0)
    }

    return total + Number(account.valor || 0)
  }, 0)
}

function readLastSavedAt() {
  try {
    return globalThis.localStorage.getItem(LAST_SAVED_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

function parseLocalizedAmount(value) {
  const raw = String(value).trim().replace(/\s/g, '')
  if (!raw) return 0
  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : /^-?\d{1,3}(?:\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function sumMovementAmounts(rows = []) {
  return rows.reduce((sum, row) => sum + Number(row.monto || 0), 0)
}

function isSavingsAccount(account, accountTypes = []) {
  const accountType = account.accountType || accountTypes.find(type => (
    String(type.id) === String(account.cuentas?.tipo_cuenta_id)
  ))
  return Boolean(accountType?.ahorro)
}

function savingsAccountsFor(accounts = []) {
  return accounts.filter(account => account.accountType?.ahorro)
}

function savingsAccountHolderId(account) {
  return String(account.cuentas?.titular_id ?? account.cuentas?.titulares?.id ?? '')
}

function savingsAccountWalletId(account) {
  return String(account.cuentas?.billetera_id ?? account.cuentas?.billeteras?.id ?? '')
}

function savingsHoldersFor(accounts) {
  return [...new Map(accounts.map(account => [
    savingsAccountHolderId(account),
    account.cuentas?.titulares?.nombre || 'Sin titular',
  ])).entries()]
}

function calculateChipDifference(chips = []) {
  return chips.reduce((sum, chip) => sum + Number(chip.fichas_inicial || 0) - Number(chip.fichas_final || 0), 0)
}

function signedExpenseImpact(rows = []) {
  return rows.reduce((sum, row) => {
    const amount = Number(row.monto || 0)
    return sum + (row.tipos_gasto?.invertir_signo ? -amount : amount)
  }, 0)
}

function calculateTransferImpact({ shiftId, shiftBoxId, movements = [] }) {
  return movements.reduce((sum, movement) => {
    const amount = Number(movement.monto || 0)
    if (movement.es_ahorro) {
      if (shiftBoxId == null) return sum
      if (String(movement.caja_desde_id) === String(shiftBoxId)) return sum + amount
      if (String(movement.caja_hasta_id) === String(shiftBoxId)) return sum - amount
      return sum
    }
    if (String(movement.turno_id) === String(shiftId)) return sum + amount
    if (String(movement.turno_destino_id) === String(shiftId)) return sum - amount
    return sum
  }, 0)
}

function calculateCashDiscrepancy({ shiftId, shiftBoxId, cashDifference, countedChipDifference, rounding, bonuses, expenses, tips, taCharges, foundMoney, savingsMovements, transferMovements }) {
  const bonusImpact = bonusNetTotal(bonuses)
  const transferImpact = calculateTransferImpact({ shiftId, movements: transferMovements })
  const savingsImpact = calculateTransferImpact({ shiftId, shiftBoxId, movements: savingsMovements })
  return cashDifference
    - countedChipDifference
    + rounding
    + bonusImpact
    + transferImpact
    + signedExpenseImpact(expenses)
    + sumMovementAmounts(taCharges)
    + savingsImpact
    - sumMovementAmounts(tips)
    - sumMovementAmounts(foundMoney)
}

async function createAppImagePayload(file) {
  const image = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'))
    reader.readAsDataURL(file)
  })
  const preview = new Image()
  preview.src = image
  await preview.decode()

  const scale = Math.min(1, 256 / Math.max(preview.naturalWidth, preview.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(preview.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(preview.naturalHeight * scale))
  canvas.getContext('2d').drawImage(preview, 0, 0, canvas.width, canvas.height)

  const imageMini = await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('No se pudo generar la imagen miniatura'))
    }, 'image/webp', 0.88)
  })

  return { original: file, imageMini }
}

async function downloadImageAsPng(imageUrl, fileName) {
  const response = await fetch(imageUrl)
  if (!response.ok) throw new Error(`No se pudo descargar la imagen (${response.status})`)
  const sourceUrl = URL.createObjectURL(await response.blob())
  let pngUrl
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No se pudo preparar la imagen PNG')
    context.drawImage(image, 0, 0)
    const png = await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob)
        else reject(new Error('No se pudo convertir la imagen a PNG'))
      }, 'image/png')
    })
    pngUrl = URL.createObjectURL(png)
    const link = document.createElement('a')
    link.href = pngUrl
    link.download = `${fileName}.png`
    document.body.append(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(sourceUrl)
    if (pngUrl) setTimeout(() => URL.revokeObjectURL(pngUrl), 1000)
  }
}

const navItems = [
  ['dashboard', 'Caja', LayoutGrid],
  ['stats', 'Estadísticas', BarChart3],
  ['logistics', 'Logística', WalletCards],
  ['users', 'Usuarios', Users],
  ['bonuses', 'Estados', Gift],
  ['settings', 'Configuración', Settings2],
]

const LAST_BOX_STORAGE_KEY = 'cajaeuropa:last-selected-box'
const ACCOUNT_SECTIONS_STORAGE_KEY = 'cajaeuropa:account-sections'

function getAuthDisplayName(user) {
  const displayName = user?.user_metadata?.display_name
  if (typeof displayName === 'string' && displayName.trim()) return displayName.trim()
  const fullName = user?.user_metadata?.full_name
  if (typeof fullName === 'string' && fullName.trim()) return fullName.trim()
  return user?.email?.split('@')[0] || 'Usuario'
}

function hasInvertedDashboardLayout(user) {
  return user?.user_metadata?.invert_publicity_expenses === true
}

function hasSectionScrollEnabled(user) {
  return user?.user_metadata?.section_scroll !== false
}

function hasAnimationsEnabled(user) {
  return user?.user_metadata?.animations !== false
}

function normalizeProfileColor(color) {
  if (typeof color !== 'string') return null
  const value = color.trim()
  if (/^#[\da-f]{6}$/i.test(value)) return value.toLowerCase()
  if (/^#[\da-f]{3}$/i.test(value)) {
    return `#${[...value.slice(1)].map(channel => channel + channel).join('')}`.toLowerCase()
  }
  return null
}

function getNameInitials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.length > 1
    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    : (parts[0]?.slice(0, 2) || 'U').toUpperCase()
}

function readStoredAccountSections() {
  try {
    const stored = globalThis.localStorage.getItem(ACCOUNT_SECTIONS_STORAGE_KEY)
    if (!stored) return { deposit: true, shared: false, saving: false }
    const parsed = JSON.parse(stored)
    return {
      deposit: parsed.deposit ?? true,
      shared: parsed.shared ?? false,
      saving: parsed.saving ?? false,
    }
  } catch {
    return { deposit: true, shared: false, saving: false }
  }
}

function App({ authUser, onSignOut, onUpdateProfile }) {
  const [view, setView] = useState('dashboard')
  const [openGoal, setOpenGoal] = useState(false)
  const [toast, setToast] = useState('')
  const [userCreateOpen, setUserCreateOpen] = useState(false)
  const [userEditing, setUserEditing] = useState(null)
  const [closeBoxDialogOpen, setCloseBoxDialogOpen] = useState(false)
  const [closeShiftDialogOpen, setCloseShiftDialogOpen] = useState(false)
  const [appData, setAppData] = useState(null)
  const [shiftHistory, setShiftHistory] = useState([])
  const [shiftNavigationLoading, setShiftNavigationLoading] = useState(false)
  const [boxLoading, setBoxLoading] = useState(false)
  const [syncingShift, setSyncingShift] = useState(false)
  const [selectedBoxId, setSelectedBoxId] = useState(null)
  const [selectedBoxAccent, setSelectedBoxAccent] = useState('#72d7ca')
  const [loadError, setLoadError] = useState('')
  const [cashDiscrepancyPreview, setCashDiscrepancyPreview] = useState(null)
  const [capturingSnapshot, setCapturingSnapshot] = useState(false)
  const [saveStatus, setSaveStatus] = useState('saved')
  const [pendingDatabaseWrites, setPendingDatabaseWrites] = useState(getPendingDatabaseWrites)
  const [lastSavedAt, setLastSavedAt] = useState(readLastSavedAt)
  const [faviconRevision, setFaviconRevision] = useState(0)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [showBackToBottom, setShowBackToBottom] = useState(false)
  const [historicalShiftPickerOpen, setHistoricalShiftPickerOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const snapshotRef = useRef(null)
  const editStatusTimer = useRef(null)
  const editStatusFrame = useRef(null)
  const operatorName = authUser ? getAuthDisplayName(authUser) : 'Marina Ríos'

  useEffect(() => {
    let cancelled = false
    const loadInitialData = async () => {
      const initialData = await loadCurrentShiftData()
      const searchParams = new URLSearchParams(globalThis.location.search)
      const requestedBoxId = searchParams.get('box')
      const requestedShiftId = searchParams.get('shift')
      const requestedBox = initialData.boxes.find(box => String(box.id) === String(requestedBoxId))
      let initialBoxId = null
      try {
        const storedBoxId = globalThis.localStorage.getItem(LAST_BOX_STORAGE_KEY)
        const storedBoxExists = storedBoxId != null
          && initialData.boxes.some(box => String(box.id) === String(storedBoxId))
        initialBoxId = requestedBox?.id ?? (storedBoxExists
          ? initialData.boxes.find(box => String(box.id) === String(storedBoxId)).id
          : initialData.shift?.caja_id ?? initialData.boxes?.[0]?.id ?? null)
      } catch {
        initialBoxId = requestedBox?.id ?? initialData.shift?.caja_id ?? initialData.boxes?.[0]?.id ?? null
      }
      if (requestedShiftId && (!requestedBox || String(requestedBox.id) !== String(initialBoxId))) {
        throw new Error('No se pudo identificar la caja del turno solicitado.')
      }
      const canReuseInitialData = requestedShiftId == null
        && initialData.shift
        && String(initialData.shift.caja_id) === String(initialBoxId)
      let [freshData, history] = canReuseInitialData
        ? await Promise.all([Promise.resolve(initialData), loadShiftHistory(initialBoxId)])
        : await Promise.all([
          initialBoxId == null
            ? Promise.resolve(initialData)
            : loadCurrentShiftData(initialBoxId, requestedShiftId),
          loadShiftHistory(initialBoxId),
        ])
      if (requestedShiftId && String(freshData.shift?.id) !== String(requestedShiftId)) {
        throw new Error('No se encontró el turno solicitado para esa caja.')
      }
      if (!freshData.shift && history[0]) {
        freshData = await loadCurrentShiftData(initialBoxId, history[0].id)
      }
      if (cancelled) return
      setAppData(freshData)
      setSelectedBoxId(initialBoxId)
      setSelectedBoxAccent(freshData.boxes?.find((box) => String(box.id) === String(initialBoxId))?.colores?.hex || '#72d7ca')
      setShiftHistory(history)
    }
    loadInitialData().catch((error) => {
      if (!cancelled) setLoadError(error.message || 'No se pudieron cargar los datos de Supabase.')
    })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const activeShift = appData?.shift
    if (!supabase || !activeShift?.abierto || activeShift.id == null) return undefined

    const shiftId = activeShift.id
    let cancelled = false
    let channel
    let refreshTimer = null
    let refreshing = false
    let refreshQueued = false
    let connectionErrorReported = false
    const pendingTables = new Set()

    const flushRefresh = async () => {
      refreshTimer = null
      if (cancelled) return
      if (refreshing) {
        refreshQueued = true
        return
      }

      const changedTables = [...pendingTables]
      pendingTables.clear()
      if (!changedTables.length) return

      refreshing = true
      try {
        const freshData = await loadShiftRealtimeData(shiftId, changedTables)
        if (!cancelled) {
          setAppData(current => (
            current && String(current.shift?.id) === String(shiftId)
              ? { ...current, ...freshData }
              : current
          ))
        }
      } catch (error) {
        if (!cancelled) {
          console.error('No se pudieron actualizar bonos o fichas en tiempo real:', error)
          setToast('No se pudieron actualizar bonos o fichas en tiempo real')
        }
      } finally {
        refreshing = false
        if (!cancelled && (refreshQueued || pendingTables.size)) {
          refreshQueued = false
          scheduleRefresh()
        }
      }
    }

    const scheduleRefresh = (table) => {
      if (table) pendingTables.add(table)
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => { void flushRefresh() }, 350)
    }

    const startSubscription = async () => {
      const bonusId = await loadShiftBonusId(shiftId)
      if (cancelled) return

      let nextChannel = supabase
        .channel(`active-shift-sync-${shiftId}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'fichas',
          filter: `turno_id=eq.${shiftId}`,
        }, () => scheduleRefresh('fichas'))
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'bonos',
          filter: `turno_id=eq.${shiftId}`,
        }, () => scheduleRefresh('bonos'))

      if (bonusId != null) {
        nextChannel = nextChannel.on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'lineas_bonos',
          filter: `bono_id=eq.${bonusId}`,
        }, () => scheduleRefresh('bonos'))
      }

      channel = nextChannel.subscribe((status, error) => {
        if (status === 'SUBSCRIBED') {
          connectionErrorReported = false
          scheduleRefresh('bonos')
          scheduleRefresh('fichas')
        } else if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && !connectionErrorReported) {
          connectionErrorReported = true
          console.error(`Error de suscripción Realtime para el turno ${shiftId}:`, error)
          setToast('No se pudo conectar la actualización automática de bonos y fichas')
        }
      })
    }

    startSubscription().catch(error => {
      if (cancelled) return
      console.error(`No se pudo iniciar Realtime para el turno ${shiftId}:`, error)
      setToast('No se pudo iniciar la actualización automática de bonos y fichas')
    })

    return () => {
      cancelled = true
      if (refreshTimer) clearTimeout(refreshTimer)
      if (channel) void supabase.removeChannel(channel)
    }
  }, [appData?.shift?.id, appData?.shift?.abierto])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 3200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const updateScrollPosition = () => {
      setShowBackToTop(window.scrollY > 0)
      setShowBackToBottom(window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1)
    }
    window.addEventListener('scroll', updateScrollPosition, { passive: true })
    updateScrollPosition()
    return () => window.removeEventListener('scroll', updateScrollPosition)
  }, [])

  useLayoutEffect(() => {
    setShowBackToTop(window.scrollY > 0)
    setShowBackToBottom(window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1)
  }, [appData, openGoal, view])

  useEffect(() => {
    const handleSaveStatus = (event) => {
      const { status, savedAt, pendingWrites } = event.detail || {}
      if (editStatusTimer.current) {
        clearTimeout(editStatusTimer.current)
        editStatusTimer.current = null
      }
      if (editStatusFrame.current) {
        cancelAnimationFrame(editStatusFrame.current)
        editStatusFrame.current = null
      }
      setSaveStatus(status || 'saved')
      setPendingDatabaseWrites(Number(pendingWrites) || 0)
      if (status !== 'saved' || !savedAt) return
      setLastSavedAt(savedAt)
      try {
        globalThis.localStorage.setItem(LAST_SAVED_STORAGE_KEY, savedAt)
      } catch {
        // The in-memory timestamp still provides the hover detail for this session.
      }
    }
    globalThis.addEventListener(DATABASE_SAVE_EVENT, handleSaveStatus)
    return () => {
      globalThis.removeEventListener(DATABASE_SAVE_EVENT, handleSaveStatus)
      if (editStatusTimer.current) clearTimeout(editStatusTimer.current)
      if (editStatusFrame.current) cancelAnimationFrame(editStatusFrame.current)
    }
  }, [])

  const handleFieldModification = (event) => {
    if (!event.target.matches('input, textarea, select')) return
    if (editStatusTimer.current) {
      clearTimeout(editStatusTimer.current)
      editStatusTimer.current = null
    }
    if (!editStatusFrame.current) {
      editStatusFrame.current = requestAnimationFrame(() => {
        editStatusFrame.current = null
        setSaveStatus('saving')
      })
    }
  }

  const finishFieldModification = (event) => {
    if (!event.target.matches('input, textarea, select')) return
    if (editStatusFrame.current) {
      cancelAnimationFrame(editStatusFrame.current)
      editStatusFrame.current = null
    }
    if (editStatusTimer.current) clearTimeout(editStatusTimer.current)
    editStatusTimer.current = setTimeout(() => {
      editStatusTimer.current = null
      setSaveStatus(current => current === 'saving' ? 'saved' : current)
    }, 600)
  }

  const activeLabel = navItems.find(([id]) => id === view)?.[1] ?? 'Caja'
  const lastSavedLabel = lastSavedAt
    ? `Último guardado: ${new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(lastSavedAt))}`
    : 'Todavía no hay guardados'
  const saveStatusLabel = saveStatus === 'saving' ? 'Guardando...' : saveStatus === 'error' ? 'Error al guardar' : 'Guardado'
  const shift = appData?.shift
  const shiftHistoryIndex = shiftHistory.findIndex((item) => String(item.id) === String(shift?.id))
  const canNavigateToPreviousShift = shiftHistoryIndex >= 0 && shiftHistoryIndex < shiftHistory.length - 1
  const canNavigateToNextShift = shiftHistoryIndex > 0
  const isReadOnlyShift = Boolean(shift && !shift.abierto)
  const isReadOnlyHistoryControl = target => target instanceof Element
    && Boolean(target.closest('.history-view-trigger, .history-view-dialog .modal-close'))
  const shiftName = shift?.dias_turno?.nombre ?? 'Sin turno abierto'
  const shiftTime = shift?.dias_turno ? `${shift.dias_turno.hora_inicio.slice(0, 5)} - ${shift.dias_turno.hora_fin.slice(0, 5)}` : '--:-- - --:--'
  const selectedBox = appData?.boxes?.find(boxItem => String(boxItem.id) === String(selectedBoxId))
  const activeBox = shift?.cajas?.nombre ?? selectedBox?.nombre ?? 'Sin caja'
  const boxAccentColor = selectedBox?.colores?.hex || selectedBoxAccent
  const boxAccentColorName = selectedBox?.colores?.nombre
    || appData?.colors?.find(color => normalizeProfileColor(color.hex) === normalizeProfileColor(boxAccentColor))?.nombre
  const defaultBoxName = selectedBox?.nombre || activeBox
  const defaultAccentLabel = boxAccentColorName || 'Color asignado'
  const accentColor = normalizeProfileColor(authUser?.user_metadata?.profile_color) || boxAccentColor
  const cashTotal = shift && !shift.abierto && shift.caja_final != null
    ? Number(shift.caja_final)
    : (appData?.accounts || [])
      .filter(account => !isSavingsAccount(account, appData?.accountTypes))
      .reduce((sum, account) => sum + Number(account.valor || 0), 0)
  const countedChipDifference = calculateChipDifference(appData?.chips || [])
  const savedCashDiscrepancy = calculateCashDiscrepancy({
    shiftId: shift?.id,
    shiftBoxId: shift?.caja_id,
    cashDifference: cashTotal - Number(shift?.caja_inicial || 0),
    countedChipDifference,
    rounding: Number(shift?.redondeo || 0),
    bonuses: appData?.bonuses || [],
    expenses: appData?.expenses || [],
    tips: appData?.tips || [],
    taCharges: appData?.taCharges || [],
    foundMoney: appData?.foundMoney || [],
    savingsMovements: (appData?.movements || []).filter(movement => movement.es_ahorro),
    transferMovements: (appData?.movements || []).filter(movement => !movement.es_ahorro),
  })
  const cashDiscrepancy = cashDiscrepancyPreview ?? savedCashDiscrepancy
  const cashDiscrepancyTone = cashDiscrepancy === 0 ? 'neutral' : cashDiscrepancy > 0 ? 'positive' : 'negative'
  const cashDiscrepancyLabel = cashDiscrepancy >= 0
    ? `+${moneyWithCents.format(cashDiscrepancy)}`
    : moneyWithCents.format(cashDiscrepancy)
  const reloadData = async (boxId = selectedBoxId ?? shift?.caja_id ?? appData?.boxes?.[0]?.id ?? null) => {
    setSelectedBoxId(boxId)
    try {
      if (boxId == null) globalThis.localStorage.removeItem(LAST_BOX_STORAGE_KEY)
      else globalThis.localStorage.setItem(LAST_BOX_STORAGE_KEY, String(boxId))
    } catch (error) {
      console.error('No se pudo guardar la última caja seleccionada:', error)
    }
    const requestedBoxAccent = appData?.boxes?.find((box) => String(box.id) === String(boxId))?.colores?.hex || '#72d7ca'
    setSelectedBoxAccent(requestedBoxAccent)
    setLoadError('')
    try {
      let freshData = await loadCurrentShiftData(boxId)
      const history = await loadShiftHistory(boxId)
      if (!freshData.shift && history[0]) {
        freshData = await loadCurrentShiftData(boxId, history[0].id)
      }
      setAppData(freshData)
      setShiftHistory(history)
      setSelectedBoxAccent(freshData.boxes?.find((box) => String(box.id) === String(boxId))?.colores?.hex || requestedBoxAccent)
    } catch (error) {
      setLoadError(error.message || 'No se pudieron cargar los datos de Supabase.')
    }
  }
  const syncActiveShift = async () => {
    if (!shift?.abierto || syncingShift || saveStatus === 'saving') return
    const boxId = selectedBoxId ?? shift.caja_id
    setSyncingShift(true)
    try {
      const freshData = await loadCurrentShiftData(boxId, shift.id)
      setAppData(freshData)
      setSelectedBoxAccent(freshData.boxes?.find(box => String(box.id) === String(boxId))?.colores?.hex || '#72d7ca')
      setCashDiscrepancyPreview(null)
      setLoadError('')
      setToast('Turno sincronizado')
    } catch (error) {
      setToast(error.message || 'No se pudo sincronizar el turno')
    } finally {
      setSyncingShift(false)
    }
  }
  const switchBox = async (boxId) => {
    if (syncingShift) return
    setBoxLoading(true)
    try {
      await reloadData(boxId)
    } finally {
      setBoxLoading(false)
    }
  }
  const openHistoricalShift = historicalShift => {
    const targetUrl = new URL(globalThis.location.href)
    targetUrl.search = ''
    targetUrl.searchParams.set('box', String(historicalShift.caja_id))
    targetUrl.searchParams.set('shift', String(historicalShift.id))
    globalThis.open(targetUrl.href, '_blank', 'noopener,noreferrer')
    setHistoricalShiftPickerOpen(false)
  }
  const navigateShift = async (offset) => {
    const currentIndex = shiftHistory.findIndex((item) => String(item.id) === String(shift?.id))
    const targetShift = shiftHistory[currentIndex + offset]
    if (!targetShift || shiftNavigationLoading || syncingShift) return
    setShiftNavigationLoading(true)
    setLoadError('')
    try {
      const freshData = await loadCurrentShiftData(selectedBoxId, targetShift.id)
      setAppData(freshData)
      setCashDiscrepancyPreview(null)
    } catch (error) {
      setLoadError(error.message || 'No se pudo cargar el turno seleccionado.')
    } finally {
      setShiftNavigationLoading(false)
    }
  }
  const updateSettingsData = (freshData) => {
    if (freshData) {
      setAppData(freshData)
      setSelectedBoxAccent(freshData.boxes?.find((box) => String(box.id) === String(selectedBoxId))?.colores?.hex || '#72d7ca')
      setFaviconRevision(revision => revision + 1)
      return
    }
    reloadData()
  }
  const openCloseBoxDialog = () => {
    if (selectedBoxId == null) {
      setToast('Seleccioná una caja para crear el turno')
      return
    }
    setCloseBoxDialogOpen(true)
  }
  const openCloseShiftDialog = () => {
    if (!appData?.shift?.abierto) {
      setToast('No hay un turno abierto para cerrar')
      return
    }
    if (pendingDatabaseWrites > 0 || saveStatus === 'saving' || getPendingDatabaseWrites() > 0) {
      setToast('Esperá a que terminen los guardados antes de cerrar la caja')
      return
    }
    setSyncingShift(true)
    void (async () => {
      try {
        await waitForPendingDatabaseWrites()
        const freshData = await loadCurrentShiftData(selectedBoxId, appData.shift.id)
        await waitForPendingDatabaseWrites()
        if (!freshData.shift?.abierto) throw new Error('El turno ya no está abierto')
        setAppData(freshData)
        setCloseShiftDialogOpen(true)
      } catch (error) {
        setToast(error.message || 'No se pudieron sincronizar los datos antes del cierre')
      } finally {
        setSyncingShift(false)
      }
    })()
  }
  const prepareShiftClose = async (boxId, shiftId) => {
    await waitForPendingDatabaseWrites()
    const freshData = await loadCurrentShiftData(boxId, shiftId)
    await waitForPendingDatabaseWrites()
    if (!freshData.shift?.abierto) throw new Error('El turno ya no está abierto')
    setAppData(freshData)
    return freshData
  }
  const finishCloseBox = (boxId) => {
    setCloseBoxDialogOpen(false)
    reloadData(boxId)
  }
  const finishCloseShift = (boxId) => {
    setCloseShiftDialogOpen(false)
    reloadData(boxId)
  }
  const updateChipFinalData = (chipId, value) => {
    setAppData(current => current ? {
      ...current,
      chips: current.chips.map(chip => chip.id === chipId ? { ...chip, fichas_final: value } : chip),
    } : current)
  }
  const updateBonusData = (bonus) => {
    setAppData(current => current ? {
      ...current,
      bonuses: [bonus, ...(current.bonuses || []).filter(row => String(row.id) !== String(bonus.id))],
    } : current)
    setCashDiscrepancyPreview(null)
  }
  const updateRoundingData = (value) => {
    setAppData(current => current?.shift ? { ...current, shift: { ...current.shift, redondeo: value } } : current)
  }
  const appConfig = appData?.appConfig?.[0]
  const appName = appConfig?.nombre || 'Caja Europa'
  const pageTitle = appData ? `Caja ${appName} | Control Operativo` : 'Caja | Control Operativo'
  const isLightTheme = Boolean(appConfig?.tema)
  const sectionScrollEnabled = hasSectionScrollEnabled(authUser)
  const animationsEnabled = hasAnimationsEnabled(authUser)
  const appImageReference = appConfig?.imagen_mini || appConfig?.imagen
  const appImagePreview = getStoragePublicUrl(appImageReference)
  const hasPendingNotes = Boolean(
    appData?.shiftNotes?.nota_general?.trim()
    || appData?.shiftNotes?.nota_heredable?.trim()
  )
  const downloadSnapshot = async () => {
    if (capturingSnapshot) return
    if (!snapshotRef.current) {
      setToast(view === 'dashboard' ? 'No hay un turno disponible para capturar' : 'Volvé a la vista Caja para generar la captura')
      return
    }

    setCapturingSnapshot(true)
    try {
      if (document.fonts?.ready) await document.fonts.ready
      await new Promise(resolve => requestAnimationFrame(resolve))
      const { default: html2canvas } = await import('html2canvas')
      const canvas = await html2canvas(snapshotRef.current, {
        backgroundColor: '#090c14',
        logging: false,
        scale: 2,
        width: 1920,
        height: 1080,
        useCORS: true,
        windowWidth: 1920,
        windowHeight: 1080,
        onclone: async clonedDocument => {
          const report = clonedDocument.querySelector('[data-snapshot-export="true"]')
          if (!report) throw new Error('No se encontró el reporte para capturar')
          clonedDocument.documentElement.style.zoom = '1'
          report.style.position = 'absolute'
          report.style.left = '0'
          report.style.top = '0'
          report.style.margin = '0'
          report.style.transform = 'none'
          report.style.zIndex = 'auto'
          report.style.visibility = 'visible'
          const cloneWindow = clonedDocument.defaultView
          await Promise.all(Array.from(report.querySelectorAll('svg'), icon => new Promise((resolve, reject) => {
            const computedStyle = cloneWindow.getComputedStyle(icon)
            const bounds = icon.getBoundingClientRect()
            const width = bounds.width || Number(icon.getAttribute('width')) || 16
            const height = bounds.height || Number(icon.getAttribute('height')) || 16
            const color = computedStyle.color
            icon.style.color = color
            icon.style.visibility = 'visible'
            icon.querySelectorAll('*').forEach(element => {
              element.style.visibility = 'visible'
            })
            if (icon.getAttribute('stroke') === 'currentColor') icon.setAttribute('stroke', color)
            if (icon.getAttribute('fill') === 'currentColor') icon.setAttribute('fill', color)

            const svg = new cloneWindow.XMLSerializer().serializeToString(icon)
            const svgUrl = cloneWindow.URL.createObjectURL(new cloneWindow.Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
            const image = new cloneWindow.Image()
            image.onload = () => {
              try {
                const canvas = clonedDocument.createElement('canvas')
                const scale = 2
                canvas.width = Math.ceil(width * scale)
                canvas.height = Math.ceil(height * scale)
                const context = canvas.getContext('2d')
                if (!context) throw new Error('No se pudo preparar el ícono para la captura')
                context.scale(scale, scale)
                context.drawImage(image, 0, 0, width, height)

                const bitmap = clonedDocument.createElement('img')
                bitmap.src = canvas.toDataURL('image/png')
                bitmap.alt = ''
                bitmap.setAttribute('aria-hidden', 'true')
                bitmap.className = icon.className.baseVal
                bitmap.style.cssText = `display:${computedStyle.display};width:${width}px;height:${height}px;flex:${computedStyle.flex};`
                icon.replaceWith(bitmap)
                resolve()
              } catch (error) {
                reject(error)
              } finally {
                cloneWindow.URL.revokeObjectURL(svgUrl)
              }
            }
            image.onerror = () => {
              cloneWindow.URL.revokeObjectURL(svgUrl)
              reject(new Error('No se pudo convertir un ícono para la captura'))
            }
            image.src = svgUrl
          })))
        },
      })
      const snapshotDate = new Intl.DateTimeFormat('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(new Date(shift.fecha_hora_inicio)).replaceAll('/', '-')
      const reportShiftName = shiftName.replace(/^turno\s+/i, '')
      const safeFileName = `${activeBox} ${snapshotDate} Turno ${reportShiftName}`
        .replace(/[<>:"/\\|?*]+/g, '-')
        .trim()
      const link = document.createElement('a')
      link.download = `${safeFileName}.png`
      link.href = canvas.toDataURL('image/png')
      link.style.display = 'none'
      document.body.append(link)
      link.click()
      link.remove()
      setToast('Captura de caja descargada')
    } catch (error) {
      console.error('No se pudo generar la captura de caja:', error)
      setToast('No se pudo generar la captura de caja')
    } finally {
      setCapturingSnapshot(false)
    }
  }

  useEffect(() => {
    document.title = pageTitle
  }, [pageTitle])

  useEffect(() => {
    let favicon = document.querySelector('link[rel="icon"]')
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.append(favicon)
    }

    if (appImagePreview) {
      const faviconUrl = new URL(appImagePreview, window.location.href)
      if (appImageReference && !/^(data:|https?:\/\/)/i.test(appImageReference)) {
        faviconUrl.searchParams.set('v', String(faviconRevision))
      }
      favicon.href = faviconUrl.href
      favicon.removeAttribute('type')
      return
    }

    favicon.href = '/favicon.svg'
    favicon.type = 'image/svg+xml'
  }, [appImagePreview, appImageReference, faviconRevision])

  if (boxLoading || (!appData && !loadError)) {
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <div className="loading-screen-content">
          <RefreshCw className="loading-screen-icon" size={22} aria-hidden="true" />
          <span>{boxLoading || selectedBoxId != null ? 'Cargando caja...' : 'Cargando caja y recursos...'}</span>
        </div>
      </div>
    )
  }

  return (
    <div
      className="app-shell"
      data-scroll-control="page-top"
      data-theme={isLightTheme ? 'light' : 'dark'}
      data-animations-disabled={animationsEnabled ? undefined : 'true'}
      style={{ '--accent': accentColor }}
      onInputCapture={handleFieldModification}
      onChangeCapture={handleFieldModification}
      onBlurCapture={finishFieldModification}
    >
      <header className="topbar">
        <div className="topbar-leading">
          <div className="brand" onClick={() => setView('dashboard')} role="button" tabIndex="0">
            <div className={`brand-mark ${appImagePreview ? 'has-image' : ''}`}>{appImagePreview ? <img className="brand-image" src={appImagePreview} alt="" /> : <Banknote size={21} />}</div>
            <div><strong>Caja<span>{appName}</span></strong><small>Control operativo</small></div>
          </div>
          <div className="shift-nav">
            <button className="icon-button" title="Caja anterior" aria-label="Caja anterior" onClick={() => navigateShift(1)} disabled={!canNavigateToPreviousShift || shiftNavigationLoading || syncingShift}><ChevronRight size={17} className="flip-x" /></button>
            <div className="shift-title">
              <span><Clock3 size={14} /> {shiftName}</span>
              <b>{shift ? new Date(shift.fecha_hora_inicio).toLocaleDateString('es-AR') : '--/--'} <em>/</em> {shiftTime}</b>
              {isReadOnlyShift && <small className="shift-read-only">Solo lectura</small>}
            </div>
            <button className="icon-button" title="Caja siguiente" aria-label="Caja siguiente" onClick={() => navigateShift(-1)} disabled={!canNavigateToNextShift || shiftNavigationLoading || syncingShift}><ChevronRight size={17} /></button>
          </div>
        </div>
        <div className="top-actions">
          <BoxSelector boxes={appData?.boxes || []} selectedId={selectedBoxId} onChange={switchBox} disabled={boxLoading || syncingShift || shiftNavigationLoading} />
          <button type="button" className="icon-button historical-shift-trigger" title="Abrir un turno por fecha" aria-label="Abrir un turno por fecha" onClick={() => setHistoricalShiftPickerOpen(true)} disabled={boxLoading || syncingShift || shiftNavigationLoading}><CalendarDays size={16} /></button>
          <button
            type="button"
            className={`icon-button sync-button${syncingShift ? ' is-syncing' : ''}`}
            title={syncingShift ? 'Sincronizando turno...' : !shift?.abierto ? 'Disponible cuando hay un turno activo' : 'Sincronizar turno activo'}
            aria-label="Sincronizar turno activo"
            onClick={syncActiveShift}
            disabled={!shift?.abierto || syncingShift || saveStatus === 'saving' || boxLoading || shiftNavigationLoading}
          ><RefreshCw size={16} /></button>
          <span className={`saved saved-${saveStatus}`} title={lastSavedLabel} aria-live="polite"><i /> {saveStatusLabel}</span>
          <button className="camera-button" title={capturingSnapshot ? 'Generando captura…' : 'Descargar captura del cierre'} aria-label="Descargar captura del cierre" onClick={downloadSnapshot} disabled={capturingSnapshot}><Camera size={16} /></button>
          <button className="lock-button" title="Cerrar caja y abrir el siguiente turno" aria-label="Cerrar caja y abrir el siguiente turno" onClick={openCloseShiftDialog} disabled={selectedBoxId == null || !shift?.abierto || syncingShift || pendingDatabaseWrites > 0 || saveStatus === 'saving'}><LockKeyhole size={16} /></button>
        </div>
      </header>
      {historicalShiftPickerOpen && <HistoricalShiftPicker
        boxes={appData?.boxes || []}
        defaultBoxId={selectedBoxId ?? shift?.caja_id}
        onClose={() => setHistoricalShiftPickerOpen(false)}
        onOpenShift={openHistoricalShift}
      />}

      <div className="workspace">
        <aside className="sidebar">
          {navItems.map(([id, label, Icon]) => <button key={id} className={`side-link ${view === id ? 'active' : ''}`} onClick={() => setView(id)}><Icon size={16} /><span>{label}</span></button>)}
          <div className="sidebar-bottom">
            <button type="button" className="operator" title={authUser ? 'Administrar usuario activo' : 'Operadora'} aria-label={authUser ? `Administrar usuario activo: ${operatorName}` : 'Operadora'} onClick={() => authUser && setAccountOpen(true)}>
              <span>{authUser ? getNameInitials(operatorName) : 'MR'}</span>
              <div><strong>{operatorName}</strong><small>{authUser ? 'Usuario activo' : 'Operadora'}</small></div>
              <ChevronDown size={14} />
            </button>
          </div>
        </aside>

        <main className="main-content">
          <fieldset
            className={`main-content-fieldset${isReadOnlyShift && view !== 'settings' ? ' is-read-only' : ''}`}
            aria-disabled={isReadOnlyShift && view !== 'settings'}
            onClickCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              if (isReadOnlyHistoryControl(event.target)) return
              event.preventDefault()
              event.stopPropagation()
            }}
            onKeyDownCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              if (isReadOnlyHistoryControl(event.target)) return
              if (event.key === 'Tab' && event.target instanceof Element && event.target.closest('.history-view-dialog')) return
              event.preventDefault()
              event.stopPropagation()
            }}
            onBeforeInputCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              event.preventDefault()
              event.stopPropagation()
            }}
            onChangeCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              event.preventDefault()
              event.stopPropagation()
            }}
            onInputCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              event.preventDefault()
              event.stopPropagation()
            }}
            onBlurCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings' || isReadOnlyHistoryControl(event.target)) return
              event.stopPropagation()
            }}
            onPasteCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              event.preventDefault()
              event.stopPropagation()
            }}
            onSubmitCapture={(event) => {
              if (!isReadOnlyShift || view === 'settings') return
              event.preventDefault()
              event.stopPropagation()
            }}
          >
          <section className={`page-heading ${view === 'dashboard' && shift ? 'page-heading-dashboard' : ''}`}>
            <div><span className="eyebrow">{view === 'bonuses' ? 'Catálogo de estados' : isReadOnlyShift ? 'Solo lectura · Turno cerrado' : shift ? `Turno iniciado · ${new Date(shift.fecha_hora_inicio).toLocaleString('es-AR')}` : 'Sin turno abierto'}</span><h1>{activeLabel === 'Caja' ? `${shiftName} / ${shiftTime}` : activeLabel}</h1><p>{view === 'bonuses' ? 'Administrá imágenes, tipos, porcentajes y condiciones' : shift ? `${new Date(shift.fecha_hora_inicio).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })} · ${activeBox}` : 'Seleccioná una caja con un turno abierto'}</p></div>
            {view === 'dashboard' && shift && <div className="page-box-label">Caja {activeBox}</div>}
            {view === 'dashboard' && shift && <div className="shift-heading-status">
              {hasPendingNotes && <strong className="pending-notes"><span>NOTAS</span><span>PENDIENTES</span></strong>}
              <div className="shift-discrepancy" aria-label={`Sobrante o faltante: ${cashDiscrepancyLabel}`}><span>Sobrante / Faltante</span><strong className={cashDiscrepancyTone}>{cashDiscrepancyLabel}</strong></div>
            </div>}
          </section>

          {loadError && <div className="empty-state"><strong>Error al cargar Supabase</strong><p>{loadError}</p></div>}
          {!loadError && !appData && <div className="empty-state"><strong>Cargando datos</strong><p>Consultando el turno y la información operativa.</p></div>}
          {!loadError && appData && view === 'dashboard' && !appData.shift && !appData.boxes?.length && <SetupWizard onCreated={reloadData} setToast={setToast} />}
          {!loadError && appData && view === 'dashboard' && !appData.shift && appData.boxes?.length > 0 && <div className="empty-state"><strong>No hay un turno abierto</strong><p>Configurá o abrí un turno desde Supabase para comenzar a operar.</p></div>}
          {!loadError && appData && view === 'dashboard' && appData.shift && <Dashboard data={appData} accentColor={accentColor} snapshotAccentColor={boxAccentColor} isLightTheme={isLightTheme} sectionScrollEnabled={sectionScrollEnabled} invertPublicityExpenses={hasInvertedDashboardLayout(authUser)} openGoal={openGoal} setOpenGoal={setOpenGoal} setToast={setToast} onSaved={reloadData} onBonusCreated={updateBonusData} onCreateUser={() => setUserCreateOpen(true)} onEditUser={setUserEditing} onChipFinalSaved={updateChipFinalData} onRoundingChange={updateRoundingData} onDiscrepancyChange={setCashDiscrepancyPreview} snapshotRef={snapshotRef} />}
          {!loadError && appData && view === 'stats' && <Statistics data={appData} />}
          {!loadError && appData && view === 'logistics' && <LiveLogistics data={appData} setToast={setToast} onSaved={reloadData} />}
          {!loadError && appData && view === 'users' && <LiveUsersView users={appData.users} boxes={appData.boxes || []} selectedBoxId={selectedBoxId} onCreate={() => setUserCreateOpen(true)} onEdit={setUserEditing} onSaved={reloadData} setToast={setToast} />}
          {!loadError && appData && view === 'bonuses' && <LiveStates key={selectedBoxId} boxId={selectedBoxId} setToast={setToast} />}
          {!loadError && appData && view === 'settings' && <LiveSettings data={appData} selectedBoxId={selectedBoxId} setToast={setToast} onSaved={updateSettingsData} onCloseBox={openCloseBoxDialog} />}
          </fieldset>
        </main>
      </div>
      {view === 'dashboard' && appData?.shift && showBackToTop && <button type="button" className="back-to-top-button" title="Volver arriba" aria-label="Volver arriba" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowUp size={18} /></button>}
      {view === 'dashboard' && appData?.shift && showBackToBottom && <button type="button" className="back-to-bottom-button" title="Ir abajo" aria-label="Ir abajo" onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}><ArrowDown size={18} /></button>}
      {closeBoxDialogOpen && appData && <ShiftCloseModal
        data={appData}
        boxId={selectedBoxId}
        onClose={() => setCloseBoxDialogOpen(false)}
        onClosed={finishCloseBox}
        setToast={setToast}
      />}
      {closeShiftDialogOpen && appData && <CloseAndStartShiftModal
        data={appData}
        boxId={selectedBoxId}
        pendingDatabaseWrites={pendingDatabaseWrites}
        onPrepareClose={prepareShiftClose}
        onClose={() => setCloseShiftDialogOpen(false)}
        onClosed={finishCloseShift}
        setToast={setToast}
      />}
      {accountOpen && authUser && <AccountModal
        user={authUser}
        colors={appData?.colors || []}
        defaultAccentColor={boxAccentColor}
        defaultBoxName={defaultBoxName}
        defaultAccentLabel={defaultAccentLabel}
        onClose={() => setAccountOpen(false)}
        onSignOut={onSignOut}
        onUpdateProfile={onUpdateProfile}
        onSaved={() => {
          setAccountOpen(false)
          setToast('Perfil actualizado')
        }}
      />}
      {(userCreateOpen || userEditing) && appData && <UserCreateModal
        key={userEditing?.id || 'new-user'}
        boxes={appData.boxes || []}
        panels={appData.panels || []}
        userCategories={appData.userCategories || []}
        platforms={appData.platforms || []}
        subplatforms={appData.subplatforms || []}
        user={userEditing}
        onClose={() => {
          setUserCreateOpen(false)
          setUserEditing(null)
        }}
        onSaved={reloadData}
        setToast={setToast}
      />}
      {toast && <div className="toast"><Sparkles size={16} />{toast}</div>}
    </div>
  )
}

function AccountModal({ user, colors = [], defaultAccentColor, defaultBoxName, defaultAccentLabel, onClose, onSignOut, onUpdateProfile, onSaved }) {
  const [displayName, setDisplayName] = useState(getAuthDisplayName(user))
  const [profileColor, setProfileColor] = useState(() => normalizeProfileColor(user?.user_metadata?.profile_color))
  const [invertPublicityExpenses, setInvertPublicityExpenses] = useState(() => hasInvertedDashboardLayout(user))
  const [sectionScroll, setSectionScroll] = useState(() => hasSectionScrollEnabled(user))
  const [animations, setAnimations] = useState(() => hasAnimationsEnabled(user))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const profileColorOptions = colors
    .map(color => ({ ...color, normalizedHex: normalizeProfileColor(color.hex) }))
    .filter((color, index, options) => color.normalizedHex && options.findIndex(option => option.normalizedHex === color.normalizedHex) === index)
  const savedColorOption = profileColorOptions.find(color => color.normalizedHex === profileColor)
  const hasSavedColorOption = Boolean(savedColorOption)
  const hasUnavailableProfileColor = Boolean(profileColor && !hasSavedColorOption)
  const profileColorSelectOptions = [
    {
      id: 'profile-default',
      nombre: `Predeterminado — ${defaultBoxName}: ${defaultAccentLabel}`,
      hex: normalizeProfileColor(defaultAccentColor) || '#72d7ca',
    },
    ...profileColorOptions.map(color => ({
      id: `profile-color-${color.id}`,
      nombre: color.nombre || 'Color sin nombre',
      hex: color.normalizedHex,
    })),
    ...(hasUnavailableProfileColor ? [{
      id: 'profile-legacy',
      nombre: 'Color guardado anterior, fuera de la lista',
      hex: profileColor,
    }] : []),
  ]
  const selectedProfileColorId = savedColorOption
    ? `profile-color-${savedColorOption.id}`
    : hasUnavailableProfileColor ? 'profile-legacy' : 'profile-default'

  const save = async event => {
    event.preventDefault()
    const name = displayName.trim()
    if (!name) {
      setError('Ingresá un nombre visible.')
      return
    }

    setBusy(true)
    setError('')
    try {
      await onUpdateProfile({ displayName: name, profileColor, invertPublicityExpenses, sectionScroll, animations })
      onSaved()
    } catch (reason) {
      setError(reason.message || 'No se pudo actualizar el perfil.')
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    setError('')
    try {
      await onSignOut()
    } catch (reason) {
      setError(reason.message || 'No se pudo cerrar la sesión.')
      setBusy(false)
    }
  }

  return <PagePortal><div className="modal-backdrop account-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && !busy) onClose()
  }}>
    <section className="modal account-modal" role="dialog" aria-modal="true" aria-labelledby="account-modal-title" onMouseDown={event => event.stopPropagation()}>
      <header className="account-modal-heading">
        <div>
          <div className="modal-icon"><UserRound size={20} /></div>
          <h2 id="account-modal-title">Usuario activo</h2>
          <p>{user.email}</p>
        </div>
        <button type="button" className="modal-close" title="Cerrar" aria-label="Cerrar" onClick={onClose} disabled={busy}><X size={17} /></button>
      </header>
      <form onSubmit={save}>
        <label className="account-modal-field">
          <span>Nombre visible</span>
          <input autoFocus type="text" value={displayName} onChange={event => setDisplayName(event.target.value)} maxLength={60} required disabled={busy} />
        </label>
        <label className="account-modal-field">
          <span>Color de la interfaz</span>
          <ColorSelect
            colors={profileColorSelectOptions}
            value={selectedProfileColorId}
            ariaLabel="Color de la interfaz"
            disabled={busy}
            showHex={false}
            onChange={colorId => {
              if (colorId === 'profile-default') setProfileColor(null)
              else if (colorId !== 'profile-legacy') {
                const selectedColor = profileColorOptions.find(color => `profile-color-${color.id}` === String(colorId))
                if (selectedColor) setProfileColor(selectedColor.normalizedHex)
              }
            }}
          />
        </label>
        <div className="account-modal-field account-modal-toggle">
          <span>Invertir Publicidad y Gastos/Propinas</span>
          <label className="toggle-cell">
            <input
              type="checkbox"
              checked={invertPublicityExpenses}
              onChange={event => setInvertPublicityExpenses(event.target.checked)}
              disabled={busy}
              aria-label="Invertir Publicidad y Gastos/Propinas"
            />
            <span aria-hidden="true" />
          </label>
        </div>
        <div className="account-modal-field account-modal-toggle">
          <span>Scroll por secciones</span>
          <label className="toggle-cell">
            <input
              type="checkbox"
              checked={sectionScroll}
              onChange={event => setSectionScroll(event.target.checked)}
              disabled={busy}
              aria-label="Scroll por secciones"
            />
            <span aria-hidden="true" />
          </label>
        </div>
        <div className="account-modal-field account-modal-toggle">
          <span>Animaciones</span>
          <label className="toggle-cell">
            <input
              type="checkbox"
              checked={animations}
              onChange={event => setAnimations(event.target.checked)}
              disabled={busy}
              aria-label="Animaciones"
            />
            <span aria-hidden="true" />
          </label>
        </div>
        <p className="account-modal-hint">
          {hasUnavailableProfileColor
            ? 'El color guardado anteriormente no está en la lista. Elegí un color disponible o Predeterminado para cambiarlo.'
            : 'El correo sigue siendo tu usuario para iniciar sesión. El color de interfaz no afecta la captura de cámara.'}
        </p>
        {error && <p className="account-modal-error" role="alert">{error}</p>}
        <footer className="account-modal-footer">
          <button type="button" className="account-sign-out" onClick={signOut} disabled={busy}><LogOut size={14} /> Cerrar sesión</button>
          <div>
            <button type="button" className="account-cancel" onClick={onClose} disabled={busy}>Cancelar</button>
            <button type="submit" className="account-save" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'} <Check size={14} /></button>
          </div>
        </footer>
      </form>
    </section>
  </div></PagePortal>
}

function localDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function shiftDateKey(shift) {
  const date = new Date(shift.fecha_hora_inicio)
  return Number.isNaN(date.getTime()) ? '' : localDateKey(date)
}

const historicalShiftPeriods = [
  { id: 'morning', label: 'Mañana' },
  { id: 'afternoon', label: 'Tarde' },
  { id: 'night', label: 'Noche' },
]

function historicalShiftPeriod(shift) {
  const name = [shift.dias_turno?.tipos_turno?.nombre, shift.dias_turno?.nombre]
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
  if (name.includes('manana')) return 'morning'
  if (name.includes('tarde')) return 'afternoon'
  if (name.includes('noche')) return 'night'

  const startHour = Number(String(shift.dias_turno?.hora_inicio || '').split(':')[0])
  if (!Number.isInteger(startHour) || startHour < 0 || startHour > 23) return null
  if (startHour < 8) return 'night'
  if (startHour < 16) return 'morning'
  return 'afternoon'
}

function HistoricalShiftPicker({ boxes, defaultBoxId, onClose, onOpenShift }) {
  const today = new Date()
  const [shifts, setShifts] = useState([])
  const [selectedBoxId, setSelectedBoxId] = useState(String(defaultBoxId ?? boxes[0]?.id ?? ''))
  const [selectedDate, setSelectedDate] = useState(localDateKey(today))
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const [visibleMonth, setVisibleMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [calendarStatistics, setCalendarStatistics] = useState([])
  const [calendarStatisticsLoading, setCalendarStatisticsLoading] = useState(false)
  const [calendarStatisticsError, setCalendarStatisticsError] = useState('')

  useEffect(() => {
    let cancelled = false
    loadShiftHistory().then(rows => {
      if (cancelled) return
      setShifts(rows)
      const preferredShift = rows.find(row => String(row.caja_id) === String(defaultBoxId)) || rows[0]
      if (preferredShift) {
        const dateKey = shiftDateKey(preferredShift)
        const date = new Date(`${dateKey}T00:00:00`)
        setSelectedDate(dateKey)
        setSelectedShiftId(String(preferredShift.id))
        setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1))
      }
    }).catch(error => {
      if (!cancelled) setLoadError(error.message || 'No se pudieron cargar los turnos.')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [defaultBoxId])

  useEffect(() => {
    if (!selectedBoxId) {
      setCalendarStatistics([])
      setCalendarStatisticsError('')
      setCalendarStatisticsLoading(false)
      return undefined
    }

    let cancelled = false
    const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1)
    const nextMonthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1)
    const monthEnd = new Date(nextMonthStart.getTime() - 1)
    setCalendarStatistics([])
    setCalendarStatisticsError('')
    setCalendarStatisticsLoading(true)
    loadStatistics(monthStart.toISOString(), monthEnd.toISOString(), selectedBoxId)
      .then(data => {
        if (!cancelled) setCalendarStatistics(makeStatisticsRows(data, boxes))
      })
      .catch(error => {
        if (!cancelled) setCalendarStatisticsError(error.message || 'No se pudieron cargar las diferencias del calendario.')
      })
      .finally(() => {
        if (!cancelled) setCalendarStatisticsLoading(false)
      })
    return () => { cancelled = true }
  }, [boxes, selectedBoxId, visibleMonth])

  useEffect(() => {
    const closeOnEscape = event => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const shiftsByDate = new Map()
  shifts.forEach(shift => {
    const dateKey = shiftDateKey(shift)
    if (dateKey) shiftsByDate.set(dateKey, (shiftsByDate.get(dateKey) || 0) + 1)
  })
  const outcomesByDate = new Map()
  calendarStatistics.forEach(shift => {
    const dateKey = shiftDateKey(shift)
    const period = historicalShiftPeriod(shift)
    if (!dateKey || !period) return
    const outcomes = outcomesByDate.get(dateKey) || {}
    const previous = outcomes[period]
    const startedAt = new Date(shift.fecha_hora_inicio).getTime()
    if (previous && previous.startedAt > startedAt) return

    const difference = Number(shift.realDifference)
    const available = !shift.abierto && shift.caja_final != null && Number.isFinite(difference)
    outcomes[period] = {
      startedAt,
      difference,
      status: !available ? 'unavailable' : difference > 0 ? 'positive' : difference < 0 ? 'negative' : 'zero',
    }
    outcomesByDate.set(dateKey, outcomes)
  })
  const selectedDayShifts = shifts.filter(shift => (
    String(shift.caja_id) === selectedBoxId && shiftDateKey(shift) === selectedDate
  ))
  const selectedShift = selectedDayShifts.find(shift => String(shift.id) === selectedShiftId)
  const firstWeekday = (new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1).getDay() + 6) % 7
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate()
  const calendarCellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
  const calendarDays = Array.from({ length: calendarCellCount }, (_, index) => {
    const day = index - firstWeekday + 1
    if (day < 1 || day > daysInMonth) return null
    const date = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day)
    return { day, key: localDateKey(date), date }
  })
  const monthLabel = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(visibleMonth)
  const changeMonth = offset => setVisibleMonth(current => new Date(current.getFullYear(), current.getMonth() + offset, 1))
  const chooseDate = dateKey => {
    setSelectedDate(dateKey)
    const matchingShift = shifts.find(shift => (
      String(shift.caja_id) === selectedBoxId && shiftDateKey(shift) === dateKey
    ))
    setSelectedShiftId(matchingShift ? String(matchingShift.id) : '')
  }
  const chooseBox = boxId => {
    setSelectedBoxId(boxId)
    const matchingShift = shifts.find(shift => (
      String(shift.caja_id) === boxId && shiftDateKey(shift) === selectedDate
    ))
    setSelectedShiftId(matchingShift ? String(matchingShift.id) : '')
  }
  const openSelectedShift = () => {
    if (selectedShift) onOpenShift(selectedShift)
  }

  return <div className="modal-backdrop historical-shift-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className="modal historical-shift-modal" role="dialog" aria-modal="true" aria-labelledby="historical-shift-title" onMouseDown={event => event.stopPropagation()}>
      <header>
        <div><h2 id="historical-shift-title"><CalendarDays size={18} /> Abrir turno por fecha</h2><p>Elegí una fecha, caja y turno para abrirlo en otra pestaña.</p></div>
        <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={onClose}><X size={17} /></button>
      </header>
      {loadError
        ? <p className="historical-shift-message is-error">{loadError}</p>
        : <div className="historical-shift-content">
          <div className="historical-shift-calendar">
            <div className="historical-calendar-heading">
              <button type="button" className="icon-button" title="Mes anterior" aria-label="Mes anterior" onClick={() => changeMonth(-1)}><ChevronRight className="flip-x" size={16} /></button>
              <strong>{monthLabel}</strong>
              <button type="button" className="icon-button" title="Mes siguiente" aria-label="Mes siguiente" onClick={() => changeMonth(1)}><ChevronRight size={16} /></button>
            </div>
            <div className="historical-calendar-grid" role="group" aria-label="Calendario de turnos">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day, index) => <span className="historical-calendar-weekday" key={`${day}-${index}`}>{day}</span>)}
              {calendarDays.map((calendarDay, index) => {
                if (!calendarDay) return <span className="historical-calendar-empty" key={`empty-${index}`} />
                const outcomes = outcomesByDate.get(calendarDay.key) || {}
                const shiftDetails = historicalShiftPeriods.map(period => {
                  const outcome = outcomes[period.id]
                  if (!outcome) return `${period.label}: sin turno`
                  if (outcome.status === 'unavailable') return `${period.label}: diferencia no disponible`
                  return `${period.label}: diferencia real ${outcome.status === 'positive' ? 'positiva' : outcome.status === 'negative' ? 'negativa' : 'cero'}, ${moneyWithCents.format(outcome.difference)}`
                })
                const anyBoxShifts = shiftsByDate.has(calendarDay.key)
                const dayDescription = `${calendarDay.date.toLocaleDateString('es-AR')}${anyBoxShifts ? `, ${shiftsByDate.get(calendarDay.key)} turnos registrados` : ', sin turnos registrados'}; ${shiftDetails.join('; ')}`
                return <button
                  type="button"
                  key={calendarDay.key}
                  className={`historical-calendar-day${calendarDay.key === selectedDate ? ' selected' : ''}${anyBoxShifts ? ' has-shifts' : ' no-shifts'}${calendarDay.key === localDateKey(today) ? ' today' : ''}`}
                  aria-label={dayDescription}
                  aria-pressed={calendarDay.key === selectedDate}
                  title={dayDescription}
                  onClick={() => chooseDate(calendarDay.key)}
                >
                  {calendarDay.day}
                  <span className="historical-calendar-day-dots" aria-hidden="true">
                    {historicalShiftPeriods.map(period => <i className={`historical-calendar-dot-${outcomes[period.id]?.status || 'unavailable'}`} key={period.id} />)}
                  </span>
                </button>
              })}
            </div>
            <div className="historical-calendar-legend">
              <span className="historical-calendar-period-order">
                <i className="historical-calendar-dot-unavailable" />Mañana
                <i className="historical-calendar-dot-unavailable" />Tarde
                <i className="historical-calendar-dot-unavailable" />Noche
              </span>
              <span><i className="historical-calendar-dot-positive" />Diferencia positiva</span>
              <span><i className="historical-calendar-dot-negative" />Diferencia negativa</span>
              <span><i className="historical-calendar-dot-zero" />Cero o sin turno/dato</span>
            </div>
            {calendarStatisticsLoading && <p className="historical-shift-message">Cargando diferencias del mes…</p>}
            {calendarStatisticsError && <p className="historical-shift-message is-error">{calendarStatisticsError}</p>}
          </div>
          <div className="historical-shift-fields">
            <label><span>Caja</span><select value={selectedBoxId} onChange={event => chooseBox(event.target.value)} disabled={loading || !boxes.length}>
              <option value="">Seleccionar caja</option>
              {boxes.map(box => <option value={String(box.id)} key={box.id}>{box.nombre}</option>)}
            </select></label>
            <label><span>Turno del {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('es-AR')}</span><select value={selectedShiftId} onChange={event => setSelectedShiftId(event.target.value)} disabled={loading || !selectedDayShifts.length}>
              <option value="">Seleccionar turno</option>
              {selectedDayShifts.map(shift => {
                const startTime = shift.fecha_hora_inicio ? new Date(shift.fecha_hora_inicio).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : ''
                const endTime = shift.fecha_hora_fin ? new Date(shift.fecha_hora_fin).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : ''
                const shiftLabel = [shift.dias_turno?.tipos_turno?.nombre, shift.dias_turno?.nombre]
                  .filter((name, index, names) => name && names.indexOf(name) === index)
                  .join(' · ') || 'Turno'
                return <option value={String(shift.id)} key={shift.id}>{shiftLabel} · {startTime}{endTime ? `–${endTime}` : ''}{shift.abierto ? ' · Abierto' : ''}</option>
              })}
            </select></label>
            {!loading && !selectedDayShifts.length && <p className="historical-shift-message">
              {shiftsByDate.has(selectedDate) ? 'Hay turnos ese día, pero no para la caja seleccionada.' : 'No hay turnos registrados para ese día.'}
            </p>}
            {loading && <p className="historical-shift-message">Cargando turnos…</p>}
          </div>
        </div>}
      <footer>
        <button type="button" className="ghost-button" onClick={onClose}>Cancelar</button>
        <button type="button" className="close-button" onClick={openSelectedShift} disabled={loading || !selectedShift}>Abrir en otra pestaña <ArrowRight size={15} /></button>
      </footer>
    </section>
  </div>
}

function BoxSelector({ boxes, selectedId, onChange, disabled = false }) {
  const [open, setOpen] = useState(false)
  const selected = boxes.find(box => box.id === selectedId) || boxes[0]
  useEffect(() => {
    if (!open) return undefined
    const close = (event) => { if (!event.target.closest('.box-select')) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return <div className={`box-select ${open ? 'open' : ''}`}><small>CAJA</small><button type="button" className="box-select-trigger" aria-expanded={open} onClick={() => setOpen(value => !value)} disabled={disabled}><strong>{selected?.nombre || 'Sin cajas'}</strong><span className="box-dot" style={{ backgroundColor: selected?.colores?.hex || '#879598' }} /></button>{open && <div className="box-options">{boxes.length ? boxes.map(box => <button type="button" className={box.id === selected?.id ? 'selected' : ''} key={box.id} onClick={() => { setOpen(false); onChange(box.id) }} disabled={disabled}><i style={{ backgroundColor: box.colores?.hex || '#879598' }} />{box.nombre}</button>) : <span className="box-option-empty">No hay cajas configuradas</span>}</div>}</div>
}

function SetupWizard({ onCreated, setToast }) {
  const [boxName, setBoxName] = useState('')
  const [holders, setHolders] = useState('')
  const [wallets, setWallets] = useState('')
  const [saving, setSaving] = useState(false)

  async function createSetup(values, successMessage, errorMessage) {
    setSaving(true)
    try {
      await createInitialSetup(values)
      setToast(successMessage)
      onCreated()
    } catch (error) {
      setToast(error.message || errorMessage)
    } finally {
      setSaving(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const holderNames = holders.split(',').map(value => value.trim()).filter(Boolean)
    const walletNames = wallets.split(',').map(value => value.trim()).filter(Boolean)
    if (!boxName.trim() || !holderNames.length || !walletNames.length) {
      setToast('Completá caja, titulares y billeteras')
      return
    }
    await createSetup({ boxName: boxName.trim(), holderNames, walletNames, createShift: false }, 'Configuración inicial creada en Supabase', 'No se pudo crear la configuración inicial')
  }

  const handleBasicSetup = () => createSetup({ boxName: 'Caja principal', holderNames: ['Titular inicial'], walletNames: ['Billetera principal'], createShift: false }, 'Configuración básica creada en Supabase', 'No se pudo crear la configuración básica')

  return <section className="setup-page">
    <div className="setup-intro"><span className="eyebrow">Primer acceso</span><h2>Configurá la base de tu caja</h2><p>Los turnos, horarios y montos iniciales se configuran después.</p></div>
    <form className="panel setup-form" onSubmit={handleSubmit}>
      <div className="setup-section"><h3>Caja</h3><div className="setup-fields"><label>Nombre de la caja<input value={boxName} onChange={event => setBoxName(event.target.value)} placeholder="Ej. Noruega" /></label></div></div>
      <div className="setup-section"><h3>Catálogos iniciales</h3><div className="setup-fields"><label className="full-field">Titulares, separados por coma<textarea value={holders} onChange={event => setHolders(event.target.value)} placeholder="Ej. Persona 1, Persona 2" /></label><label className="full-field">Billeteras, separadas por coma<textarea value={wallets} onChange={event => setWallets(event.target.value)} placeholder="Ej. Billetera 1, Billetera 2" /></label></div></div>
      <div className="setup-actions"><small>Se crearán la app, los tipos básicos, las cuentas y sus vínculos con la caja.</small><div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}><button className="secondary-button" type="button" onClick={handleBasicSetup} disabled={saving}>Crear configuración básica</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Creando...' : 'Crear configuración'}</button></div></div>
    </form>
  </section>
}
function readDashboardPanelPreference() {
  try {
    const storedPanel = window.localStorage.getItem('caja-dashboard-panel')
    if (storedPanel === 'salary' || storedPanel === 'tasks') return storedPanel
    return window.localStorage.getItem('caja-salary-panel-open') === 'true' ? 'salary' : null
  } catch {
    return null
  }
}

function Dashboard({ data, accentColor, snapshotAccentColor, isLightTheme, sectionScrollEnabled, invertPublicityExpenses, openGoal, setOpenGoal, setToast, onSaved, onBonusCreated, onCreateUser, onEditUser, onChipFinalSaved, onRoundingChange, onDiscrepancyChange, snapshotRef }) {
  const [rounding, setRounding] = useState(null)
  const [accountValueDrafts, setAccountValueDrafts] = useState({})
  const [chipFinalDrafts, setChipFinalDrafts] = useState({})
  const [sidePanel, setSidePanel] = useState(readDashboardPanelPreference)
  useEffect(() => {
    try {
      window.localStorage.setItem('caja-dashboard-panel', sidePanel || '')
      window.localStorage.setItem('caja-salary-panel-open', String(sidePanel === 'salary'))
    } catch {
      return
    }
  }, [sidePanel])
  useEffect(() => setRounding(null), [data.shift?.id])
  useEffect(() => {
    if (!sectionScrollEnabled) return undefined
    let activeDirection = 0
    let controlIndex = -1
    let animationFrame = 0
    const scrollOffset = () => {
      const topbarHeight = document.querySelector('.topbar')?.getBoundingClientRect().height
        || Number.parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--topbar-height'))
        || 74
      return topbarHeight + 16
    }
    const isInteractiveTarget = target => target instanceof Element && Boolean(target.closest(
      'textarea, select, [contenteditable="true"], [role="dialog"], .account-credentials-tooltip, .matrix-shared-owner-menu, .turn-state-scroll, .users-card-list, .bonus-history-scroll',
    ))
    const visibleTargets = () => {
      const dashboard = document.querySelector('.dashboard-main')
      if (!dashboard) return []
      const pageTop = document.querySelector('.app-shell')
      const mobile = window.matchMedia('(max-width: 700px)').matches
      const goalStrip = pageTop?.querySelector('.goal-strip')
      const summaryBar = pageTop?.querySelector('.summary-bar')
      const topPanels = dashboard.querySelector('.top-panels')
      const accountPanel = dashboard.querySelector('.account-panel')
      const holderRows = mobile
        ? [...dashboard.querySelectorAll('.account-panel .matrix-row:not(.matrix-head)')]
        : []
      const secondaryPanels = [...dashboard.querySelectorAll('.three-panels > *')]
      const operationPanels = [...dashboard.querySelectorAll('.operations-grid > *')]
      const sidePanel = mobile ? document.querySelector('.dashboard-side-panel') : null
      const topPanelCards = topPanels
        ? [...topPanels.children].filter(target => target.getClientRects().length > 0)
        : []
      const topPanelRows = topPanelCards.length > 1
        ? topPanelCards.map(target => target.getBoundingClientRect().top)
        : []
      const topPanelTargets = topPanelRows.some(top => top !== topPanelRows[0])
        ? topPanelCards
        : [topPanels]
      const targets = [
        goalStrip,
        summaryBar,
        ...topPanelTargets,
        ...(mobile ? holderRows : [accountPanel]),
        ...secondaryPanels,
        ...operationPanels,
        ...(mobile && sidePanel ? [sidePanel] : []),
      ].filter(Boolean)
      const controlTargets = [...new Map(targets.map(target => [target, target])).values()]
        .filter(target => target.getClientRects().length > 0)
        .map(target => ({
          target,
          top: target.getBoundingClientRect().top + window.scrollY - scrollOffset(),
        }))
        .sort((a, b) => a.top - b.top)
      return [{ target: pageTop || dashboard, top: 0 }, ...controlTargets]
    }
    const handleWheel = event => {
      if (
        event.ctrlKey
        || event.altKey
        || event.metaKey
        || isInteractiveTarget(event.target)
        || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        || !event.deltaY
      ) return

      event.preventDefault()
      const direction = Math.sign(event.deltaY)
      if (direction !== activeDirection && animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }

      const targets = visibleTargets()
      if (!targets.length) return
      const currentTop = window.scrollY
      const shouldResync = !animationFrame || direction !== activeDirection
      if (shouldResync) {
        controlIndex = targets.reduce((nearestIndex, item, index) => (
          Math.abs(item.top - currentTop) < Math.abs(targets[nearestIndex].top - currentTop)
            ? index
            : nearestIndex
        ), 0)
      }
      activeDirection = direction
      const wheelMarks = Math.max(1, Math.round(Math.abs(event.deltaY) / 100))
      const nextIndex = controlIndex + direction * wheelMarks
      if (nextIndex < 0 || nextIndex >= targets.length) return
      controlIndex = nextIndex
      const next = targets[nextIndex]
      const targetTop = Math.max(0, next.top)
      const startTop = window.scrollY
      const distance = targetTop - startTop
      const duration = 720
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      let firstFrameAt = 0
      const animate = timestamp => {
        if (!firstFrameAt) firstFrameAt = timestamp
        const elapsed = timestamp - firstFrameAt
        const progress = Math.min(1, elapsed / duration)
        const eased = 1 - Math.pow(1 - progress, 3)
        window.scrollTo(0, startTop + distance * eased)
        if (progress < 1) {
          animationFrame = window.requestAnimationFrame(animate)
        } else {
          animationFrame = 0
          window.scrollTo(0, targetTop)
        }
      }
      animationFrame = window.requestAnimationFrame(animate)
    }
    window.addEventListener('wheel', handleWheel, { passive: false })
    return () => {
      window.removeEventListener('wheel', handleWheel)
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
    }
  }, [sectionScrollEnabled])
  useEffect(() => {
    setAccountValueDrafts(current => {
      let changed = false
      const next = { ...current }
      Object.entries(current).forEach(([accountId, value]) => {
        const account = data.accounts.find(item => String(item.id) === accountId)
        const accountType = data.accountTypes?.find(type => String(type.id) === String(account?.cuentas?.tipo_cuenta_id))
        const savedValue = (accountType?.es_compartido || accountType?.es_deposito || accountType?.ahorro)
          ? Number(data.sharedAccountBalances?.[account.cuenta_id]?.value ?? account.valor ?? 0)
          : Number(account?.valor || 0)
        if (account && savedValue === value) {
          delete next[accountId]
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [data.accounts, data.accountTypes, data.sharedAccountBalances])
  useEffect(() => {
    setChipFinalDrafts(current => {
      let changed = false
      const next = { ...current }
      Object.entries(current).forEach(([chipId, value]) => {
        const chip = data.chips.find(item => String(item.id) === chipId)
        const savedValue = chip?.fichas_final == null ? null : Number(chip.fichas_final)
        if (chip && savedValue === value) {
          delete next[chipId]
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [data.chips])
  const updateAccountValueDraft = (accountId, value) => {
    setAccountValueDrafts(current => {
      const next = { ...current }
      if (value === undefined) delete next[String(accountId)]
      else next[String(accountId)] = value
      return next
    })
  }
  const updateChipFinalDraft = (chipId, value) => {
    setChipFinalDrafts(current => ({ ...current, [String(chipId)]: value }))
  }
  const saveRounding = (event) => {
    const input = event.currentTarget
    const value = parseLocalizedAmount(input.value)
    if (value == null) {
      const savedValue = Number(data.shift.redondeo || 0)
      const formatted = savedValue ? numberCompact.format(savedValue) : ''
      input.value = formatted
      setRounding(formatted)
      setToast('Ingresá un redondeo válido')
      return
    }
    const formatted = value ? numberCompact.format(value) : ''
    input.value = formatted
    setRounding(formatted)
    updateShiftRounding(data.shift.id, value).then(() => {
      onRoundingChange(value)
      onSaved()
    }).catch(() => {
      const savedValue = Number(data.shift.redondeo || 0)
      const reverted = savedValue ? numberCompact.format(savedValue) : ''
      input.value = reverted
      setRounding(reverted)
      setToast('No se pudo guardar el redondeo')
    })
  }
  if (!data.shift) return <section className="panel empty-state"><strong>No hay un turno abierto</strong><p>Creá o abrí un turno en Supabase para cargar la operación real de la caja.</p></section>
  const accounts = data.accounts.filter(account => {
    const accountType = (data.accountTypes || []).find(type => String(type.id) === String(account.cuentas?.tipo_cuenta_id))
    const isBoxScoped = !accountType?.es_compartido && !accountType?.es_deposito && !accountType?.ahorro
    return isBoxScoped
      ? account.caja_activa
      : account.cuentas?.activa !== false
  }).map(account => {
    const accountType = (data.accountTypes || []).find(type => String(type.id) === String(account.cuentas?.tipo_cuenta_id)) || null
    const isCrossBoxAccount = Boolean(accountType?.es_compartido || accountType?.es_deposito)
    const usesSharedBalance = isCrossBoxAccount || Boolean(accountType?.ahorro)
    const sharedBalance = usesSharedBalance ? data.sharedAccountBalances?.[account.cuenta_id] : null
    const displayAmount = Number(sharedBalance?.value ?? account.valor ?? 0)
    const sharedOwnerBoxId = sharedBalance
      ? sharedBalance.ownerBoxId
      : account.caja_id ?? data.shift.caja_id
    const isSharedForeignValue = isCrossBoxAccount
      && sharedOwnerBoxId != null
      && String(sharedOwnerBoxId) !== String(data.shift.caja_id)
    const isSharedUnassigned = isCrossBoxAccount && sharedOwnerBoxId == null
    const amount = isSharedForeignValue || isSharedUnassigned
      ? 0
      : accountValueDrafts[String(account.id)] ?? displayAmount
    return {
      ...account,
      accountType,
      displayAmount,
      sharedOwnerBoxId,
      isSharedForeignValue,
      isSharedUnassigned,
      holder: account.cuentas?.titulares?.nombre || 'Sin titular',
      wallet: account.cuentas?.billeteras?.nombre || 'Sin billetera',
      savedAmount: displayAmount,
      amount,
    }
  })
  const cashAccounts = accounts.filter(account => !account.accountType?.ahorro)
  const calculatedCashTotal = cashAccounts.reduce((sum, account) => sum + account.amount, 0)
  const total = !data.shift.abierto && data.shift.caja_final != null
    ? Number(data.shift.caja_final)
    : calculatedCashTotal
  const chips = data.chips.map(chip => ({
    ...chip,
    fichas_final: Object.prototype.hasOwnProperty.call(chipFinalDrafts, String(chip.id)) ? chipFinalDrafts[String(chip.id)] : chip.fichas_final,
  }))
  const tipsTotal = data.tips.reduce((sum, tip) => sum + Number(tip.monto || 0), 0)
  const standardExpenses = data.expenses.filter(expense => !expense.tarea_x_turno_id)
  const expensesTotal = standardExpenses.reduce((sum, expense) => sum + Number(expense.monto || 0), 0)
  const orderNamesByConfig = (configured, names) => {
    const remaining = new Set(names)
    const ordered = configured.map(item => item.nombre).filter(name => remaining.delete(name))
    return [...ordered, ...remaining]
  }
  const accountHolders = orderNamesByConfig(data.holders, accounts.map(account => account.holder))
  const accountWallets = orderNamesByConfig(data.wallets, accounts.map(account => account.wallet))
  const savedRounding = Number(data.shift.redondeo || 0)
  const roundingValue = rounding === null ? (savedRounding ? numberCompact.format(savedRounding) : '') : rounding
  const roundingAmount = rounding === null ? savedRounding : parseLocalizedAmount(rounding) ?? savedRounding
  const cashInitial = Number(data.shift.caja_inicial || 0)
  const countedChipDifference = calculateChipDifference(chips)
  const cashDifference = total - cashInitial
  const taChargesTotal = sumMovementAmounts(data.taCharges)
  const transferImpact = calculateTransferImpact({
    shiftId: data.shift.id,
    shiftBoxId: data.shift.caja_id,
    movements: data.movements || [],
  })
  const realDifference = cashDifference + signedExpenseImpact(data.expenses) + taChargesTotal + transferImpact
  const cashDiscrepancy = calculateCashDiscrepancy({
    shiftId: data.shift.id,
    shiftBoxId: data.shift.caja_id,
    cashDifference,
    countedChipDifference,
    rounding: roundingAmount,
    bonuses: data.bonuses,
    expenses: data.expenses,
    tips: data.tips,
    taCharges: data.taCharges,
    foundMoney: data.foundMoney,
    savingsMovements: (data.movements || []).filter(movement => movement.es_ahorro),
    transferMovements: (data.movements || []).filter(movement => !movement.es_ahorro),
  })
  const pendingTaskCount = (data.tasks || []).filter(task => !task.completada && !task.ignorada && !task.eliminada).length
  useLayoutEffect(() => {
    onDiscrepancyChange(cashDiscrepancy)
  }, [cashDiscrepancy, onDiscrepancyChange])
  const publicityPanel = <Publicity rows={data.advertising} boxes={data.boxes} setToast={setToast} />
  const expensesCard = <MovementCard title="Gastos" kind="expenses" shiftId={data.shift.id} options={data.expenseTypes} icon={FileText} amount={expensesTotal} rows={standardExpenses} onSaved={onSaved} setToast={setToast} />
  const tipsCard = <MovementCard title="Propinas" kind="tips" shiftId={data.shift.id} icon={CircleDollarSign} amount={tipsTotal} rows={data.tips} onSaved={onSaved} setToast={setToast} />
  return <>
    <ObjectiveStrip
      open={openGoal}
      onToggle={() => setOpenGoal(value => !value)}
      configuration={data.objectiveConfiguration}
      shift={data.shift}
      boxId={data.shift.caja_id}
      shiftTypes={data.shiftTypes || []}
      activityKey={data.bonuses}
    />
    <section className="summary-bar">
      <div className={`summary-status ${data.shift.abierto ? '' : 'status-closed'}`}><span className="eyebrow">Resumen</span><b><i /> {data.shift.abierto ? 'ABIERTA' : 'CERRADA'}</b></div>
      <Metric label="Caja inicial" value={moneyWithCents.format(cashInitial)} tone="positive" />
      <Metric label="Caja final" value={moneyWithCents.format(total)} tone="positive" />
      <Metric label="Diferencia caja" value={moneyWithCents.format(cashDifference)} tone={cashDifference < 0 ? 'negative' : 'positive'} />
      <Metric label="Diferencia real" value={moneyWithCents.format(realDifference)} tone={realDifference < 0 ? 'negative' : 'positive'} />
      <div className="summary-rounding-group">
        <label className="rounding"><small>Redondeo</small><span className={Number(parseLocalizedAmount(roundingValue)) ? 'has-value' : ''}>$<input value={roundingValue} placeholder="0,00" onChange={(event) => setRounding(event.target.value)} onBlur={saveRounding} /></span></label>
        <button type="button" className={`salary-inline-toggle ${sidePanel === 'salary' ? 'active' : ''}`} aria-label="Mostrar cuentas sueldo" aria-expanded={sidePanel === 'salary'} title="Mostrar cuentas sueldo" onClick={() => setSidePanel(current => current === 'salary' ? null : 'salary')}><WalletCards size={16} /><span>Sueldo</span></button>
        <button type="button" className={`salary-inline-toggle task-panel-toggle ${sidePanel === 'tasks' ? 'active' : ''} ${sidePanel !== 'tasks' && pendingTaskCount ? 'has-pending-tasks' : ''}`} aria-label={pendingTaskCount ? `Mostrar tareas; ${pendingTaskCount} pendientes` : 'Mostrar tareas'} aria-expanded={sidePanel === 'tasks'} title="Mostrar tareas" onClick={() => setSidePanel(current => current === 'tasks' ? null : 'tasks')}><ListTodo size={16} /><span>Tareas</span>{sidePanel !== 'tasks' && pendingTaskCount > 0 && <b className="task-pending-badge">{pendingTaskCount}</b>}</button>
      </div>
    </section>
    <div className={`dashboard-grid ${sidePanel ? 'side-panel-open' : ''} ${sidePanel === 'tasks' ? 'tasks-panel-open' : ''}`}>
      <div className="dashboard-main">
        <div className={`top-panels${invertPublicityExpenses ? ' top-panels-inverted' : ''}`} data-scroll-control="top">{invertPublicityExpenses ? <>{expensesCard}{tipsCard}</> : publicityPanel}<BonusList key={data.shift.id} shiftId={data.shift.id} shift={data.shift} rows={data.bonuses} platforms={data.platforms || []} colors={data.colors || []} onSaved={onSaved} onCreated={onBonusCreated} setToast={setToast} /><ChipSummary chips={data.chips} setToast={setToast} onChipFinalSaved={onChipFinalSaved} onChipFinalPreview={updateChipFinalDraft} /></div>
        <AccountMatrix accounts={accounts} holders={accountHolders} wallets={accountWallets} logisticsRows={data.logistics || []} boxes={data.boxes || []} activeTurns={data.activeTurns || []} currentBoxId={data.shift.caja_id} accentColor={accentColor} isLightTheme={isLightTheme} setToast={setToast} onSaved={onSaved} onAccountValueDraft={updateAccountValueDraft} />
        <div className="three-panels"><LogisticsCard rows={data.logistics} accountTypes={data.accountTypes} setToast={setToast} onSaved={onSaved} /><StatusCard boxId={data.shift.caja_id} setToast={setToast} /><UsersCard users={data.users} onCreate={onCreateUser} onEdit={onEditUser} /></div>
        <div className={`operations-grid${invertPublicityExpenses ? ' operations-grid-inverted' : ''}`}>
          {invertPublicityExpenses ? publicityPanel : <>{expensesCard}{tipsCard}</>}
          <BonusOperationCard key={data.shift.id} shiftId={data.shift.id} shift={data.shift} rows={data.bonuses} platforms={data.platforms || []} colors={data.colors || []} onSaved={onSaved} onCreated={onBonusCreated} setToast={setToast} />
          <TaChargesCard shiftId={data.shift.id} rows={data.taCharges || []} onSaved={onSaved} setToast={setToast} />
          <FoundMoneyCard accounts={accounts} rows={data.foundMoney || []} onSaved={onSaved} setToast={setToast} />
          <ShiftNotesCard shiftId={data.shift.id} notes={data.shiftNotes} onSaved={onSaved} setToast={setToast} />
          <TransferMovementsCard shift={data.shift} boxes={data.boxes} activeTurns={data.activeTurns || []} activeTurnAccountLinks={data.activeTurnAccountLinks || []} accounts={accounts} rows={data.movements || []} onSaved={onSaved} setToast={setToast} />
          <ChipControlCard chips={chips} onSaved={onSaved} onChipFinalSaved={onChipFinalSaved} setToast={setToast} />
        </div>
      </div>
      {sidePanel === 'salary' && <SalaryAccountsPanel
        rows={(data.salaryAccountValues || []).filter(row => !data.shift.abierto || row.cuentas_sueldo?.activa)}
        onSaved={onSaved}
        setToast={setToast}
      />}
      {sidePanel === 'tasks' && <TasksPanel
        shiftId={data.shift.id}
        currentBoxId={data.shift.caja_id}
        shiftTypes={data.shiftTypes || []}
        boxes={data.boxes || []}
        accounts={accounts}
        salaryAccounts={data.salaryAccounts || []}
        rows={data.tasks || []}
        canEdit={Boolean(data.shift.abierto)}
        onSaved={onSaved}
        setToast={setToast}
      />}
    </div>
    <SnapshotReport
      data={data}
      accounts={accounts}
      holders={accountHolders}
      wallets={accountWallets}
      chips={chips}
      cashFinal={total}
      cashInitial={cashInitial}
      cashDifference={cashDifference}
      cashDiscrepancy={cashDiscrepancy}
      realDifference={realDifference}
      rounding={roundingAmount}
      accentColor={snapshotAccentColor}
      snapshotRef={snapshotRef}
    />
  </>
}

function SalaryAssignmentEditor({ account, boxes, shiftTypes, shiftDays, onSave }) {
  const [mode, setMode] = useState(account?.modo_asignacion || 'sin_asignar')
  const [boxId, setBoxId] = useState(account?.caja_id ? String(account.caja_id) : '')
  const [shiftTypeId, setShiftTypeId] = useState(account?.tipo_turno_id ? String(account.tipo_turno_id) : '')
  const [weekdays, setWeekdays] = useState(() => Array.from({ length: 7 }, (_, index) => {
    const savedDay = (account?.dias_franquero || []).find(day => Number(day.dia_semana) === index + 1)
    return savedDay?.dia_turno_id ? String(savedDay.dia_turno_id) : ''
  }))
  const [saving, setSaving] = useState(false)
  const weekdayLabels = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
  const availableTypes = shiftTypes.filter(type => String(type.caja_id) === boxId)

  useEffect(() => {
    setMode(account?.modo_asignacion || 'sin_asignar')
    setBoxId(account?.caja_id ? String(account.caja_id) : '')
    setShiftTypeId(account?.tipo_turno_id ? String(account.tipo_turno_id) : '')
    setWeekdays(Array.from({ length: 7 }, (_, index) => {
      const savedDay = (account?.dias_franquero || []).find(day => Number(day.dia_semana) === index + 1)
      return savedDay?.dia_turno_id ? String(savedDay.dia_turno_id) : ''
    }))
  }, [account])

  const save = async () => {
    const selectedWeekdays = weekdays.map((dayShiftId, index) => ({
      weekday: index + 1,
      dayShiftId: dayShiftId || null,
    }))
    const values = mode === 'fijo'
      ? { mode, boxId: boxId || null, shiftTypeId: shiftTypeId || null, weekdays: [] }
      : mode === 'franquero'
        ? { mode, boxId: null, shiftTypeId: null, weekdays: selectedWeekdays }
        : { mode, boxId: null, shiftTypeId: null, weekdays: [] }
    if (mode === 'fijo' && (!values.boxId || !values.shiftTypeId)) return
    setSaving(true)
    try {
      await onSave(values)
    } finally {
      setSaving(false)
    }
  }

  return <div className="salary-assignment-editor">
    <label><span>Asignación de turnos</span><select value={mode} onChange={event => setMode(event.target.value)} disabled={saving}>
      <option value="sin_asignar">Sin asignar</option>
      <option value="fijo">Caja y tipo de turno fijos</option>
      <option value="franquero">Franquero</option>
    </select></label>
    {mode === 'fijo' && <div className="salary-assignment-fixed">
      <label><span>Caja</span><select value={boxId} onChange={event => { setBoxId(event.target.value); setShiftTypeId('') }} disabled={saving}>
        <option value="">Seleccionar caja</option>
        {boxes.map(box => <option value={box.id} key={box.id}>{box.nombre}</option>)}
      </select></label>
      <label><span>Tipo de turno</span><select value={shiftTypeId} onChange={event => setShiftTypeId(event.target.value)} disabled={saving || !availableTypes.length}>
        <option value="">Seleccionar turno</option>
        {availableTypes.map(type => <option value={type.id} key={type.id}>{type.nombre}</option>)}
      </select></label>
    </div>}
    {mode === 'franquero' && <div className="salary-franchise-days">
      {weekdayLabels.map((label, index) => {
        const options = shiftDays.filter(day => Number(day.dia_semana) === index + 1)
        return <label key={label}><span>{label}</span><select
          value={weekdays[index]}
          onChange={event => setWeekdays(current => current.map((value, dayIndex) => dayIndex === index ? event.target.value : value))}
          disabled={saving}
        >
          <option value="">Franco</option>
          {options.map(day => {
            const type = shiftTypes.find(item => String(item.id) === String(day.tipo_turno_id))
            const box = boxes.find(item => String(item.id) === String(type?.caja_id))
            return <option value={day.id} key={day.id}>{box?.nombre || 'Caja'} · {type?.nombre || 'Turno'} · {day.nombre}</option>
          })}
        </select></label>
      })}
    </div>}
    <button type="button" className="secondary-button salary-assignment-save" onClick={save} disabled={saving || (mode === 'fijo' && (!boxId || !shiftTypeId))}>
      {saving ? 'Guardando…' : 'Guardar asignación'}
    </button>
  </div>
}

function getSalarySettingsGroups(holders, accounts, boxes, shiftTypes, shiftDays) {
  const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })
  const accountByHolderId = new Map(
    accounts.map(account => [String(account.titular_sueldo_id), account]),
  )
  const holderRows = holders.map(holder => ({
    holder,
    account: accountByHolderId.get(String(holder.id)) || null,
  }))
  const boxOrder = [...boxes].sort((a, b) => collator.compare(a.nombre || '', b.nombre || ''))
  const compareHolders = (a, b) => collator.compare(a.holder.nombre || '', b.holder.nombre || '')
  const fixedGroups = boxOrder.map(box => {
    const boxTypes = shiftTypes.filter(type => String(type.caja_id) === String(box.id))
    const startMinutes = type => shiftDays
      .filter(day => String(day.tipo_turno_id) === String(type.id))
      .reduce((earliest, day) => {
        const [hours, minutes] = String(day.hora_inicio || '').split(':').map(Number)
        const start = Number.isFinite(hours) && Number.isFinite(minutes)
          ? hours * 60 + minutes
          : Number.POSITIVE_INFINITY
        return Math.min(earliest, start)
      }, Number.POSITIVE_INFINITY)
    const orderedTypes = [...boxTypes].sort((a, b) => (
      startMinutes(a) - startMinutes(b)
      || collator.compare(a.nombre || '', b.nombre || '')
    ))
    const typeOrder = new Map(orderedTypes.map((type, index) => [String(type.id), index]))
    const rows = holderRows
      .filter(({ account }) => (
        account?.modo_asignacion === 'fijo'
        && String(account.caja_id) === String(box.id)
      ))
      .sort((a, b) => (
        (typeOrder.get(String(a.account.tipo_turno_id)) ?? Number.MAX_SAFE_INTEGER)
          - (typeOrder.get(String(b.account.tipo_turno_id)) ?? Number.MAX_SAFE_INTEGER)
        || compareHolders(a, b)
      ))
      .map(row => ({
        ...row,
        summary: boxTypes.find(type => String(type.id) === String(row.account.tipo_turno_id))?.nombre || 'Turno fijo',
      }))
    return { key: `box-${box.id}`, title: box.nombre, rows }
  }).filter(group => group.rows.length)

  const franchiseRows = holderRows
    .filter(({ account }) => account?.modo_asignacion === 'franquero')
    .sort(compareHolders)
    .map(row => ({ ...row, summary: 'Asignación semanal' }))
  const unassignedRows = holderRows
    .filter(({ account }) => !account || !['fijo', 'franquero'].includes(account.modo_asignacion))
    .sort(compareHolders)
    .map(row => ({ ...row, summary: 'Sin asignación' }))

  if (franchiseRows.length) {
    fixedGroups.push({
      key: 'franqueros',
      title: 'Franqueros',
      description: `${franchiseRows.length} ${franchiseRows.length === 1 ? 'cuenta' : 'cuentas'} · turnos por día`,
      rows: franchiseRows,
    })
  }
  if (unassignedRows.length) {
    fixedGroups.push({ key: 'sin-asignar', title: 'Sin asignar', rows: unassignedRows })
  }
  return fixedGroups
}

function SalarySettingsAccountRow({
  holder,
  account,
  summary,
  boxes,
  shiftTypes,
  shiftDays,
  onToggleActive,
  onRename,
  onSaveField,
  onSaveAssignment,
}) {
  const [expanded, setExpanded] = useState(false)

  return <article className="salary-settings-row">
    <div className="salary-settings-row-heading">
      <label className="toggle-cell" title="Mostrar cuenta sueldo en el panel">
        <input type="checkbox" checked={Boolean(account?.activa)} disabled={!account} onChange={event => onToggleActive(account, event.target.checked)} />
        <span />
      </label>
      <input
        className="salary-holder-name"
        defaultValue={holder.nombre}
        aria-label={`Titular sueldo ${holder.nombre}`}
        onBlur={event => onRename(holder, event)}
      />
      <span className="salary-settings-assignment">{summary}</span>
      <button
        type="button"
        className="salary-settings-edit-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
      >
        {expanded ? 'Cerrar' : 'Editar'} <ChevronDown size={13} aria-hidden="true" />
      </button>
    </div>
    {expanded && <div className="salary-settings-expanded">
      {account && <SalaryAssignmentEditor
        key={`${account.id}-${account.modo_asignacion || 'sin_asignar'}`}
        account={account}
        boxes={boxes}
        shiftTypes={shiftTypes}
        shiftDays={shiftDays}
        onSave={values => onSaveAssignment(account, values)}
      />}
      <div className="salary-settings-fields">
        <label><span>Meta</span><input
          type="text"
          inputMode="decimal"
          defaultValue={numberCompact.format(Number(account?.meta || 0))}
          onBlur={event => onSaveField(event, account, 'meta', 'meta', 'Meta', true)}
        /></label>
        <label><span>Alias</span><input defaultValue={account?.alias || ''} onBlur={event => onSaveField(event, account, 'alias', 'alias', 'Alias')} /></label>
        <label><span>CUIL</span><input defaultValue={account?.cuil || ''} onBlur={event => onSaveField(event, account, 'cuil', 'cuil', 'CUIL')} /></label>
        <label><span>Contraseña / patrón</span><input defaultValue={account?.patron || ''} onBlur={event => onSaveField(event, account, 'patron', 'password', 'Contraseña')} /></label>
        <label><span>Notas</span><input defaultValue={account?.notas || ''} onBlur={event => onSaveField(event, account, 'notas', 'notes', 'Notas')} /></label>
      </div>
    </div>}
  </article>
}

function SalaryAccountsPanel({ rows, onSaved, setToast }) {
  const [pin, setPin] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [pinError, setPinError] = useState('')
  const [withdrawal, setWithdrawal] = useState(null)
  const [withdrawalAmount, setWithdrawalAmount] = useState('')
  const [withdrawing, setWithdrawing] = useState(false)
  const [resetting, setResetting] = useState(false)
  const salaryAccountAmounts = rows.map(row => {
    const target = Number(row.cuentas_sueldo?.meta || 0)
    const collected = Number(row.extraido_quincena || 0)
    const balance = Number(row.valor || 0)
    const toCollect = Math.min(Math.max(balance, 0), Math.max(target - collected, 0))
    return { row, target, collected, balance, toCollect }
  })
  const salaryToCollect = salaryAccountAmounts.reduce((total, account) => total + account.toCollect, 0)
  const salarySurplus = salaryAccountAmounts.reduce((total, account) => (
    total + Math.max(account.balance, 0) - account.toCollect
  ), 0)
  const extractedTotal = rows.reduce((total, row) => total + Number(row.extraido_quincena || 0), 0)
  const salaryTarget = rows.reduce((total, row) => total + Number(row.cuentas_sueldo?.meta || 0), 0)
  const salaryPending = Math.max(salaryTarget - extractedTotal - salaryToCollect, 0)
  const salaryProgress = salaryTarget ? Math.min((extractedTotal + salaryToCollect) / salaryTarget * 100, 100) : 0

  const unlockPanel = event => {
    event.preventDefault()
    if (pin !== '231423') {
      setPinError('PIN incorrecto')
      return
    }
    setPinError('')
    setUnlocked(true)
  }

  const saveValue = (row, event) => {
    const input = event.currentTarget
    const savedValue = Number(row.valor || 0)
    const amount = parseLocalizedAmount(input.value)
    if (amount == null || amount < 0) {
      input.value = savedValue ? numberCompact.format(savedValue) : ''
      setToast('Ingresá un monto válido para la cuenta de sueldo')
      return
    }

    input.value = amount ? numberCompact.format(amount) : ''
    if (amount === savedValue) return
    updateSalaryAccountValue(row.id, amount).then(() => onSaved()).catch(error => {
      input.value = savedValue ? numberCompact.format(savedValue) : ''
      setToast(error.message || 'No se pudo guardar el valor de sueldo')
    })
  }

  const submitWithdrawal = async event => {
    event.preventDefault()
    if (!withdrawal || withdrawing) return
    const parsedAmount = parseLocalizedAmount(withdrawalAmount)
    const amount = parsedAmount == null
      ? null
      : Math.round((parsedAmount + Number.EPSILON) * 100) / 100
    const currentValue = Number(withdrawal.valor || 0)
    const currentExtracted = Number(withdrawal.extraido_quincena || 0)
    if (amount == null || amount === 0 || amount > currentValue || amount < -currentExtracted) {
      setToast(amount > currentValue
        ? 'El monto supera el monto por cobrar'
        : amount < -currentExtracted
          ? 'El monto supera lo cobrado'
          : 'Ingresá un monto válido para extraer')
      return
    }
    setWithdrawing(true)
    try {
      await extractSalary(withdrawal.cuenta_sueldo_id, amount)
      setWithdrawal(null)
      setWithdrawalAmount('')
      await onSaved()
      setToast('Sueldo extraído')
    } catch (error) {
      setToast(error.message || 'No se pudo extraer el sueldo')
    } finally {
      setWithdrawing(false)
    }
  }

  const resetQuincena = async () => {
    if (resetting || !window.confirm('¿Estás seguro de que deseas reiniciar la quincena? Se reiniciará lo cobrado de todas las cuentas; los saldos pendientes se conservarán.')) return
    setResetting(true)
    try {
      const affected = await resetSalaryQuincena()
      await onSaved()
      setToast(affected ? 'Cobros de quincena reiniciados' : 'No había montos cobrados para reiniciar')
    } catch (error) {
      setToast(error.message || 'No se pudo reiniciar la quincena')
    } finally {
      setResetting(false)
    }
  }

  return <aside className="dashboard-side-panel">
    <header className="dashboard-side-panel-header salary-account-header">
      <div><WalletCards size={16} /><strong>Cuentas sueldo</strong></div>
    </header>
    {!unlocked
      ? <form className="salary-pin-form" onSubmit={unlockPanel}>
        <label htmlFor="salary-panel-pin">Ingresá el PIN para ver esta información</label>
        <input
          id="salary-panel-pin"
          type="text"
          name="salary-access-pin"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete="off"
          data-lpignore="true"
          data-1p-ignore
          value={pin}
          onChange={event => {
            setPin(event.target.value.replace(/\D/g, '').slice(0, 6))
            setPinError('')
          }}
          aria-invalid={Boolean(pinError)}
          aria-describedby={pinError ? 'salary-pin-error' : undefined}
        />
        {pinError && <p id="salary-pin-error" className="salary-pin-error" role="alert">{pinError}</p>}
        <button type="submit" className="primary-button">Ver sueldos</button>
      </form>
      : <>
        {rows.length
          ? <div className="salary-account-columns">
            {salaryAccountAmounts.map(({ row, target, collected, balance, toCollect }) => {
              const account = row.cuentas_sueldo
              const holderName = account?.titulares_sueldo?.nombre || 'Titular'
              const pending = Math.max(target - collected - toCollect, 0)
              return <article className="salary-account-column" key={row.id}>
                <h3>{holderName}</h3>
                {account?.alias && <span className="salary-account-alias">{account.alias}</span>}
                {account?.cuil && <span className="salary-account-detail">CUIL {account.cuil}</span>}
                {account?.patron && <span className="salary-account-detail">Clave {account.patron}</span>}
                {account?.notas && <span className="salary-account-detail">{account.notas}</span>}
                <div className="salary-account-balance-summary">
                  <span>Meta <b>{money.format(target)}</b></span>
                  <span>Cobrado <b>{money.format(collected)}</b></span>
                  <span>Por cobrar <b>{money.format(toCollect)}</b></span>
                  <span>Pendiente <b>{money.format(pending)}</b></span>
                </div>
                <label className="salary-account-value">
                  <span className="salary-account-input"><b>$</b><input
                    key={`${row.id}-${balance}`}
                    type="text"
                    inputMode="decimal"
                    aria-label={`Monto por cobrar de ${holderName}`}
                    defaultValue={balance ? numberCompact.format(balance) : ''}
                    placeholder="0"
                    onBlur={event => saveValue(row, event)}
                  /></span>
                  <button type="button" className="salary-withdraw-button" aria-label={`Extraer sueldo de ${holderName}`} title="Extraer sueldo" disabled={balance <= 0 && collected <= 0} onClick={() => {
                    setWithdrawal(row)
                    setWithdrawalAmount('')
                  }}><Banknote size={16} /></button>
                </label>
              </article>
            })}
          </div>
          : <p className="salary-panel-empty">No hay cuentas sueldo activas. Crealas desde Configuración → Matriz de cuentas.</p>}
        <div className="salary-quincena-reset-wrap">
          <div className="salary-account-summary">
            <span>Meta <b>{money.format(salaryTarget)}</b></span>
            <span>Cobrado <b>{money.format(extractedTotal)}</b></span>
            <span>Por cobrar <b>{money.format(salaryToCollect)}</b></span>
            <span>Sobrante <b>{money.format(salarySurplus)}</b></span>
            <span>Pendiente <b>{money.format(salaryPending)}</b></span>
            <span className="salary-account-progress">{numberCompact.format(salaryProgress)}%</span>
          </div>
          <button type="button" className="secondary-button salary-quincena-reset" onClick={resetQuincena} disabled={resetting}>
            {resetting ? 'Reiniciando…' : 'Reiniciar quincena'}
          </button>
        </div>
      </>}
    {withdrawal && createPortal(<div className="salary-withdraw-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !withdrawing) setWithdrawal(null) }}>
      <form className="salary-withdraw-modal" role="dialog" aria-modal="true" aria-labelledby="salary-withdraw-title" onSubmit={submitWithdrawal}>
        <header><div><h2 id="salary-withdraw-title">Extraer sueldo</h2><p>{withdrawal.cuentas_sueldo?.titulares_sueldo?.nombre || 'Titular'} · Por cobrar {money.format(Number(withdrawal.valor || 0))}</p></div><button type="button" className="modal-close" aria-label="Cerrar" onClick={() => setWithdrawal(null)} disabled={withdrawing}><X size={17} /></button></header>
        <label><span>Monto a extraer</span><input autoFocus type="text" inputMode="text" value={withdrawalAmount} onChange={event => setWithdrawalAmount(event.target.value)} placeholder="0" disabled={withdrawing} /></label>
        <footer><button type="button" className="secondary-button" onClick={() => setWithdrawal(null)} disabled={withdrawing}>Cancelar</button><button type="submit" className="primary-button" disabled={withdrawing}>{withdrawing ? 'Procesando…' : 'Confirmar extracción'}</button></footer>
      </form>
    </div>, document.body)}
  </aside>
}

function getTaskDefinitionTitle(task) {
  if (task.tareas?.titulo) return task.tareas.titulo
  if (!task.es_sueldo) return task.titulo
  const suffix = ` - (${task.titular_sueldo_nombre || 'Sin titular asignado'})`
  return task.titulo.endsWith(suffix) ? task.titulo.slice(0, -suffix.length) : task.titulo
}

function TasksPanel({ shiftId, currentBoxId, shiftTypes, boxes, accounts, salaryAccounts, rows, canEdit, onSaved, setToast }) {
  const [title, setTitle] = useState('')
  const [alias, setAlias] = useState('')
  const [holder, setHolder] = useState('')
  const [transferAmount, setTransferAmount] = useState('')
  const [createShiftTypeIds, setCreateShiftTypeIds] = useState(null)
  const [isSavings, setIsSavings] = useState(false)
  const [isSalary, setIsSalary] = useState(false)
  const [directCharge, setDirectCharge] = useState(false)
  const [savingsHolderId, setSavingsHolderId] = useState('')
  const [savingsWalletId, setSavingsWalletId] = useState('')
  const [createFormOpen, setCreateFormOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [savingTaskId, setSavingTaskId] = useState(null)
  const [expandedTasks, setExpandedTasks] = useState({})
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [editDraft, setEditDraft] = useState({ title: '', alias: '', holder: '', transferAmount: '', isSavings: false, isSalary: false, directCharge: false, savingsHolderId: '', savingsWalletId: '', salaryAccountId: '', shiftTypeIds: null })
  const [openNotes, setOpenNotes] = useState({})
  const [amountDrafts, setAmountDrafts] = useState({})
  const [noteDrafts, setNoteDrafts] = useState({})
  const savingsAccounts = savingsAccountsFor(accounts)
  const savingsHolders = savingsHoldersFor(savingsAccounts)
  const salaryAccountOptions = (salaryAccounts || [])
    .map(account => ({
      id: account.id,
      holderName: account.titulares_sueldo?.nombre || `Cuenta ${account.id}`,
      active: Boolean(account.activa) && !account.titulares_sueldo?.is_off,
    }))
    .sort((a, b) => a.holderName.localeCompare(b.holderName, 'es', { numeric: true, sensitivity: 'base' }))
  const hasSavingsDestination = boxes.some(box => String(box.id) !== String(currentBoxId))
  const taskShiftTypes = shiftTypes.filter(type => String(type.caja_id) === String(currentBoxId))
  const allTaskShiftTypeIds = taskShiftTypes.map(type => String(type.id))
  const savingsWalletsFor = selectedHolderId => savingsAccounts.filter(account => savingsAccountHolderId(account) === String(selectedHolderId))
  const findSavingsAccount = (selectedHolderId, selectedWalletId) => savingsWalletsFor(selectedHolderId)
    .find(account => savingsAccountWalletId(account) === String(selectedWalletId))
  const findSavingsAccountById = accountId => savingsAccounts.find(account => String(account.cuentas?.id ?? '') === String(accountId ?? ''))
  const savingsAccountLabel = accountId => {
    const account = findSavingsAccountById(accountId)
    return account
      ? `${account.cuentas?.titulares?.nombre || 'Sin titular'} · ${account.cuentas?.billeteras?.nombre || 'Sin billetera'}`
      : 'Cuenta no disponible'
  }
  const renderShiftTypeScope = (selectedIds, onChange, disabled) => taskShiftTypes.length
    ? <fieldset className="task-shift-scope" disabled={disabled}>
      <legend>Crear en estos turnos</legend>
      <div>{taskShiftTypes.map(type => {
        const typeId = String(type.id)
        const selected = selectedIds == null || selectedIds.includes(typeId)
        const selectedCount = selectedIds == null ? allTaskShiftTypeIds.length : selectedIds.length
        return <label key={type.id}>
          <input
            type="checkbox"
            checked={selected}
            disabled={selected && selectedCount <= 1}
            onChange={event => {
              const currentIds = selectedIds == null ? allTaskShiftTypeIds : selectedIds
              const nextIds = event.target.checked
                ? [...new Set([...currentIds, typeId])]
                : currentIds.filter(id => id !== typeId)
              onChange(nextIds.length === allTaskShiftTypeIds.length ? null : nextIds)
            }}
          />
          <span>{type.nombre}</span>
        </label>
      })}</div>
      <small>Si queda pendiente, se heredará también a los demás turnos.</small>
    </fieldset>
    : <p className="task-shift-scope-empty">No hay turnos configurados; la tarea se aplicará a todos.</p>
  const previousShiftTasks = rows.filter(task => task.origen_tarea_x_turno_id != null)
  const currentTasks = rows.filter(task => task.origen_tarea_x_turno_id == null)
  const taskAmount = task => Number(task.monto ?? task.monto_a_transferir)
  const economicTasks = rows.filter(task => (task.monto != null || task.monto_a_transferir != null) && !task.ignorada && !task.eliminada)
  const economicTotal = economicTasks.reduce((sum, task) => sum + taskAmount(task), 0)
  const economicCompleted = economicTasks.reduce((sum, task) => (
    sum + (task.completada ? taskAmount(task) : 0)
  ), 0)

  const saveChanges = async (task, changes, message = 'Tarea actualizada') => {
    setSavingTaskId(task.id)
    try {
      await updateShiftTask(task.id, changes)
      setToast(message)
      await onSaved()
      return true
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la tarea')
      return false
    } finally {
      setSavingTaskId(null)
    }
  }

  const toggleTaskCompleted = task => {
    const hasAmountDraft = Object.prototype.hasOwnProperty.call(amountDrafts, task.id)
    const draftedAmount = hasAmountDraft && amountDrafts[task.id] !== ''
      ? Number(amountDrafts[task.id])
      : Number(task.monto_a_transferir || 0)
    if (!task.completada && task.es_sueldo && draftedAmount > 0 && !task.cuenta_sueldo_id) {
      setToast('Asigná una cuenta sueldo a este turno desde Configuración antes de completar la tarea')
      return
    }
    const changes = { completed: !task.completada }
    if (hasAmountDraft) {
      const rawAmount = amountDrafts[task.id]
      if (rawAmount === '') changes.amount = null
      else {
        const amount = Number(rawAmount)
        if (!Number.isFinite(amount) || amount < 0) {
          setToast('Ingresá un monto válido para la tarea')
          return
        }
        changes.amount = amount
      }
    }

    saveChanges(task, changes).then(saved => {
      if (!saved || !hasAmountDraft) return
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
    })
  }

  const createTask = async (event) => {
    event.preventDefault()
    if (!title.trim() || creating) return
    const selectedSavingsAccount = findSavingsAccount(savingsHolderId, savingsWalletId)
    if (isSavings && !selectedSavingsAccount) {
      setToast('Seleccioná un titular y una billetera de ahorro')
      return
    }
    if (isSavings && !hasSavingsDestination) {
      setToast('Se necesita otra caja para registrar el movimiento de ahorro')
      return
    }
    setCreating(true)
    try {
      const currentShiftTask = await createShiftTask(shiftId, {
        title,
        alias,
        holder,
        transferAmount,
        isSavings,
        isSalary,
        directCharge,
        savingsAccountId: selectedSavingsAccount?.cuentas?.id,
        shiftTypeIds: createShiftTypeIds,
      })
      setTitle('')
      setAlias('')
      setHolder('')
      setTransferAmount('')
      setCreateShiftTypeIds(null)
      setIsSavings(false)
      setIsSalary(false)
      setDirectCharge(false)
      setSavingsHolderId('')
      setSavingsWalletId('')
      setCreateFormOpen(false)
      setToast(currentShiftTask ? 'Tarea creada' : 'Tarea creada para los turnos seleccionados')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo crear la tarea')
    } finally {
      setCreating(false)
    }
  }

  const saveAmount = (task, event) => {
    const rawValue = event.currentTarget.value
    const amount = rawValue === '' ? null : Number(rawValue)
    if (amount !== null && !Number.isFinite(amount)) {
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
      setToast('Ingresá un monto válido para la tarea')
      return
    }
    if (amount === (task.monto == null ? null : Number(task.monto))) {
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
      return
    }
    const savedMessage = !task.completada
      ? 'Monto guardado'
      : task.es_ahorro
        ? 'Monto y movimiento de ahorro de la tarea actualizados'
        : 'Monto y gasto de la tarea actualizados'
    saveChanges(task, { amount }, savedMessage).then(() => {
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
    })
  }

  const toggleNote = (task) => {
    setOpenNotes(current => ({ ...current, [task.id]: !current[task.id] }))
    setNoteDrafts(current => ({ ...current, [task.id]: current[task.id] ?? task.notas ?? '' }))
  }

  const saveNote = async (task) => {
    const notes = noteDrafts[task.id] ?? ''
    if (notes.trim() === (task.notas || '')) {
      setOpenNotes(current => ({ ...current, [task.id]: false }))
      return
    }
    if (await saveChanges(task, { notes }, 'Nota guardada')) {
      setOpenNotes(current => ({ ...current, [task.id]: false }))
    }
  }

  const removeTask = async (task) => {
    if (!window.confirm(`¿Eliminar "${task.titulo}" de este turno y de los próximos? Los turnos anteriores se conservarán.`)) return
    setSavingTaskId(task.id)
    try {
      await deleteShiftTask(task.id)
      setToast('Tarea eliminada de este turno y de los próximos')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar la tarea')
    } finally {
      setSavingTaskId(null)
    }
  }

  const startEditingTask = (task) => {
    const savingsAccount = findSavingsAccountById(task.cuenta_ahorro_id)
    setExpandedTasks(current => ({ ...current, [task.id]: true }))
    setEditingTaskId(task.id)
    setEditDraft({
      title: getTaskDefinitionTitle(task),
      alias: task.alias || '',
      holder: task.titular || '',
      transferAmount: task.monto_a_transferir ?? '',
      isSavings: Boolean(task.es_ahorro),
      isSalary: Boolean(task.es_sueldo),
      directCharge: Boolean(task.cobro_directo),
      savingsHolderId: savingsAccount ? savingsAccountHolderId(savingsAccount) : '',
      savingsWalletId: savingsAccount ? savingsAccountWalletId(savingsAccount) : '',
      salaryAccountId: task.cuenta_sueldo_asignacion_manual ? String(task.cuenta_sueldo_id || '') : '',
      shiftTypeIds: Array.isArray(task.tareas?.tipos_turno_ids)
        ? task.tareas.tipos_turno_ids.map(String).filter(id => allTaskShiftTypeIds.includes(id))
        : null,
    })
  }

  const saveTaskDefinition = async (task, event) => {
    event.preventDefault()
    if (savingTaskId === task.id) return
    const selectedSavingsAccount = findSavingsAccount(editDraft.savingsHolderId, editDraft.savingsWalletId)
    if (editDraft.isSavings && !selectedSavingsAccount) {
      setToast('Seleccioná un titular y una billetera de ahorro')
      return
    }
    if (editDraft.isSavings && !hasSavingsDestination) {
      setToast('Se necesita otra caja para registrar el movimiento de ahorro')
      return
    }
    setSavingTaskId(task.id)
    try {
      await updateShiftTaskDefinition(task.id, {
        ...editDraft,
        savingsAccountId: selectedSavingsAccount?.cuentas?.id,
        salaryAccountId: editDraft.salaryAccountId || null,
        shiftTypeIds: editDraft.shiftTypeIds,
      })
      setEditingTaskId(null)
      setToast('Tarea actualizada')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo actualizar la tarea')
    } finally {
      setSavingTaskId(null)
    }
  }

  const cancelEditingTask = () => {
    setEditingTaskId(null)
    setEditDraft({ title: '', alias: '', holder: '', transferAmount: '', isSavings: false, isSalary: false, directCharge: false, savingsHolderId: '', savingsWalletId: '', salaryAccountId: '', shiftTypeIds: null })
  }

  const cancelCreateTask = () => {
    setTitle('')
    setAlias('')
    setHolder('')
    setTransferAmount('')
    setCreateShiftTypeIds(null)
    setIsSavings(false)
    setIsSalary(false)
    setDirectCharge(false)
    setSavingsHolderId('')
    setSavingsWalletId('')
    setCreateFormOpen(false)
  }

  return <aside className="dashboard-side-panel task-panel">
    <header className="dashboard-side-panel-header">
      <div><ListTodo size={16} /><strong>Tareas</strong>{economicTasks.length > 0 && <small className="task-economic-progress" aria-label={`${moneyWithCents.format(economicCompleted)} completado de ${moneyWithCents.format(economicTotal)}`} title="Monto completado / objetivo total"><span>Hecho</span><b>{moneyWithCents.format(economicCompleted)}</b><span>/</span>{moneyWithCents.format(economicTotal)}</small>}</div>
      {canEdit && <button type="button" className="icon-button" aria-label="Nueva tarea" title="Nueva tarea" aria-expanded={createFormOpen} disabled={creating || createFormOpen} onClick={() => setCreateFormOpen(true)}><Plus size={16} /></button>}
    </header>
    {canEdit && createFormOpen && <form id="task-add-form" className="task-add-form" onSubmit={createTask}>
      <input aria-label="Título de nueva tarea" placeholder="Título de la tarea" value={title} onChange={event => setTitle(event.target.value)} disabled={creating} autoFocus />
      <div className="task-kind-toggles">
        <label className="toggle-cell task-kind-toggle">
          <span className="task-kind-label">Tipo: {isSalary ? 'Sueldo + gasto' : isSavings ? 'Ahorro' : 'Gasto'}</span>
          <input
            type="checkbox"
            aria-label="La tarea genera un movimiento de ahorro"
            checked={isSavings}
            onChange={event => {
              const checked = event.target.checked
              setIsSavings(checked)
              if (checked) {
                setHolder('')
                setIsSalary(false)
                setDirectCharge(false)
              }
              else {
                setSavingsHolderId('')
                setSavingsWalletId('')
              }
            }}
            disabled={creating || (!isSavings && (!savingsAccounts.length || !hasSavingsDestination))}
            title={!hasSavingsDestination ? 'Se necesita otra caja para registrar el movimiento de ahorro' : !savingsAccounts.length ? 'No hay cuentas de ahorro disponibles' : undefined}
          />
          <span aria-hidden="true" />
        </label>
        <label className="toggle-cell task-kind-toggle task-salary-toggle">
          <span className="task-kind-label">Es tarea de sueldo</span>
          <input type="checkbox" checked={isSalary} onChange={event => {
            const checked = event.target.checked
            setIsSalary(checked)
            if (checked) {
              setIsSavings(false)
              setSavingsHolderId('')
              setSavingsWalletId('')
              setHolder('')
            } else {
              setDirectCharge(false)
            }
          }} disabled={creating} />
          <span aria-hidden="true" />
        </label>
        {isSalary && <label className="toggle-cell task-kind-toggle task-direct-charge-toggle">
          <span className="task-kind-label">Cobro directo</span>
          <input type="checkbox" checked={directCharge} onChange={event => setDirectCharge(event.target.checked)} disabled={creating} />
          <span aria-hidden="true" />
        </label>}
      </div>
      {renderShiftTypeScope(createShiftTypeIds, setCreateShiftTypeIds, creating)}
      <div className="task-add-details">
        <input aria-label="Alias de la tarea" placeholder="Alias (opcional)" value={alias} onChange={event => setAlias(event.target.value)} disabled={creating} />
        {isSavings
          ? <>
            <label><span>Titular *</span><select aria-label="Titular de ahorro de la tarea" value={savingsHolderId} onChange={event => { setSavingsHolderId(event.target.value); setSavingsWalletId('') }} disabled={creating || !savingsHolders.length} required>
              <option value="">Titular</option>
              {savingsHolders.map(([holderId, holderName]) => <option value={holderId} key={holderId}>{holderName}</option>)}
            </select></label>
            <label><span>Billetera *</span><select aria-label="Billetera de ahorro de la tarea" value={savingsWalletId} onChange={event => setSavingsWalletId(event.target.value)} disabled={creating || !savingsHolderId || !savingsWalletsFor(savingsHolderId).length} required>
              <option value="">Billetera</option>
              {savingsWalletsFor(savingsHolderId).map(account => <option value={savingsAccountWalletId(account)} key={account.id}>{account.cuentas?.billeteras?.nombre || 'Sin billetera'}</option>)}
            </select></label>
          </>
          : isSalary
            ? <span className="task-salary-assignment-hint">La cuenta sueldo se determina por la caja y el turno configurados.</span>
            : <input aria-label="Titular de la tarea" placeholder="Titular (opcional)" value={holder} onChange={event => setHolder(event.target.value)} disabled={creating} />}
        <label><span>Monto fijo (opcional)</span><input aria-label="Monto fijo de la tarea" type="number" min="0" step="0.01" placeholder="Opcional" value={transferAmount} onChange={event => setTransferAmount(event.target.value)} disabled={creating} /></label>
      </div>
      <div className="task-add-actions">
        <button type="button" className="secondary-button" onClick={cancelCreateTask} disabled={creating}>Cancelar</button>
        <button type="submit" className="close-button" disabled={creating || !title.trim()}>{creating ? 'Creando...' : 'Crear tarea'} <Check size={14} /></button>
      </div>
    </form>}
    <div className="task-list">
      {currentTasks.map(task => <article className={`task-row ${task.completada ? 'task-completed' : ''} ${task.ignorada ? 'task-ignored' : ''} ${expandedTasks[task.id] ? 'task-expanded' : ''} ${editingTaskId === task.id ? 'task-editing' : ''}`} key={task.id}>
        <div className="task-row-heading">
          <button type="button" className="task-collapse-toggle" aria-label={`${expandedTasks[task.id] ? 'Contraer' : 'Expandir'} tarea ${task.titulo}`} aria-expanded={Boolean(expandedTasks[task.id])} disabled={editingTaskId === task.id} onClick={() => setExpandedTasks(current => ({ ...current, [task.id]: !current[task.id] }))}><ChevronDown size={14} /><strong>{task.titulo}</strong></button>
          {canEdit && <div className="task-row-actions">
            <button type="button" className={`task-state-button task-complete-button ${task.completada ? 'selected' : ''}`} title={task.completada ? 'Marcar como pendiente' : 'Marcar como completada'} aria-label={task.completada ? `Marcar ${task.titulo} como pendiente` : `Marcar ${task.titulo} como completada`} disabled={savingTaskId === task.id || editingTaskId === task.id} onClick={() => toggleTaskCompleted(task)}><Check size={14} /></button>
            <button type="button" className={`task-state-button ${task.ignorada ? 'selected' : ''}`} title={task.ignorada ? 'Dejar de ignorar' : 'Ignorar tarea'} aria-label={task.ignorada ? `Dejar de ignorar ${task.titulo}` : `Ignorar ${task.titulo}`} disabled={savingTaskId === task.id || editingTaskId === task.id} onClick={() => saveChanges(task, { ignored: !task.ignorada })}><Eye size={14} /></button>
            {expandedTasks[task.id] && <>
              <button type="button" className="task-edit-button" title="Editar tarea" aria-label={`Editar ${task.titulo}`} disabled={savingTaskId === task.id || editingTaskId === task.id} onClick={() => startEditingTask(task)}><Pencil size={13} /></button>
              <button type="button" className="task-delete-button" title="Eliminar tarea" aria-label={`Eliminar ${task.titulo}`} disabled={savingTaskId === task.id || editingTaskId === task.id} onClick={() => removeTask(task)}><Trash2 size={13} /></button>
            </>}
          </div>}
        </div>
        {expandedTasks[task.id] && <>
          {editingTaskId === task.id
            ? <form className="task-add-form task-edit-form" onSubmit={event => saveTaskDefinition(task, event)}>
              <input aria-label="Título de tarea" value={editDraft.title} onChange={event => setEditDraft(current => ({ ...current, title: event.target.value }))} disabled={savingTaskId === task.id} />
              <div className="task-kind-toggles">
                <label className="toggle-cell task-kind-toggle">
                  <span className="task-kind-label">Tipo: {editDraft.isSalary ? 'Sueldo + gasto' : editDraft.isSavings ? 'Ahorro' : 'Gasto'}</span>
                  <input
                    type="checkbox"
                    aria-label="La tarea genera un movimiento de ahorro"
                    checked={editDraft.isSavings}
                    onChange={event => {
                      const checked = event.target.checked
                      setEditDraft(current => ({
                        ...current,
                        isSavings: checked,
                        isSalary: checked ? false : current.isSalary,
                        holder: checked ? '' : current.holder,
                        savingsHolderId: checked ? current.savingsHolderId : '',
                        savingsWalletId: checked ? current.savingsWalletId : '',
                        salaryAccountId: checked ? '' : current.salaryAccountId,
                        directCharge: checked ? false : current.directCharge,
                      }))
                    }}
                    disabled={savingTaskId === task.id || (!editDraft.isSavings && (!savingsAccounts.length || !hasSavingsDestination))}
                    title={!hasSavingsDestination ? 'Se necesita otra caja para registrar el movimiento de ahorro' : !savingsAccounts.length ? 'No hay cuentas de ahorro disponibles' : undefined}
                  />
                  <span aria-hidden="true" />
                </label>
                <label className="toggle-cell task-kind-toggle task-salary-toggle">
                  <span className="task-kind-label">Es tarea de sueldo</span>
                  <input type="checkbox" checked={editDraft.isSalary} onChange={event => {
                    const checked = event.target.checked
                    setEditDraft(current => ({
                      ...current,
                      isSalary: checked,
                      isSavings: checked ? false : current.isSavings,
                      directCharge: checked ? current.directCharge : false,
                      holder: checked ? '' : current.holder,
                      savingsHolderId: checked ? '' : current.savingsHolderId,
                      savingsWalletId: checked ? '' : current.savingsWalletId,
                      salaryAccountId: checked ? current.salaryAccountId : '',
                    }))
                  }} disabled={savingTaskId === task.id} />
                  <span aria-hidden="true" />
                </label>
                {editDraft.isSalary && <label className="toggle-cell task-kind-toggle task-direct-charge-toggle">
                  <span className="task-kind-label">Cobro directo</span>
                  <input type="checkbox" checked={editDraft.directCharge} onChange={event => setEditDraft(current => ({ ...current, directCharge: event.target.checked }))} disabled={savingTaskId === task.id} />
                  <span aria-hidden="true" />
                </label>}
              </div>
              {renderShiftTypeScope(editDraft.shiftTypeIds, shiftTypeIds => setEditDraft(current => ({ ...current, shiftTypeIds })), savingTaskId === task.id)}
              <div className="task-add-details">
                <input aria-label="Alias de tarea" placeholder="Alias (opcional)" value={editDraft.alias} onChange={event => setEditDraft(current => ({ ...current, alias: event.target.value }))} disabled={savingTaskId === task.id} />
                {editDraft.isSavings
                  ? <>
                    <label><span>Titular *</span><select aria-label="Titular de ahorro de la tarea" value={editDraft.savingsHolderId} onChange={event => setEditDraft(current => ({ ...current, savingsHolderId: event.target.value, savingsWalletId: '' }))} disabled={savingTaskId === task.id || !savingsHolders.length} required>
                      <option value="">Titular</option>
                      {savingsHolders.map(([holderId, holderName]) => <option value={holderId} key={holderId}>{holderName}</option>)}
                    </select></label>
                    <label><span>Billetera *</span><select aria-label="Billetera de ahorro de la tarea" value={editDraft.savingsWalletId} onChange={event => setEditDraft(current => ({ ...current, savingsWalletId: event.target.value }))} disabled={savingTaskId === task.id || !editDraft.savingsHolderId || !savingsWalletsFor(editDraft.savingsHolderId).length} required>
                      <option value="">Billetera</option>
                      {savingsWalletsFor(editDraft.savingsHolderId).map(account => <option value={savingsAccountWalletId(account)} key={account.id}>{account.cuentas?.billeteras?.nombre || 'Sin billetera'}</option>)}
                    </select></label>
                  </>
                  : editDraft.isSalary
                    ? <label><span>Cuenta sueldo</span><select
                      aria-label="Cuenta sueldo de la tarea"
                      value={editDraft.salaryAccountId}
                      onChange={event => setEditDraft(current => ({ ...current, salaryAccountId: event.target.value }))}
                      disabled={savingTaskId === task.id}
                    >
                      <option value="">Automática · {task.titular_sueldo_nombre || 'según caja y turno'}</option>
                      {salaryAccountOptions
                        .filter(account => account.active || String(account.id) === String(editDraft.salaryAccountId))
                        .map(account => <option value={account.id} key={account.id}>
                          {account.holderName}{account.active ? '' : ' (inactiva)'}
                        </option>)}
                    </select></label>
                    : <input aria-label="Titular de tarea" placeholder="Titular (opcional)" value={editDraft.holder} onChange={event => setEditDraft(current => ({ ...current, holder: event.target.value }))} disabled={savingTaskId === task.id} />}
                <label><span>Monto fijo (opcional)</span><input aria-label="Monto fijo de la tarea" type="number" min="0" step="0.01" placeholder="Opcional" value={editDraft.transferAmount} onChange={event => setEditDraft(current => ({ ...current, transferAmount: event.target.value }))} disabled={savingTaskId === task.id} /></label>
              </div>
              <div className="task-add-actions">
                <button type="button" className="secondary-button" onClick={cancelEditingTask} disabled={savingTaskId === task.id}>Cancelar</button>
                <button type="submit" className="close-button" disabled={savingTaskId === task.id || !editDraft.title.trim()}>{savingTaskId === task.id ? 'Guardando...' : 'Guardar cambios'} <Check size={14} /></button>
              </div>
            </form>
            : (task.alias || task.titular || task.es_ahorro || task.es_sueldo || task.monto_a_transferir != null) && <div className="task-definition-details">
              {task.alias && <span><b>Alias:</b> {task.alias}</span>}
              {task.es_ahorro
                ? <span><b>Ahorro:</b> {savingsAccountLabel(task.cuenta_ahorro_id)}</span>
                : task.es_sueldo
                  ? <span><b>Sueldo:</b> {task.titular_sueldo_nombre || 'Sin cuenta asignada'}; {task.cobro_directo ? 'cobro directo' : 'por cobrar'}; también genera un gasto</span>
                : task.titular && <span><b>Titular:</b> {task.titular}</span>}
              {task.monto_a_transferir != null && <span><b>Monto fijo:</b> {moneyWithCents.format(Number(task.monto_a_transferir))}</span>}
            </div>}
          <label className="task-amount-field"><span>Monto realizado (vacío usa el monto fijo)</span><input type="number" min="0" step="0.01" value={Object.prototype.hasOwnProperty.call(amountDrafts, task.id) ? amountDrafts[task.id] : task.monto ?? ''} placeholder="Opcional" aria-label={`Monto realizado de ${task.titulo}`} disabled={!canEdit || savingTaskId === task.id} onChange={event => setAmountDrafts(current => ({ ...current, [task.id]: event.target.value }))} onBlur={event => { if (!event.relatedTarget?.classList.contains('task-complete-button')) saveAmount(task, event) }} /></label>
          <div className="task-note-controls">
            <button type="button" className="task-note-toggle" aria-expanded={Boolean(openNotes[task.id])} onClick={() => toggleNote(task)}>{openNotes[task.id] ? 'Ocultar nota' : task.notas ? 'Ver nota' : 'Agregar nota'}</button>
          </div>
          {openNotes[task.id] && <div className="task-note-editor">
            <textarea aria-label={`Nota de ${task.titulo}`} value={noteDrafts[task.id] ?? ''} placeholder="Aclaración opcional" disabled={!canEdit || savingTaskId === task.id} onChange={event => setNoteDrafts(current => ({ ...current, [task.id]: event.target.value }))} />
            {canEdit && <button type="button" className="task-note-save" disabled={savingTaskId === task.id} onClick={() => saveNote(task)}><Check size={13} /> Guardar nota</button>}
          </div>}
        </>}
      </article>)}
      {!currentTasks.length && <p className="salary-panel-empty">{canEdit ? 'Todavía no hay tareas para este turno.' : 'Este turno no tiene tareas registradas.'}</p>}
    </div>
    <section className="previous-task-list">
      <strong>Tareas sin realizar en el turno anterior</strong>
      {previousShiftTasks.length
        ? <div className="previous-task-cards">{previousShiftTasks.map(task => {
          const expanded = Boolean(expandedTasks[task.id])
          return <article className={`task-row previous-task-card ${task.completada ? 'task-completed' : ''} ${task.ignorada ? 'task-ignored' : ''} ${expanded ? 'task-expanded' : ''}`} key={task.id}>
            <div className="task-row-heading">
              <button type="button" className="task-collapse-toggle" aria-label={`${expanded ? 'Contraer' : 'Expandir'} tarea ${task.titulo}`} aria-expanded={expanded} onClick={() => setExpandedTasks(current => ({ ...current, [task.id]: !current[task.id] }))}>
                <ChevronDown size={14} /><strong className="previous-task-title">{task.titulo}</strong>
              </button>
              {canEdit && <div className="task-row-actions">
                <button type="button" className={`task-state-button task-complete-button ${task.completada ? 'selected' : ''}`} title={task.completada ? 'Marcar como pendiente' : 'Marcar como completada'} aria-label={task.completada ? `Marcar ${task.titulo} como pendiente` : `Marcar ${task.titulo} como completada`} disabled={savingTaskId === task.id} onClick={() => toggleTaskCompleted(task)}><Check size={14} /></button>
                <button type="button" className={`task-state-button ${task.ignorada ? 'selected' : ''}`} title={task.ignorada ? 'Dejar de ignorar' : 'Ignorar tarea'} aria-label={task.ignorada ? `Dejar de ignorar ${task.titulo}` : `Ignorar ${task.titulo}`} disabled={savingTaskId === task.id} onClick={() => saveChanges(task, { ignored: !task.ignorada })}><Eye size={14} /></button>
              </div>}
            </div>
            {expanded && <>
              {(task.alias || task.titular || task.es_ahorro || task.es_sueldo || task.monto_a_transferir != null) && <div className="task-definition-details">
                {task.alias && <span><b>Alias:</b> {task.alias}</span>}
                {task.es_ahorro
                  ? <span><b>Ahorro:</b> {savingsAccountLabel(task.cuenta_ahorro_id)}</span>
                  : task.es_sueldo
                    ? <span><b>Sueldo:</b> {task.titular_sueldo_nombre || 'Sin cuenta asignada'}; tarea del turno anterior</span>
                    : task.titular && <span><b>Titular:</b> {task.titular}</span>}
                {task.monto_a_transferir != null && <span><b>Monto fijo:</b> {moneyWithCents.format(Number(task.monto_a_transferir))}</span>}
              </div>}
              <label className="task-amount-field"><span>Monto realizado (vacío usa el monto fijo)</span><input type="number" min="0" step="0.01" value={Object.prototype.hasOwnProperty.call(amountDrafts, task.id) ? amountDrafts[task.id] : task.monto ?? ''} placeholder="Opcional" aria-label={`Monto realizado de ${task.titulo}`} disabled={!canEdit || savingTaskId === task.id} onChange={event => setAmountDrafts(current => ({ ...current, [task.id]: event.target.value }))} onBlur={event => { if (!event.relatedTarget?.classList.contains('task-complete-button')) saveAmount(task, event) }} /></label>
              <div className="task-note-controls">
                <button type="button" className="task-note-toggle" aria-expanded={Boolean(openNotes[task.id])} onClick={() => toggleNote(task)}>{openNotes[task.id] ? 'Ocultar nota' : task.notas ? 'Ver nota' : 'Agregar nota'}</button>
              </div>
              {openNotes[task.id] && <div className="task-note-editor">
                <textarea aria-label={`Nota de ${task.titulo}`} value={noteDrafts[task.id] ?? ''} placeholder="Aclaración opcional" disabled={!canEdit || savingTaskId === task.id} onChange={event => setNoteDrafts(current => ({ ...current, [task.id]: event.target.value }))} />
                {canEdit && <button type="button" className="task-note-save" disabled={savingTaskId === task.id} onClick={() => saveNote(task)}><Check size={13} /> Guardar nota</button>}
              </div>}
            </>}
          </article>
        })}</div>
        : <small>Ninguna</small>}
    </section>
  </aside>
}

function Metric({ label, value, tone = '' }) { return <div className="metric"><small>{label}</small><strong className={tone}>{value}</strong></div> }
function Publicity({ rows, boxes, setToast }) {
  const [hoveredStepperButton, setHoveredStepperButton] = useState('')
  const [countDrafts, setCountDrafts] = useState({})
  const [distributionDrafts, setDistributionDrafts] = useState({})
  const saveTimers = useRef(new Map())
  const saveQueues = useRef(new Map())
  const enqueueSave = (row, update) => {
    const queueKey = String(row.id)
    const previous = saveQueues.current.get(queueKey) || Promise.resolve()
    const save = previous.then(update)
    let next
    next = save
      .catch(() => {})
      .then(() => {
        if (saveQueues.current.get(queueKey) === next) saveQueues.current.delete(queueKey)
      })
    saveQueues.current.set(queueKey, next)
    return save
  }
  useEffect(() => {
    setCountDrafts({})
    setDistributionDrafts({})
  }, [rows])
  useEffect(() => () => {
    for (const pending of saveTimers.current.values()) {
      clearTimeout(pending.timer)
      pending.flush()
    }
  }, [])
  const change = (row, key, update) => {
    const timerKey = `${row.id}:${key}`
    const previousPending = saveTimers.current.get(timerKey)
    if (previousPending) {
      clearTimeout(previousPending.timer)
      previousPending.resolve()
    }
    let resolvePending
    let rejectPending
    const pendingWrite = new Promise((resolve, reject) => {
      resolvePending = resolve
      rejectPending = reject
    })
    trackPendingDatabaseWrite(pendingWrite)
      .catch(error => setToast(error.message || 'No se pudo guardar publicidad'))
    const flush = () => {
      if (saveTimers.current.get(timerKey)?.flush !== flush) return
      saveTimers.current.delete(timerKey)
      enqueueSave(row, update).then(resolvePending, rejectPending)
    }
    const pending = { timer: setTimeout(flush, 450), flush, resolve: resolvePending }
    saveTimers.current.set(timerKey, pending)
  }
  const getCount = (row, field) => {
    const key = `${row.id}:${field}`
    return Number(countDrafts[key] ?? row[field] ?? 0) || 0
  }
  const getDistribution = (row, boxId) => {
    const key = `${row.id}:box:${boxId}`
    const saved = row.lineas_publicidad_x_caja?.find(item => Number(item.caja_id) === Number(boxId))?.num_derivado
    return Number(distributionDrafts[key] ?? saved ?? 0) || 0
  }
  const commitNumber = (row, key, rawValue, save) => {
    const value = Number(rawValue)
    if (!Number.isInteger(value) || value < 0) {
      setToast('Ingresá una cantidad entera igual o mayor a cero')
      const timerKey = `${row.id}:${key}`
      const pending = saveTimers.current.get(timerKey)
      if (pending) {
        clearTimeout(pending.timer)
        saveTimers.current.delete(timerKey)
        pending.resolve()
      }
      if (key.includes(':box:')) {
        setDistributionDrafts(current => { const next = { ...current }; delete next[key]; return next })
      } else {
        setCountDrafts(current => { const next = { ...current }; delete next[key]; return next })
      }
      return
    }
    change(row, key, () => save(value))
  }
  const summary = rows.map((row, index) => {
    const total = getCount(row, 'total_llegados')
    const derived = boxes.reduce((sum, box) => sum + getDistribution(row, box.id), 0)
    const label = `Publicidad ${String.fromCharCode(65 + index)}`
    return [
      label,
      `Efectividad: ${total ? Math.round((derived / total) * 100) : 0}%`,
      `Llegados: ${total}`,
      `Nuevos: ${getCount(row, 'nuevos')}`,
      `Repetidos: ${getCount(row, 'repetidos')}`,
      `S/Respuesta: ${total - getCount(row, 'nuevos') - getCount(row, 'repetidos')}`,
      `Derivados: ${derived}`,
      ...boxes.map(box => `${box.nombre}: ${getDistribution(row, box.id)}`),
    ].join('\n')
  }).join('\n\n')
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(`Conteo de publicidad\n\n${summary}`)
      setToast('Conteo de publicidad copiado')
    } catch (error) {
      setToast(error.message || 'No se pudo copiar el conteo de publicidad')
    }
  }
  const countFields = [
    ['Total LL', 'total_llegados'],
    ['Nuevos', 'nuevos'],
    ['Repetidos', 'repetidos'],
  ]
  return <section className="panel publicity">
    <PanelTitle icon={Megaphone} title="Publicidad" action={<button className="icon-button publicity-copy" type="button" title="Copiar conteo de publicidad" aria-label="Copiar conteo de publicidad" onClick={copySummary}><Copy size={15} /></button>} />
    <div className="publicity-rows">{rows.map((row, index) => {
      const total = getCount(row, 'total_llegados')
      const newCount = getCount(row, 'nuevos')
      const repeated = getCount(row, 'repetidos')
      const derived = boxes.reduce((sum, box) => sum + getDistribution(row, box.id), 0)
      const lineName = String.fromCharCode(65 + index)
      const stepper = (field, label, value) => {
        const key = `${row.id}:${field}`
        return <label key={field}><small>{label}</small><span className="publicity-stepper">
          <button type="button" className={hoveredStepperButton === `${key}:decrease` ? 'is-hovered' : ''} onMouseEnter={() => setHoveredStepperButton(`${key}:decrease`)} onMouseLeave={() => setHoveredStepperButton('')} title={`Disminuir ${label}`} aria-label={`Disminuir ${label} de ${lineName}`} onClick={() => {
            const next = Math.max(0, value - 1)
            setCountDrafts(current => ({ ...current, [key]: next }))
            change(row, key, () => updateAdvertisingLine(row.id, field, next))
          }}><ArrowLeft size={11} /></button>
          <input type="number" min="0" step="1" aria-label={`${label} de ${lineName}`} value={countDrafts[key] ?? value} onChange={event => setCountDrafts(current => ({ ...current, [key]: event.target.value }))} onBlur={event => commitNumber(row, key, event.currentTarget.value, next => updateAdvertisingLine(row.id, field, next))} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
          <button type="button" className={hoveredStepperButton === `${key}:increase` ? 'is-hovered' : ''} onMouseEnter={() => setHoveredStepperButton(`${key}:increase`)} onMouseLeave={() => setHoveredStepperButton('')} title={`Aumentar ${label}`} aria-label={`Aumentar ${label} de ${lineName}`} onClick={() => {
            const next = value + 1
            setCountDrafts(current => ({ ...current, [key]: next }))
            change(row, key, () => updateAdvertisingLine(row.id, field, next))
          }}><ArrowRight size={11} /></button>
        </span></label>
      }
      return <div className="publicity-row" key={row.id}>
        <strong><FileText size={13} /> {lineName}</strong>
        <div className="publicity-counts">
          {countFields.map(([label, field]) => stepper(field, label, getCount(row, field)))}
          <label><small>S/Resp</small><b>{total - newCount - repeated}</b></label>
        </div>
        <div className="publicity-total"><small>Total D</small><b>{derived}</b></div>
        <div className="publicity-distributions">{boxes.map(box => {
          const value = getDistribution(row, box.id)
          const key = `${row.id}:box:${box.id}`
          return <label key={box.id}><small>{box.nombre}</small><span className="publicity-stepper">
            <button type="button" className={hoveredStepperButton === `${key}:decrease` ? 'is-hovered' : ''} onMouseEnter={() => setHoveredStepperButton(`${key}:decrease`)} onMouseLeave={() => setHoveredStepperButton('')} title={`Disminuir derivados de ${box.nombre}`} aria-label={`Disminuir derivados de ${box.nombre} en ${lineName}`} onClick={() => {
              const next = Math.max(0, value - 1)
              setDistributionDrafts(current => ({ ...current, [key]: next }))
              change(row, key, () => updateAdvertisingDistribution(row.id, box.id, next))
            }}><ArrowLeft size={11} /></button>
            <input type="number" min="0" step="1" aria-label={`Derivados de ${box.nombre} en ${lineName}`} value={distributionDrafts[key] ?? value} onChange={event => setDistributionDrafts(current => ({ ...current, [key]: event.target.value }))} onBlur={event => commitNumber(row, key, event.currentTarget.value, next => updateAdvertisingDistribution(row.id, box.id, next))} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
            <button type="button" className={hoveredStepperButton === `${key}:increase` ? 'is-hovered' : ''} onMouseEnter={() => setHoveredStepperButton(`${key}:increase`)} onMouseLeave={() => setHoveredStepperButton('')} title={`Aumentar derivados de ${box.nombre}`} aria-label={`Aumentar derivados de ${box.nombre} en ${lineName}`} onClick={() => {
              const next = value + 1
              setDistributionDrafts(current => ({ ...current, [key]: next }))
              change(row, key, () => updateAdvertisingDistribution(row.id, box.id, next))
            }}><ArrowRight size={11} /></button>
          </span></label>
        })}</div>
        <strong className="publicity-rate"><Percent size={12} />{total ? Math.round((derived / total) * 100) : 0}%</strong>
      </div>
    })}</div>
  </section>
}
function bonusTypeOf(bonus) {
  if (bonus.recuperado) return 'recovered'
  if (bonus.es_publicidad) return 'publicity'
  return 'granted'
}

const bonusTypeLabels = { granted: 'Otorgado', recovered: 'Recuperado', publicity: 'Publicidad' }
const bonusPlatformDefaults = {
  1: { name: 'Ganamos', color: '#d2a7ff' },
  2: { name: 'MultiPanel', color: '#82b8ff' },
}

function bonusPlatformInfo(platformId, platforms, colors) {
  const platform = platforms.find(item => String(item.id) === String(platformId))
  const fallback = bonusPlatformDefaults[platformId]
  const name = platform?.nombre || fallback?.name || 'Plataforma'
  const configuredColor = colors.find(color => String(color.id) === String(platform?.color_id))?.hex
  return {
    name,
    initial: name.charAt(0).toUpperCase(),
    color: configuredColor || fallback?.color || '#858d8d',
  }
}

function BonusPlatformButton({ value, platforms, colors, onClick }) {
  const info = value ? bonusPlatformInfo(value, platforms, colors) : { name: 'Sin plataforma', initial: '–', color: '#858d8d' }
  return <button
    type="button"
    className={`bonus-origin-button${value ? '' : ' is-empty'}`}
    title={`Origen: ${info.name}. Cambiar plataforma`}
    aria-label={`Origen del bono: ${info.name}. Cambiar plataforma`}
    style={{ '--bonus-origin-color': info.color }}
    onClick={onClick}
  >{info.initial}</button>
}

function BonusOriginIndicator({ bonus, platforms, colors }) {
  const info = bonus.plataforma_origen
    ? bonusPlatformInfo(bonus.plataforma_origen, platforms, colors)
    : { name: 'Sin plataforma', color: '#858d8d' }
  return <i
    className="bonus-origin-indicator"
    role="img"
    title={info.name}
    aria-label={`Plataforma de origen: ${info.name}`}
    style={{ '--bonus-origin-color': info.color }}
  />
}

function BonusLoadLabel({ bonus, className = '' }) {
  const loadValue = Number(bonus.monto_carga)
  if (!Number.isFinite(loadValue) || loadValue === 0) return null
  return <small className={className}>{loadValue < 0 ? 'Retiro' : 'Carga'} {moneyWithCents.format(loadValue)}</small>
}

function bonusNetTotal(rows) {
  return rows.reduce((net, bonus) => {
    const amount = Number(bonus.valor || 0)
    const type = bonusTypeOf(bonus)
    return net + (type === 'recovered' ? -amount : amount)
  }, 0)
}

function BonusList({ shiftId, shift, rows, platforms, colors, onSaved, onCreated, setToast }) {
  const [mode, setMode] = useState('granted')
  const [value, setValue] = useState('')
  const [platformOrigin, setPlatformOrigin] = useState('')
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  const [optimisticRows, setOptimisticRows] = useState([])
  const pendingIdCounter = useRef(0)
  const [savingRecentId, setSavingRecentId] = useState(null)
  const [hiddenRecentIds, setHiddenRecentIds] = useState(() => new Set())
  const [historyOpen, setHistoryOpen] = useState(false)
  const displayRows = [...rows, ...optimisticRows.filter(optimistic => !rows.some(row => String(row.id) === String(optimistic.id)))]
    .sort((left, right) => new Date(right.fecha_hora_creacion) - new Date(left.fecha_hora_creacion))
  const activeRows = displayRows.filter(bonus => !hiddenRecentIds.has(bonus.id))
  const recentRows = isMobile ? activeRows.slice(0, 5) : activeRows
  const modeOrder = ['granted', 'recovered', 'publicity']
  const net = bonusNetTotal(activeRows)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 700px)')
    const update = () => setIsMobile(mediaQuery.matches)
    update()
    mediaQuery.addEventListener('change', update)
    return () => mediaQuery.removeEventListener('change', update)
  }, [])

  const cycleMode = () => setMode(current => modeOrder[(modeOrder.indexOf(current) + 1) % modeOrder.length])
  const cyclePlatformOrigin = () => setPlatformOrigin(current => {
    const order = ['', '1', '2']
    return order[(order.indexOf(current) + 1) % order.length]
  })
  const create = async (event) => {
    const key = event.key
    if (!['Enter', '+', '-'].includes(key)) return
    event.preventDefault()
    const amount = parseLocalizedAmount(value)
    if (!(amount > 0)) {
      setToast('Ingresá un monto válido')
      return
    }
    const type = key === '+' ? 'recovered' : key === '-' ? 'publicity' : mode
    const pendingId = `pending-${++pendingIdCounter.current}`
    const pendingBonus = {
      id: pendingId,
      valor: amount,
      recuperado: type === 'recovered',
      es_publicidad: type === 'publicity',
      plataforma_origen: platformOrigin ? Number(platformOrigin) : null,
      fecha_hora_creacion: new Date().toISOString(),
      pending: true,
    }
    setOptimisticRows(current => [pendingBonus, ...current])
    setValue('')
    try {
      const createdBonus = await createBonusLine(shiftId, { value: amount, type, platformOrigin, bonusId: rows[0]?.bono_id })
      setOptimisticRows(current => current.map(bonus => bonus.id === pendingId ? createdBonus : bonus))
      setMode('granted')
      setToast(`${bonusTypeLabels[type]} guardado`)
      onCreated(createdBonus)
    } catch (error) {
      setOptimisticRows(current => current.filter(bonus => bonus.id !== pendingId))
      setValue(current => current || value)
      setToast(error.message || 'No se pudo guardar el bono')
    }
  }

  const saveRecentAmount = async (event, bonus) => {
    if (event.type === 'keydown' && event.key !== 'Enter') return
    if (event.type === 'keydown') {
      event.preventDefault()
      event.currentTarget.blur()
      return
    }
    const input = event.currentTarget
    const amount = parseLocalizedAmount(input.value)
    if (amount == null || amount < 0) {
      setToast('Ingresá un monto válido')
      return
    }

    setSavingRecentId(bonus.id)
    try {
      if (amount === 0) {
        setHiddenRecentIds(current => new Set(current).add(bonus.id))
        await deleteBonusLine(bonus.id)
        setToast('Bono eliminado')
      } else {
        await updateBonusLine(bonus.id, { value: amount })
        input.value = moneyWithCents.format(amount)
        setToast('Bono actualizado')
      }
      onSaved()
    } catch (error) {
      if (amount === 0) {
        setHiddenRecentIds(current => {
          const next = new Set(current)
          next.delete(bonus.id)
          return next
        })
      }
      setToast(error.message || 'No se pudo guardar el bono')
    } finally {
      setSavingRecentId(null)
    }
  }

  return <section className="panel bonus-quick-panel">
    <div className="bonus-quick-controls">
      <label className={`bonus-quick-amount bonus-type-${mode}`}>
        <span>$</span>
        <input aria-label="Monto del bono" inputMode="decimal" value={value} placeholder={`Bonos netos: ${moneyWithCents.format(net)}`} onChange={(event) => setValue(event.target.value)} onKeyDown={create} />
      </label>
      <button type="button" className={`bonus-mode-button bonus-type-${mode}`} title={`Tipo: ${bonusTypeLabels[mode]}. Cambiar tipo`} aria-label={`Tipo de bono: ${bonusTypeLabels[mode]}`} onClick={cycleMode}><ArrowLeftRight size={14} /></button>
      <BonusPlatformButton value={platformOrigin} platforms={platforms} colors={colors} onClick={cyclePlatformOrigin} />
      <button type="button" className="icon-button bonus-placeholder-button" title="Agregar bono manual próximamente" aria-label="Agregar bono manual próximamente"><Plus size={14} /></button>
      <button type="button" className="icon-button history-view-trigger" title="Ver bonos del turno" aria-label="Ver bonos del turno" onClick={() => setHistoryOpen(true)}><Eye size={14} /></button>
    </div>
    <div className="bonus-recent-list">
      <small className="bonus-recent-heading">Últimos bonos</small>
      {recentRows.map(bonus => <div className={`bonus-recent-row bonus-type-${bonusTypeOf(bonus)}`} key={bonus.id}>
        <span>{bonusTypeLabels[bonusTypeOf(bonus)]}{bonus.pending && <small className="bonus-pending-status"> · Guardando…</small>}</span>
        <div className="bonus-recent-value">
          <BonusOriginIndicator bonus={bonus} platforms={platforms} colors={colors} />
          <time>{new Date(bonus.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
          <span aria-hidden="true">-</span>
          <input
            aria-label={`Monto de bono ${bonusTypeLabels[bonusTypeOf(bonus)]}`}
            defaultValue={moneyWithCents.format(bonus.valor)}
            inputMode="decimal"
            disabled={bonus.pending || savingRecentId === bonus.id}
            onFocus={event => { event.currentTarget.value = numberWithCents.format(bonus.valor); event.currentTarget.select() }}
            onBlur={event => saveRecentAmount(event, bonus)}
            onKeyDown={event => saveRecentAmount(event, bonus)}
          />
        </div>
      </div>)}
      {!recentRows.length && <span className="bonus-recent-empty">Sin bonos registrados</span>}
    </div>
    {historyOpen && <BonusHistoryModal bonuses={activeRows} shift={shift} platforms={platforms} colors={colors} onClose={() => setHistoryOpen(false)} onSaved={onSaved} onDeleted={id => setHiddenRecentIds(current => new Set(current).add(id))} setToast={setToast} editableAmounts />}
  </section>
}

function LiveStates({ boxId, setToast }) {
  const [catalog, setCatalog] = useState({ states: [], bonusTypes: [], bonusConditions: [], subplatforms: [] })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [sortBy, setSortBy] = useState('percentage')
  const [groupBy, setGroupBy] = useState('type')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [editingState, setEditingState] = useState(null)
  const [saving, setSaving] = useState(false)
  const catalogRequestId = useRef(0)

  const refresh = async () => {
    const requestId = ++catalogRequestId.current
    setLoading(true)
    setLoadError('')
    try {
      const loadedCatalog = await loadBonusCatalog(boxId)
      if (requestId === catalogRequestId.current) setCatalog(loadedCatalog)
    } catch (error) {
      if (requestId === catalogRequestId.current) setLoadError(error.message || 'No se pudo cargar el catálogo de estados')
    } finally {
      if (requestId === catalogRequestId.current) setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
    return () => { catalogRequestId.current += 1 }
  }, [boxId])

  const filteredStates = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('es')
    return catalog.states
      .filter(state => !typeFilter || String(state.tipo_estado_id) === typeFilter)
      .filter(state => {
        if (!normalizedSearch) return true
        const searchable = [
          state.nombre,
          state.tipos_estado?.nombre,
          ...(state.lineas_estado || []).flatMap(line => [
            line.porcentaje,
            line.condiciones_bono?.nombre,
            line.subplataformas?.nombre,
            line.subplataformas?.plataformas?.nombre,
          ]),
        ].join(' ').toLocaleLowerCase('es')
        return searchable.includes(normalizedSearch)
      })
      .sort((left, right) => {
        if (sortBy === 'name') return left.nombre.localeCompare(right.nombre, 'es')
        if (sortBy === 'type') return (left.tipos_estado?.nombre || '').localeCompare(right.tipos_estado?.nombre || '', 'es')
        const leftPercentage = Math.min(...(left.lineas_estado || []).map(line => Number(line.porcentaje)), Infinity)
        const rightPercentage = Math.min(...(right.lineas_estado || []).map(line => Number(line.porcentaje)), Infinity)
        return leftPercentage - rightPercentage || left.nombre.localeCompare(right.nombre, 'es')
      })
  }, [catalog.states, search, sortBy, typeFilter])

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', title: 'Estados', items: filteredStates }]
    const grouped = new Map()
    for (const state of filteredStates) {
      const typeName = state.tipos_estado?.nombre || 'Sin tipo'
      if (!grouped.has(typeName)) grouped.set(typeName, [])
      grouped.get(typeName).push(state)
    }
    return [...grouped.entries()].map(([title, items]) => ({ key: title, title, items }))
  }, [filteredStates, groupBy])

  const save = async (values) => {
    setSaving(true)
    try {
      if (editingState) {
        await updateState(editingState.id, values)
        setToast('Estado actualizado')
      } else {
        await createState({ ...values, boxId })
        setToast('Estado creado')
      }
      setEditingState(null)
      await refresh()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el estado')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (state) => {
    if (!window.confirm(`¿Eliminar el estado "${state.nombre}"? Esta acción no se puede deshacer.`)) return
    try {
      await deleteState(state.id, { image: state.imagen, imageMini: state.imagen_mini })
      setToast('Estado eliminado')
      await refresh()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar el estado')
    }
  }

  const download = async (state, imageUrl) => {
    try {
      const fileName = state.nombre.replace(/[\\/:*?"<>|]/g, '-') || 'estado'
      await downloadImageAsPng(imageUrl, fileName)
    } catch (error) {
      setToast(error.message || 'No se pudo descargar la imagen')
    }
  }

  return <section className="panel state-catalog">
    <header className="state-catalog-toolbar">
      <div className="state-catalog-title"><Gift size={17} /><div><h2>Estados</h2><span>{catalog.states.length} registros</span></div></div>
      <div className="state-catalog-controls">
        <label className="state-search"><Search size={14} /><input aria-label="Buscar estado" placeholder="Buscar estado, porcentaje o condición" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <button type="button" className={`icon-button state-filter-trigger ${filtersOpen ? 'selected' : ''}`} title="Filtros" aria-label="Filtros" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(value => !value)}><SlidersHorizontal size={15} /></button>
        <button type="button" className="icon-button state-add-button" title="Nuevo estado" aria-label="Nuevo estado" onClick={() => setEditingState(false)}><Plus size={17} /></button>
      </div>
    </header>

    {filtersOpen && <div className="state-filter-panel">
      <label><span>TIPO</span><select aria-label="Filtrar por tipo" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
        <option value="">Todos los tipos</option>
        {catalog.bonusTypes.map(type => <option value={String(type.id)} key={type.id}>{type.nombre}</option>)}
      </select></label>
      <label><span>ORDENAR POR</span><select aria-label="Ordenar estados" value={sortBy} onChange={event => setSortBy(event.target.value)}>
        <option value="percentage">Porcentaje</option><option value="name">Nombre</option><option value="type">Tipo de estado</option>
      </select></label>
      <label><span>AGRUPAR POR</span><select aria-label="Agrupar estados" value={groupBy} onChange={event => setGroupBy(event.target.value)}>
        <option value="type">Tipo de estado</option><option value="none">Sin agrupar</option>
      </select></label>
    </div>}

    {loadError ? <div className="empty-state"><strong>Error al cargar estados</strong><p>{loadError}</p><button type="button" className="secondary-button" onClick={refresh}>Reintentar</button></div>
      : loading ? <div className="empty-state">Cargando estados...</div>
        : filteredStates.length ? <div className="state-groups">{groups.map(group => <section className="state-group" key={group.key}>
          <header><h3>{group.title}</h3><span>{group.items.length} estados</span></header>
          <div className="state-card-grid">{group.items.map(state => {
            const image = getStoragePublicUrl(state.imagen_mini || state.imagen)
            const downloadImage = getStoragePublicUrl(state.imagen) || image
            const lines = [...(state.lineas_estado || [])].sort((left, right) => Number(left.porcentaje) - Number(right.porcentaje))
            return <article className="state-card" key={state.id}>
              {image ? <img className="state-card-image" src={image} alt={`Imagen de ${state.nombre}`} /> : <div className="state-card-image state-card-placeholder"><Gift size={30} /></div>}
              <div className="state-card-body">
                <h4>{state.nombre}</h4>
                <span className="state-card-type">{state.tipos_estado?.nombre || 'Sin tipo'}</span>
                <div className="state-card-lines">{lines.length ? lines.map(line => <p key={line.id}>
                  <strong>{numberCompact.format(Number(line.porcentaje))}%</strong>
                  <span>{line.condiciones_bono?.nombre || 'Sin condición'}</span>
                  {line.condiciones_bono?.plataforma && <small>{line.subplataformas?.nombre || line.subplataformas?.plataformas?.nombre || 'Plataforma'}</small>}
                </p>) : <small>Sin porcentajes configurados</small>}</div>
                <div className="state-card-actions">
                  <button type="button" className="icon-button" title="Editar estado" aria-label={`Editar ${state.nombre}`} onClick={() => setEditingState(state)}><Pencil size={14} /></button>
                  <button type="button" className="icon-button" title="Descargar imagen PNG" aria-label={`Descargar imagen PNG de ${state.nombre}`} disabled={!downloadImage} onClick={() => downloadImage && download(state, downloadImage)}><Download size={14} /></button>
                  <button type="button" className="delete-button" title="Eliminar estado" aria-label={`Eliminar ${state.nombre}`} onClick={() => remove(state)}><Trash2 size={14} /></button>
                </div>
              </div>
            </article>
          })}</div>
        </section>)}</div>
          : <div className="empty-state"><strong>{catalog.states.length ? 'No hay resultados' : 'Todavía no hay estados'}</strong><p>{catalog.states.length ? 'Probá cambiar la búsqueda o los filtros.' : 'Creá un estado para empezar a armar el catálogo.'}</p></div>}

    {editingState !== null && <StateFormModal
      state={editingState || null}
      bonusTypes={catalog.bonusTypes}
      bonusConditions={catalog.bonusConditions}
      subplatforms={catalog.subplatforms}
      saving={saving}
      onClose={() => !saving && setEditingState(null)}
      onSave={save}
      onImageError={message => setToast(message)}
    />}
  </section>
}

function StateFormModal({ state, bonusTypes, bonusConditions, subplatforms, saving, onClose, onSave, onImageError }) {
  const existingLines = [...(state?.lineas_estado || [])].sort((left, right) => Number(left.id) - Number(right.id))
  const [draft, setDraft] = useState(() => {
    const typeId = String(state?.tipo_estado_id || bonusTypes[0]?.id || '')
    const lineCount = Number(bonusTypes.find(type => String(type.id) === typeId)?.cantidad_porcentaje || 0)
    return {
      name: state?.nombre || '',
      typeId,
      imageFile: null,
      imageMiniFile: null,
      lines: Array.from({ length: lineCount }, (_, index) => {
        const line = existingLines[index]
        return {
          percentage: line ? String(line.porcentaje) : '',
          conditionId: String(line?.condicion_bono_id || line?.condiciones_bono?.id || bonusConditions[0]?.id || ''),
          subplatformId: String(line?.subplataforma_id || line?.subplataformas?.id || subplatforms[0]?.id || ''),
        }
      }),
    }
  })
  const [imagePreview, setImagePreview] = useState(state ? getStoragePublicUrl(state.imagen_mini || state.imagen) : '')
  const selectedType = bonusTypes.find(type => String(type.id) === draft.typeId)
  const lineCount = Number(selectedType?.cantidad_porcentaje || 0)
  const requiresSubplatform = draft.lines.some(line => bonusConditions.find(condition => String(condition.id) === line.conditionId)?.plataforma)

  useEffect(() => {
    if (draft.imageMiniFile) {
      const objectUrl = URL.createObjectURL(draft.imageMiniFile)
      setImagePreview(objectUrl)
      return () => URL.revokeObjectURL(objectUrl)
    }
    setImagePreview(state ? getStoragePublicUrl(state.imagen_mini || state.imagen) : '')
  }, [draft.imageMiniFile, state])

  const selectImage = async (file) => {
    if (!file) return
    try {
      const imagePayload = await createAppImagePayload(file)
      setDraft(current => ({ ...current, imageFile: imagePayload.original, imageMiniFile: imagePayload.imageMini }))
    } catch (error) {
      onImageError(error.message || 'No se pudo procesar la imagen')
    }
  }

  const setType = (typeId) => {
    const nextType = bonusTypes.find(type => String(type.id) === typeId)
    const count = Number(nextType?.cantidad_porcentaje || 0)
    setDraft(current => ({
      ...current,
      typeId,
      lines: Array.from({ length: count }, (_, index) => current.lines[index] || {
        percentage: '',
        conditionId: String(bonusConditions[0]?.id || ''),
        subplatformId: String(subplatforms[0]?.id || ''),
      }),
    }))
  }

  const submit = (event) => {
    event.preventDefault()
    if (!draft.name.trim()) return
    if (!draft.typeId) return
    if (draft.lines.length !== lineCount) return
    if (draft.lines.some(line => !line.conditionId || (bonusConditions.find(condition => String(condition.id) === line.conditionId)?.plataforma && !line.subplatformId))) return
    onSave({
      name: draft.name,
      typeId: draft.typeId,
      imageFile: draft.imageFile,
      imageMiniFile: draft.imageMiniFile,
      lines: draft.lines.map(line => ({
        percentage: line.percentage,
        conditionId: line.conditionId,
        subplatformId: bonusConditions.find(condition => String(condition.id) === line.conditionId)?.plataforma
          ? line.subplatformId
          : null,
      })),
    })
  }

  return <div className="modal-backdrop state-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <form className="modal state-form-modal" role="dialog" aria-modal="true" aria-label={state ? 'Editar estado' : 'Nuevo estado'} onSubmit={submit}>
      <header><div className="modal-icon"><Gift size={20} /></div><h2>{state ? 'Editar estado' : 'Nuevo estado'}</h2><button type="button" className="modal-close" title="Cerrar" aria-label="Cerrar" onClick={onClose}><X size={17} /></button></header>
      <div className="state-form-fields">
        <label className="state-image-picker"><span>Imagen</span>
          {imagePreview && <img src={imagePreview} alt="Vista previa del estado" />}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={event => selectImage(event.target.files?.[0])} />
        </label>
        <label><span>Nombre</span><input required maxLength="100" value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} autoFocus /></label>
        <label className="state-type-field"><span>Tipo de estado</span><select required disabled={!bonusTypes.length} value={draft.typeId} onChange={event => setType(event.target.value)}>
          {bonusTypes.map(type => <option value={String(type.id)} key={type.id}>{type.nombre}</option>)}
        </select></label>
        <div className="state-lines-editor">
          <span>Porcentajes y condiciones</span>
          {lineCount === 0 ? <p className="state-form-hint">Este tipo no requiere porcentajes.</p>
            : <div className="state-line-list">{draft.lines.map((line, index) => {
              const condition = bonusConditions.find(item => String(item.id) === line.conditionId)
              return <div className={`state-line-editor ${condition?.plataforma ? 'has-platform' : ''}`} key={`${draft.typeId}-${index}`}>
                <label><span className="state-line-label">Porcentaje {index + 1}</span><div className="state-percentage-input"><span>%</span><input type="number" min="0" max="100" step="0.01" required value={line.percentage} onChange={event => setDraft(current => ({ ...current, lines: current.lines.map((item, lineIndex) => lineIndex === index ? { ...item, percentage: event.target.value } : item) }))} /></div></label>
                <label><span className="state-line-label">Condición</span><select required disabled={!bonusConditions.length} value={line.conditionId} onChange={event => setDraft(current => ({ ...current, lines: current.lines.map((item, lineIndex) => lineIndex === index ? { ...item, conditionId: event.target.value, subplatformId: item.subplatformId || String(subplatforms[0]?.id || '') } : item) }))}>
                  {bonusConditions.map(item => <option value={String(item.id)} key={item.id}>{item.nombre}</option>)}
                </select></label>
                {condition?.plataforma && <label><span className="state-line-label">Plataforma</span><select required disabled={!subplatforms.length} value={line.subplatformId} onChange={event => setDraft(current => ({ ...current, lines: current.lines.map((item, lineIndex) => lineIndex === index ? { ...item, subplatformId: event.target.value } : item) }))}>
                  {subplatforms.map(item => <option value={String(item.id)} key={item.id}>{item.plataformas?.nombre ? `${item.plataformas.nombre} · ${item.nombre}` : item.nombre}</option>)}
                </select></label>}
              </div>
            })}</div>}
        </div>
        {lineCount > 0 && !bonusConditions.length && <p className="state-form-error">Agregá al menos una condición en Configuración → Estados.</p>}
        {requiresSubplatform && !subplatforms.length && <p className="state-form-error">La condición seleccionada requiere una subplataforma. Configurá una desde Control de fichas.</p>}
      </div>
      <footer><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button type="submit" className="primary-button" disabled={saving || !bonusTypes.length || (lineCount > 0 && !bonusConditions.length) || (requiresSubplatform && !subplatforms.length)}>{saving ? 'Guardando...' : 'Guardar'} <Check size={14} /></button></footer>
    </form>
  </div>
}

function bonusHistoryGroups(bonuses, shift) {
  const parseMinutes = (time) => {
    const [hours, minutes] = String(time || '').split(':').map(Number)
    return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null
  }
  const start = parseMinutes(shift?.dias_turno?.hora_inicio) ?? 0
  const end = parseMinutes(shift?.dias_turno?.hora_fin) ?? (start + 480) % 1440
  const duration = (end - start + 1440) % 1440 || 480
  const count = Math.max(1, Math.ceil(duration / 120))
  const formatTime = (minutes) => `${String(Math.floor((minutes % 1440) / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const groups = Array.from({ length: count }, (_, index) => ({
    label: `${formatTime(start + index * 120)} - ${formatTime(start + Math.min((index + 1) * 120, duration))}`,
    items: [],
  }))

  bonuses.forEach(bonus => {
    const created = new Date(bonus.fecha_hora_creacion)
    const minutes = created.getHours() * 60 + created.getMinutes()
    const elapsed = (minutes - start + 1440) % 1440
    const index = Math.min(count - 1, Math.floor(elapsed / 120))
    groups[index].items.push(bonus)
  })
  return groups
}

function BonusHistoryContent({ bonuses, shift, platforms = [], colors = [], onSaved, onDeleted, setToast, editableAmounts = false }) {
  const [editingNoteId, setEditingNoteId] = useState(null)
  const [noteDraft, setNoteDraft] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [amountDrafts, setAmountDrafts] = useState({})
  const groups = bonusHistoryGroups(bonuses, shift)

  const saveAmount = async (bonus, draft) => {
    if (draft === undefined) return
    const parsedAmount = parseLocalizedAmount(draft)
    const amount = parsedAmount == null ? null : Math.round(parsedAmount)
    if (amount == null || amount < 0) {
      setToast('Ingresá un monto válido, igual o mayor a cero')
      setAmountDrafts(current => ({ ...current, [bonus.id]: numberWithoutCents.format(bonus.valor) }))
      return
    }
    if (amount === Number(bonus.valor)) {
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[bonus.id]
        return next
      })
      return
    }
    setSavingId(bonus.id)
    try {
      await updateBonusLine(bonus.id, { value: amount })
      setAmountDrafts(current => {
        const next = { ...current }
        delete next[bonus.id]
        return next
      })
      setToast('Bono actualizado')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el monto del bono')
      setAmountDrafts(current => ({ ...current, [bonus.id]: numberWithCents.format(bonus.valor) }))
    } finally {
      setSavingId(null)
    }
  }

  const changeType = async (bonus) => {
    const order = ['granted', 'recovered', 'publicity']
    const type = order[(order.indexOf(bonusTypeOf(bonus)) + 1) % order.length]
    setSavingId(bonus.id)
    try {
      await updateBonusLine(bonus.id, { type })
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo cambiar el tipo del bono')
    } finally {
      setSavingId(null)
    }
  }

  const saveNote = async (bonus) => {
    setSavingId(bonus.id)
    try {
      await updateBonusLine(bonus.id, { notes: noteDraft })
      setEditingNoteId(null)
      setNoteDraft('')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la nota')
    } finally {
      setSavingId(null)
    }
  }

  const removeBonus = async (bonus) => {
    if (!window.confirm('¿Querés borrar este bono? Esta acción no se puede deshacer.')) return
    setSavingId(bonus.id)
    try {
      await deleteBonusLine(bonus.id)
      onDeleted?.(bonus.id)
      setToast('Bono eliminado')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo borrar el bono')
    } finally {
      setSavingId(null)
    }
  }

  return <div className="bonus-history-grid">
    {groups.map(group => <section className="bonus-history-group" key={group.label}>
      <h3>{group.label}</h3>
      {group.items.length ? group.items.map(bonus => {
        const type = bonusTypeOf(bonus)
        const time = new Date(bonus.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
        const hasNote = Boolean(bonus.notas?.trim())
        return <article className={`bonus-history-item bonus-type-${type}`} key={bonus.id}>
          <div className="bonus-history-main">
            <BonusOriginIndicator bonus={bonus} platforms={platforms} colors={colors} />
            <time>{time}</time>
            <button type="button" className={`bonus-mode-button bonus-type-${type}`} title={`Cambiar tipo de ${bonusTypeLabels[type]}`} aria-label={`Cambiar tipo de ${bonusTypeLabels[type]}`} onClick={() => changeType(bonus)} disabled={savingId === bonus.id}><ArrowLeftRight size={13} /></button>
            {editableAmounts
              ? <input
                className="bonus-history-amount"
                aria-label={`Monto ${bonusTypeLabels[type]}`}
                inputMode="numeric"
                value={amountDrafts[bonus.id] ?? numberWithoutCents.format(bonus.valor)}
                onChange={event => setAmountDrafts(current => ({ ...current, [bonus.id]: event.target.value }))}
                onFocus={event => event.currentTarget.select()}
                onBlur={event => saveAmount(bonus, event.currentTarget.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') {
                    const originalAmount = numberWithoutCents.format(bonus.valor)
                    event.currentTarget.value = originalAmount
                    setAmountDrafts(current => ({ ...current, [bonus.id]: originalAmount }))
                    event.currentTarget.blur()
                  }
                }}
                disabled={savingId === bonus.id}
              />
              : <b>{moneyWithCents.format(bonus.valor)}</b>}
            <button type="button" className={`icon-button${hasNote ? ' has-note' : ''}`} title={hasNote ? 'Ver/editar nota' : 'Agregar nota'} aria-label={hasNote ? 'Ver/editar nota' : 'Agregar nota'} onClick={() => { setEditingNoteId(bonus.id); setNoteDraft(bonus.notas || '') }} disabled={savingId === bonus.id}><FileText size={13} /></button>
            <button type="button" className="icon-button" title="Borrar bono" aria-label="Borrar bono" onClick={() => removeBonus(bonus)} disabled={savingId === bonus.id}><Trash2 size={13} /></button>
          </div>
          <BonusLoadLabel bonus={bonus} className="bonus-history-load" />
          {editingNoteId === bonus.id && <div className="bonus-note-editor"><textarea value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Nota del bono" /><button type="button" className="icon-button" title="Guardar nota" onClick={() => saveNote(bonus)} disabled={savingId === bonus.id}><Check size={13} /></button><button type="button" className="icon-button" title="Cancelar edición" onClick={() => setEditingNoteId(null)} disabled={savingId === bonus.id}><X size={13} /></button></div>}
        </article>
      }) : <p className="bonus-history-empty">Sin bonos</p>}
    </section>)}
  </div>
}

function BonusHistoryModal({ bonuses, shift, platforms = [], colors = [], onClose, onSaved, onDeleted, setToast, editableAmounts = false, showTotals = false }) {
  const counts = bonuses.reduce((result, bonus) => {
    result[bonusTypeOf(bonus)] += 1
    return result
  }, { granted: 0, recovered: 0, publicity: 0 })
  const totals = bonuses.reduce((result, bonus) => {
    const type = bonusTypeOf(bonus)
    result[type] += Number(bonus.valor || 0)
    return result
  }, { granted: 0, recovered: 0, publicity: 0 })
  const net = totals.granted - totals.recovered + totals.publicity
  return <PagePortal><div className="modal-backdrop bonus-history-backdrop" onClick={onClose}>
    <section className={`bonus-history-modal history-view-dialog ${editableAmounts ? 'bonus-history-modal-detailed' : ''}`} role="dialog" aria-modal="true" aria-label="Bonos del turno" onClick={(event) => event.stopPropagation()}>
      <header><div><h2>{editableAmounts ? 'Bonos' : 'Bonos del turno'}</h2><span>{editableAmounts ? `Bonos: ${counts.granted} Otorgados | ${counts.recovered} Recuperados | ${counts.publicity} Publicidad` : 'Revisá y editá los registros del turno'}</span></div><button type="button" className="modal-close" title="Cerrar" aria-label="Cerrar" onClick={onClose}><X size={17} /></button></header>
      <div className="bonus-history-scroll"><BonusHistoryContent bonuses={bonuses} shift={shift} platforms={platforms} colors={colors} onSaved={onSaved} onDeleted={onDeleted} setToast={setToast} editableAmounts={editableAmounts} /></div>
      <footer className={showTotals ? 'bonus-history-modal-footer' : ''}>
        {showTotals && <>
          <div><span>Otorgados</span><strong>{moneyWithCents.format(totals.granted)}</strong></div>
          <div><span>Recuperados</span><strong>{moneyWithCents.format(totals.recovered)}</strong></div>
          <div><span>Publicidad</span><strong>{moneyWithCents.format(totals.publicity)}</strong></div>
          <div><span>Neto</span><strong>{moneyWithCents.format(net)}</strong></div>
        </>}
        {!showTotals && <button type="button" className="primary-button" onClick={onClose}>Listo <Check size={14} /></button>}
      </footer>
    </section>
  </div></PagePortal>
}
function ChipSummary({ chips, setToast, onChipFinalSaved, onChipFinalPreview }) {
  const formatValue = (value) => value == null ? '' : Math.round(Number(value)).toLocaleString('es-AR')
  const parseValue = (value) => {
    const normalized = String(value).trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
    if (!normalized) return null
    const parsed = Number(normalized)
    return Number.isFinite(parsed) ? Math.round(parsed) : Number.NaN
  }
  const [draftValues, setDraftValues] = useState(() => Object.fromEntries(chips.map(chip => [chip.id, formatValue(chip.fichas_final)])))
  const [copyingChipId, setCopyingChipId] = useState(null)

  useEffect(() => {
    setDraftValues(Object.fromEntries(chips.map(chip => [chip.id, formatValue(chip.fichas_final)])))
  }, [chips])

  const saveFinal = async (chip, valueToSave = draftValues[chip.id] ?? formatValue(chip.fichas_final)) => {
    const rawValue = valueToSave
    const nextValue = parseValue(rawValue)
    if (rawValue.trim() && (!Number.isFinite(nextValue) || nextValue < 0)) {
      setToast('Ingresá un valor final válido, igual o mayor a cero')
      setDraftValues(current => ({ ...current, [chip.id]: formatValue(chip.fichas_final) }))
      onChipFinalPreview(chip.id, chip.fichas_final == null ? null : Number(chip.fichas_final))
      return
    }
    const savedValue = chip.fichas_final == null ? null : Number(chip.fichas_final)
    if (nextValue === savedValue) return
    setCopyingChipId(chip.id)
    try {
      await updateChipFinal(chip.id, nextValue)
      onChipFinalSaved(chip.id, nextValue)
      setToast('Ficha final guardada')
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la ficha final')
      setDraftValues(current => ({ ...current, [chip.id]: formatValue(chip.fichas_final) }))
      onChipFinalPreview(chip.id, chip.fichas_final == null ? null : Number(chip.fichas_final))
    } finally {
      setCopyingChipId(null)
    }
  }

  const pasteFinal = async chip => {
    if (!navigator.clipboard?.readText) {
      setToast('El navegador no permite leer el portapapeles')
      return
    }
    setCopyingChipId(chip.id)
    try {
      const clipboardValue = await navigator.clipboard.readText()
      const parsedValue = parseValue(clipboardValue)
      if (!clipboardValue.trim() || !Number.isFinite(parsedValue) || parsedValue < 0) {
        setToast('El portapapeles no contiene un monto válido')
        return
      }
      const formattedValue = formatValue(parsedValue)
      setDraftValues(current => ({ ...current, [chip.id]: formattedValue }))
      onChipFinalPreview(chip.id, parsedValue)
      await saveFinal(chip, formattedValue)
    } catch (error) {
      setToast(error.message || 'No se pudo leer el portapapeles')
    } finally {
      setCopyingChipId(null)
    }
  }

  return <section className="panel chip-summary">
    <PanelTitle icon={Boxes} title="Fichas finales" />
    {chips.length ? <div className="chip-final-list">{chips.map(chip => (
      <div className="chip-final-field" key={chip.id}>
        <span>Ficha Final ({chip.plataformas?.nombre || 'Plataforma'})</span>
        <div className="chip-final-control" style={{ '--chip-color': chip.colorHex || 'var(--accent-border)' }} onClick={event => {
          if (event.target.closest('button')) return
          event.currentTarget.querySelector('input')?.focus()
        }}>
          <div className="chip-final-value">
            <b>$</b>
            <input
              aria-label={`Ficha final ${chip.plataformas?.nombre || 'Plataforma'}`}
              inputMode="numeric"
              value={draftValues[chip.id] ?? formatValue(chip.fichas_final)}
              onFocus={(event) => {
                const ungroupedValue = event.currentTarget.value.replace(/\./g, '')
                setDraftValues(current => ({ ...current, [chip.id]: ungroupedValue }))
              }}
              onChange={(event) => {
                const value = event.target.value
                const parsed = parseValue(value)
                setDraftValues(current => ({ ...current, [chip.id]: parsed == null || !Number.isFinite(parsed) ? value : String(parsed) }))
                if (parsed == null || Number.isFinite(parsed)) onChipFinalPreview(chip.id, parsed)
              }}
              onBlur={(event) => {
                const parsed = parseValue(event.currentTarget.value)
                void saveFinal(chip)
                if (parsed != null && Number.isFinite(parsed) && parsed >= 0) {
                  setDraftValues(current => ({ ...current, [chip.id]: formatValue(parsed) }))
                }
              }}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
              placeholder="0"
            />
          </div>
          <button type="button" className="chip-final-paste" title="Pegar monto del portapapeles" aria-label={`Pegar monto del portapapeles en ${chip.plataformas?.nombre || 'plataforma'}`} onMouseDown={event => event.preventDefault()} onClick={() => pasteFinal(chip)} disabled={copyingChipId === chip.id}><Copy size={13} /></button>
        </div>
        {(() => {
          const parsedFinal = parseValue(draftValues[chip.id] ?? formatValue(chip.fichas_final))
          const finalValue = parsedFinal == null ? 0 : parsedFinal
          const difference = Number.isFinite(finalValue) ? Number(chip.fichas_inicial || 0) - finalValue : null
          const differenceTone = difference == null || difference === 0 ? 'neutral' : difference > 0 ? 'positive' : 'negative'
          return <small className={differenceTone}>{difference == null ? '—' : `$ ${difference.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</small>
        })()}
      </div>
    ))}</div> : <EmptyInline text="No hay fichas configuradas para este turno." />}
  </section>
}
function AccountMatrix({ accounts, holders, wallets, logisticsRows, boxes, activeTurns, currentBoxId, accentColor, isLightTheme, setToast, onSaved, onAccountValueDraft }) {
  const [flagOverrides, setFlagOverrides] = useState({})
  const [expandedAccountTypes, setExpandedAccountTypes] = useState(readStoredAccountSections)
  const [hoveredAccount, setHoveredAccount] = useState(null)
  const [credentialTooltipPosition, setCredentialTooltipPosition] = useState(null)
  const [logisticsUseTooltip, setLogisticsUseTooltip] = useState(null)
  const [sharedOwnerMenu, setSharedOwnerMenu] = useState(null)
  const credentialTooltipTimer = useRef(null)
  const credentialTooltipShowTimer = useRef(null)
  const logisticsUseByAccountId = new Map(
    logisticsRows.map(row => [String(row.cuenta_x_turno_id), latestLogisticsReset(row)]),
  )
  const accountTypeSections = [
    { key: 'deposit', label: 'Billeteras depósitos', matches: account => account.accountType?.es_deposito },
    { key: 'shared', label: 'Billeteras compartidas', matches: account => account.accountType?.es_compartido },
    { key: 'saving', label: 'Billeteras ahorro', matches: account => account.accountType?.ahorro },
  ].map(section => ({ ...section, accounts: accounts.filter(section.matches) }))
  const collapsibleAccountSections = accountTypeSections.filter(section => section.accounts.length)
  const allAccountSectionsExpanded = collapsibleAccountSections.length > 0
    && collapsibleAccountSections.every(section => expandedAccountTypes[section.key])
  const specialAccountIds = new Set(accountTypeSections.flatMap(section => section.accounts.map(account => account.cuenta_id)))
  const regularAccounts = accounts.filter(account => !specialAccountIds.has(account.cuenta_id))
  const columns = { '--wallet-count': wallets.length }
  const activeOwnerBoxes = [...new Map(
    activeTurns
      .map(turn => boxes.find(box => String(box.id) === String(turn.caja_id)))
      .filter(Boolean)
      .map(box => [String(box.id), box]),
  ).values()]
  const cashAccounts = accounts.filter(account => !account.accountType?.ahorro)
  const toggleAllAccountSections = () => setExpandedAccountTypes(current => {
    const expand = collapsibleAccountSections.some(section => !current[section.key])
    return collapsibleAccountSections.reduce((next, section) => ({ ...next, [section.key]: expand }), current)
  })

  useEffect(() => {
    try {
      globalThis.localStorage.setItem(ACCOUNT_SECTIONS_STORAGE_KEY, JSON.stringify(expandedAccountTypes))
    } catch (error) {
      console.error('No se pudo guardar el estado de las secciones de cuentas:', error)
    }
  }, [expandedAccountTypes])

  const showAccountCredentials = (account, anchor) => {
    if (credentialTooltipTimer.current) clearTimeout(credentialTooltipTimer.current)
    if (credentialTooltipShowTimer.current) clearTimeout(credentialTooltipShowTimer.current)
    credentialTooltipShowTimer.current = setTimeout(() => {
      const rect = anchor.getBoundingClientRect()
      const pageZoom = Number.parseFloat(window.getComputedStyle(document.documentElement).zoom) || 1
      const tooltipWidth = Math.min(288, (window.innerWidth - 16) / pageZoom)
      const left = Math.min(Math.max(8, rect.left / pageZoom), window.innerWidth - tooltipWidth - 8)
      const top = rect.bottom / pageZoom + 8
      setHoveredAccount(account)
      setCredentialTooltipPosition({
        left,
        top,
        maxHeight: Math.min(104, Math.max(36, (window.innerHeight - rect.bottom - 16) / pageZoom)),
      })
      credentialTooltipShowTimer.current = null
    }, 1000)
  }
  const scheduleHideAccountCredentials = () => {
    if (credentialTooltipShowTimer.current) {
      clearTimeout(credentialTooltipShowTimer.current)
      credentialTooltipShowTimer.current = null
    }
    if (credentialTooltipTimer.current) clearTimeout(credentialTooltipTimer.current)
    credentialTooltipTimer.current = setTimeout(() => {
      setHoveredAccount(null)
      setCredentialTooltipPosition(null)
      credentialTooltipTimer.current = null
    }, 250)
  }
  const keepAccountCredentialsVisible = () => {
    if (credentialTooltipTimer.current) clearTimeout(credentialTooltipTimer.current)
    credentialTooltipTimer.current = null
  }
  const showLogisticsUseTooltip = (event, label, tone) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const pageZoom = Number.parseFloat(window.getComputedStyle(document.documentElement).zoom) || 1
    const tooltipWidth = 205
    const left = Math.min(
      Math.max(8, rect.left / pageZoom),
      Math.max(8, window.innerWidth - tooltipWidth - 8),
    )
    setLogisticsUseTooltip({
      label,
      tone,
      position: { left, top: Math.max(8, rect.top / pageZoom - 8) },
    })
  }

  useEffect(() => () => {
    if (credentialTooltipTimer.current) clearTimeout(credentialTooltipTimer.current)
    if (credentialTooltipShowTimer.current) clearTimeout(credentialTooltipShowTimer.current)
  }, [])

  useEffect(() => {
    if (!sharedOwnerMenu) return undefined
    const closeOnOutsideClick = event => {
      if (event.target instanceof Element && !event.target.closest('.matrix-shared-owner-control, .matrix-shared-owner-menu')) {
        setSharedOwnerMenu(null)
      }
    }
    document.addEventListener('mousedown', closeOnOutsideClick)
    return () => document.removeEventListener('mousedown', closeOnOutsideClick)
  }, [sharedOwnerMenu])

  const saveAccount = async (account, event) => {
    const input = event.currentTarget
    const value = parseLocalizedAmount(input.value)
    if (value == null || value < 0) {
      input.value = account.savedAmount ? numberWithoutCents.format(account.savedAmount) : ''
      onAccountValueDraft(account.id, undefined)
      setToast('Ingresá un valor válido, igual o mayor a cero')
      return
    }
    input.value = value ? numberWithoutCents.format(value) : ''
    if (value === account.savedAmount) {
      onAccountValueDraft(account.id, undefined)
      return
    }
    try {
      await updateAccountValue(account.id, value)
      onSaved()
    } catch {
      onAccountValueDraft(account.id, undefined)
      input.value = account.savedAmount ? numberWithoutCents.format(account.savedAmount) : ''
      setToast('No se pudo guardar el valor de la cuenta')
    }
  }
  const saveFlag = (account, field, checked) => {
    const previousFlags = flagOverrides[account.id] || { cobros: Boolean(account.cobros), retiros: Boolean(account.retiros) }
    const nextFlags = { ...previousFlags, [field]: checked }
    setFlagOverrides(current => ({ ...current, [account.id]: nextFlags }))
    updateAccountFlags(account.id, field, checked).then(() => {
      void onSaved()
    }).catch(() => {
      setFlagOverrides(current => ({ ...current, [account.id]: previousFlags }))
      setToast(`No se pudo guardar ${field === 'cobros' ? 'cobros' : 'retiros'}`)
    })
  }
  const changeSharedAccountOwner = async (account, ownerBoxId) => {
    if (String(ownerBoxId) === String(account.sharedOwnerBoxId)) return
    try {
      await updateAccountValueOwner(account.id, ownerBoxId)
      onAccountValueDraft(account.id, undefined)
      onSaved()
      setToast(ownerBoxId == null
        ? 'Saldo sin caja asignada'
        : `Saldo asignado a ${boxes.find(box => String(box.id) === String(ownerBoxId))?.nombre || 'la caja seleccionada'}`)
    } catch (error) {
      setToast(error.message || 'No se pudo cambiar la caja del valor compartido')
    }
  }
  const toggleSharedOwnerMenu = (account, anchor) => {
    if (sharedOwnerMenu?.accountId === account.id) {
      setSharedOwnerMenu(null)
      return
    }
    const rect = anchor.getBoundingClientRect()
    const pageZoom = Number.parseFloat(window.getComputedStyle(document.documentElement).zoom) || 1
    const menuWidth = 150
    const left = Math.min(Math.max(8, rect.left / pageZoom), window.innerWidth - menuWidth - 8)
    setSharedOwnerMenu({
      accountId: account.id,
      position: { left, top: rect.bottom / pageZoom + 4 },
    })
  }
  const renderRows = (matrixAccounts, keyPrefix) => holders
    .filter(holder => matrixAccounts.some(account => account.holder === holder))
    .map(holder => {
      const holderAccounts = matrixAccounts.filter(account => account.holder === holder)
      const holderTotal = holderAccounts
        .filter(account => !account.accountType?.ahorro)
        .reduce((sum, account) => sum + account.amount, 0)
      const rowKey = `${keyPrefix}-${holder}`
      return <div className="matrix-row" key={rowKey}>
        <strong>{holder}</strong>
        {wallets.map(wallet => {
          const account = holderAccounts.find(item => item.wallet === wallet)
          if (!account) return <span className="matrix-account-empty" key={`${keyPrefix}-${holder}-${wallet}`} aria-hidden="true" />
          const flags = flagOverrides[account.id] || account
          const canCollect = Boolean(account.accountType?.cobros)
          const canWithdraw = Boolean(account.accountType?.retiros)
          const collecting = canCollect && flags.cobros
          const withdrawing = canWithdraw && flags.retiros
          const valueTone = collecting && withdrawing ? 'both-enabled' : collecting ? 'collecting' : withdrawing ? 'withdrawing' : ''
          const isCommonAccount = !account.accountType?.es_deposito
            && !account.accountType?.es_compartido
            && !account.accountType?.es_publicidad
            && !account.accountType?.ahorro
          const showWhiteValueBorder = isCommonAccount && !collecting && !withdrawing
          const ownerBox = boxes.find(box => String(box.id) === String(account.sharedOwnerBoxId))
          const isCrossBoxAccount = Boolean(account.accountType?.es_compartido || account.accountType?.es_deposito)
          const displayOwnerBoxId = activeOwnerBoxes.some(box => String(box.id) === String(account.sharedOwnerBoxId))
            ? account.sharedOwnerBoxId
            : currentBoxId
          const ownerColor = ownerBox?.colores?.hex || '#879598'
          const accountLabel = account.accountType?.es_deposito ? 'depósito' : 'compartido'
          const logisticsUseAt = logisticsUseByAccountId.get(String(account.id))
          const logisticsUseTone = dateTone(logisticsUseAt)
          const logisticsUseLabel = logisticsUseAt
            ? `Último uso · ${logisticsDateLabel(logisticsUseAt)}`
            : ''
          return <div
            className="matrix-account-cell"
            key={`${keyPrefix}-${holder}-${wallet}`}
            data-wallet={wallet}
          >
            <label
              className={`matrix-value ${valueTone} ${isCrossBoxAccount ? 'shared-owner-value' : ''} ${showWhiteValueBorder ? 'white-value-border' : ''}`}
              style={isCrossBoxAccount ? { '--shared-owner-color': ownerColor } : undefined}
              onMouseEnter={(event) => showAccountCredentials(account, event.currentTarget)}
              onMouseLeave={scheduleHideAccountCredentials}
              onFocus={(event) => showAccountCredentials(account, event.currentTarget)}
              onBlur={scheduleHideAccountCredentials}
            >
              <span>$</span>
              <input
                key={`${account.id}-${account.displayAmount}-${account.sharedOwnerBoxId}`}
                defaultValue={account.displayAmount ? numberWithoutCents.format(account.displayAmount) : ''}
                placeholder="-"
                onFocus={(event) => {
                  event.currentTarget.value = event.currentTarget.value.replace(/\./g, '')
                  event.currentTarget.select()
                }}
                onChange={(event) => {
                const value = parseLocalizedAmount(event.target.value)
                if (value !== null && value >= 0) onAccountValueDraft(account.id, value)
              }}
                onBlur={(event) => saveAccount(account, event)}
                aria-label={`Valor ${wallet}, ${holder}`}
              />
              {['today', 'yesterday'].includes(logisticsUseTone) && <span
                className={`matrix-logistics-use-mark ${logisticsUseTone}`}
                role="img"
                tabIndex={0}
                aria-label={`Uso reciente en logística: ${logisticsUseLabel}`}
                aria-describedby="matrix-logistics-use-tooltip"
              onMouseEnter={event => {
                event.stopPropagation()
                showLogisticsUseTooltip(event, logisticsUseLabel, logisticsUseTone)
              }}
                onMouseLeave={() => setLogisticsUseTooltip(null)}
              onFocus={event => {
                event.stopPropagation()
                showLogisticsUseTooltip(event, logisticsUseLabel, logisticsUseTone)
              }}
              onBlur={event => {
                event.stopPropagation()
                setLogisticsUseTooltip(null)
              }}
              />}
            </label>
            {(canCollect || canWithdraw) && <div className="matrix-account-flags">
              {canCollect && <label className="matrix-flag" title="Cobros">
                <input type="checkbox" aria-label={`Cobros ${wallet}, ${holder}`} checked={Boolean(flags.cobros)} onChange={(event) => saveFlag(account, 'cobros', event.target.checked)} />
              </label>}
              {canWithdraw && <label className="matrix-flag matrix-flag-withdrawals" title="Retiros">
                <input type="checkbox" aria-label={`Retiros ${wallet}, ${holder}`} checked={Boolean(flags.retiros)} onChange={(event) => saveFlag(account, 'retiros', event.target.checked)} />
              </label>}
            </div>}
            {isCrossBoxAccount && activeOwnerBoxes.length > 0 && <button
              type="button"
              className="matrix-shared-owner-control"
              aria-label={`Cambiar caja del saldo ${accountLabel} de ${wallet}, ${holder}`}
              aria-haspopup="menu"
              aria-expanded={sharedOwnerMenu?.accountId === account.id}
              title={account.sharedOwnerBoxId == null ? `Saldo ${accountLabel} sin caja asignada` : `Saldo imputado a ${ownerBox?.nombre || 'la caja seleccionada'}`}
              style={{ '--shared-owner-color': ownerColor }}
              onClick={event => toggleSharedOwnerMenu(account, event.currentTarget)}
            >
              <span />
            </button>}
          </div>
        })}
        <b>{moneyWithCents.format(holderTotal)}</b>
      </div>
    })

  const renderTotal = () => <div className="matrix-total">
    <span>Total billetera</span>
    {wallets.map(wallet => <b key={wallet}>{moneyWithCents.format(cashAccounts.filter(account => account.wallet === wallet).reduce((sum, account) => sum + account.amount, 0))}</b>)}
    <strong>{moneyWithCents.format(cashAccounts.reduce((sum, account) => sum + account.amount, 0))}</strong>
  </div>

  return <>
    <section className="panel account-panel" data-scroll-control="cash">
    <div className="matrix-scroll">
    <div className="matrix-content" style={columns}>
    {accounts.length ? <>
        <div className="matrix-row matrix-head">
          <strong className="matrix-box-heading"><WalletCards size={13} />Caja{collapsibleAccountSections.length > 0 && <button type="button" className="matrix-sections-toggle" title={allAccountSectionsExpanded ? 'Contraer billeteras' : 'Expandir billeteras'} aria-label={allAccountSectionsExpanded ? 'Contraer todas las billeteras' : 'Expandir todas las billeteras'} aria-expanded={allAccountSectionsExpanded} onClick={toggleAllAccountSections}>{allAccountSectionsExpanded ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />}</button>}</strong>
          {wallets.map(wallet => <span key={wallet}>{wallet}</span>)}
          <span>Total</span>
        </div>
        {renderRows(regularAccounts, 'regular')}
      {accountTypeSections.filter(section => section.accounts.length).map(section => {
        const expanded = Boolean(expandedAccountTypes[section.key])
        return <section className="account-type-section" key={section.key}>
          <button type="button" className="account-type-section-toggle" aria-expanded={expanded} onClick={() => setExpandedAccountTypes(current => ({ ...current, [section.key]: !current[section.key] }))}>
            <span>{section.label}</span>{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {expanded && renderRows(section.accounts, section.key)}
        </section>
      })}
      {renderTotal()}
    </> : <EmptyInline text="No hay cuentas vinculadas al turno abierto." />}
    </div>
    </div>
    </section>
    {hoveredAccount && credentialTooltipPosition && createPortal(
      <div
        className="account-credentials-tooltip"
        role="tooltip"
        data-theme={isLightTheme ? 'light' : 'dark'}
        style={{
          ...credentialTooltipPosition,
          '--accent': accentColor,
          '--accent-border': isLightTheme
            ? 'color-mix(in srgb, var(--accent) 42%, #ffffff)'
            : 'color-mix(in srgb, var(--accent) 38%, transparent)',
          '--text': isLightTheme ? '#1d2a26' : '#edf3f5',
        }}
        onMouseEnter={keepAccountCredentialsVisible}
        onMouseLeave={scheduleHideAccountCredentials}
      >
        {[
          ['ALIAS', hoveredAccount.cuentas?.alias],
          ['CUIL', hoveredAccount.cuentas?.cuil],
          ['CONTRASEÑA', hoveredAccount.cuentas?.patron],
        ].map(([label, value]) => (
          <div className="account-credentials-tooltip-row" key={label}>
            <strong>{label}</strong>
            <span>{value || '—'}</span>
          </div>
        ))}
      </div>,
      document.body,
    )}
    {logisticsUseTooltip && createPortal(
      <div
        id="matrix-logistics-use-tooltip"
        className="matrix-logistics-use-tooltip"
        role="tooltip"
        data-tone={logisticsUseTooltip.tone}
        style={logisticsUseTooltip.position}
      >
        {logisticsUseTooltip.label}
      </div>,
      document.body,
    )}
    {sharedOwnerMenu && createPortal(
      <div className="matrix-shared-owner-menu" role="menu" data-theme={isLightTheme ? 'light' : 'dark'} style={sharedOwnerMenu.position}>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={accounts.find(account => account.id === sharedOwnerMenu.accountId)?.sharedOwnerBoxId == null}
          className="matrix-shared-owner-unassigned"
          onClick={() => {
            const account = accounts.find(item => item.id === sharedOwnerMenu.accountId)
            setSharedOwnerMenu(null)
            if (account) changeSharedAccountOwner(account, null)
          }}
        >
          <span style={{ '--shared-owner-color': '#879598' }} />
          -
        </button>
        {activeOwnerBoxes.map(box => (
          <button
            type="button"
            role="menuitemradio"
            aria-checked={String(box.id) === String(accounts.find(account => account.id === sharedOwnerMenu.accountId)?.sharedOwnerBoxId)}
            key={box.id}
            onClick={() => {
              const account = accounts.find(item => item.id === sharedOwnerMenu.accountId)
              setSharedOwnerMenu(null)
              if (account) changeSharedAccountOwner(account, box.id)
            }}
          >
            <span style={{ '--shared-owner-color': box.colores?.hex || '#879598' }} />
            {box.nombre}
          </button>
        ))}
      </div>,
      document.body,
    )}
  </>
}
function LogisticsCard({ rows, accountTypes, setToast, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [walletToConfirm, setWalletToConfirm] = useState(null)
  const routeRows = [...rows]
    .filter(row => {
      if (row.is_off) return false
      const account = row.cuentas_x_turno?.cuentas
      const type = (accountTypes || []).find(item => String(item.id) === String(account?.tipo_cuenta_id))
      return Boolean(type?.cobros) && !type?.es_deposito && !type?.es_compartido && !type?.ahorro
    })
    .sort((left, right) => (Number(left.num_orden) || Number.MAX_SAFE_INTEGER) - (Number(right.num_orden) || Number.MAX_SAFE_INTEGER) || Number(left.id) - Number(right.id))
  const currentIndex = routeRows.findIndex(row => Boolean(row.cuentas_x_turno?.cobros))
  const currentRow = currentIndex >= 0 ? routeRows[currentIndex] : null
  const dateOrder = Number(currentRow?.num_orden) || 0
  const recommendedRow = currentRow
    ? routeRows
      .filter(row => row.id !== currentRow.id && !['today', 'yesterday'].includes(dateTone(row.ultimo_reinicio_cobros)))
      .sort((left, right) => {
        const leftDistance = Math.abs((Number(left.num_orden) || 0) - dateOrder)
        const rightDistance = Math.abs((Number(right.num_orden) || 0) - dateOrder)
        return leftDistance - rightDistance ||
          Number((Number(right.num_orden) || 0) > dateOrder) - Number((Number(left.num_orden) || 0) > dateOrder)
      })[0] || null
    : null
  const nearbyRows = currentIndex < 0
    ? (routeRows[0] ? [{ row: routeRows[0], label: 'INICIAR', key: 'start' }] : [])
    : [
    { row: routeRows[currentIndex - 2], label: '-2', key: 'previous-2' },
    { row: routeRows[currentIndex - 1], label: '-1', key: 'previous-1' },
    { row: currentRow, label: 'EN USO', key: 'current', current: true },
    { row: routeRows[currentIndex + 1], label: '+1', key: 'next-1' },
    recommendedRow && { row: recommendedRow, label: `${Number(recommendedRow.num_orden) >= dateOrder ? '+' : ''}${(Number(recommendedRow.num_orden) || 0) - dateOrder}`, key: 'recommended', recommended: true },
  ].filter(item => item?.row)

  const walletLabel = row => `${row.cuentas_x_turno?.cuentas?.titulares?.nombre || 'Sin titular'} · ${row.cuentas_x_turno?.cuentas?.billeteras?.nombre || 'Sin billetera'}`
  const selectWallet = targetRow => {
    if (saving || !targetRow || targetRow.id === currentRow?.id) return
    setWalletToConfirm(targetRow)
  }
  const confirmWalletSelection = async () => {
    const targetRow = walletToConfirm
    if (saving || !targetRow) return
    setSaving(true)
    try {
      const previouslySelected = routeRows.filter(row => row.cuentas_x_turno?.cobros && row.id !== targetRow.id)
      const now = new Date().toISOString()
      await Promise.all([
        ...previouslySelected.map(row => updateAccountFlags(row.cuentas_x_turno.id, 'cobros', false)),
        updateAccountFlags(targetRow.cuentas_x_turno.id, 'cobros', true),
        updateLogisticsLine(targetRow.id, {
          ultimo_reinicio_cobros: now,
          ultimo_reinicio_general: now,
        }),
      ])
      setToast('Billetera En uso actualizada')
      setWalletToConfirm(null)
    } catch (error) {
      setToast(error.message || 'No se pudo cambiar la billetera En uso')
    } finally {
      await onSaved()
      setSaving(false)
    }
  }

  return <section className="panel mini-card logistics-card">
    <PanelTitle icon={WalletCards} title="Logística" />
    {recommendedRow && <button type="button" className="logistics-recommendation" disabled={saving} onClick={() => selectWallet(recommendedRow)}>
      <span><Sparkles size={13} />BILLETERA RECOMENDADA</span>
      <strong>{walletLabel(recommendedRow)}</strong>
      <small>Reinicio más antiguo · {logisticsDateLabel(recommendedRow.ultimo_reinicio_cobros)}</small>
    </button>}
    <div className="logistics-route-heading">
      <strong><WalletCards size={13} />Próximas Billeteras</strong>
      <div className="logistics-route-actions">
        <button type="button" disabled={saving || currentIndex <= 0} onClick={() => selectWallet(routeRows[currentIndex - 1])}><ArrowLeft size={12} />Anterior</button>
        <button type="button" disabled={saving || currentIndex < 0 || currentIndex >= routeRows.length - 1} onClick={() => selectWallet(routeRows[currentIndex + 1])}>Próxima<ArrowRight size={12} /></button>
        <button type="button" className="recommended-action" disabled={saving || !recommendedRow} onClick={() => selectWallet(recommendedRow)}><Sparkles size={12} />Recomendada</button>
      </div>
    </div>
    {nearbyRows.length
      ? <div className="logistics-route-list">{nearbyRows.map(({ row, label, key, current, recommended }) => <button
        type="button"
        key={key}
        className={`logistics-route-item ${current ? 'current' : ''} ${recommended ? 'recommended' : ''}`}
        disabled={saving || current}
        onClick={() => selectWallet(row)}
      >
        <span>{label}</span>
        <strong>{walletLabel(row)}</strong>
        {recommended && <small>Recomendada</small>}
      </button>)}</div>
      : <EmptyInline text="No hay una billetera En uso en la ruta normal." />}
    {walletToConfirm && <div className="modal-backdrop logistics-confirm-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget && !saving) setWalletToConfirm(null)
    }}>
      <section className="modal logistics-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="logistics-confirm-title">
        <div className="modal-icon"><WalletCards size={19} /></div>
        <h2 id="logistics-confirm-title">Cambiar billetera en uso</h2>
        <p>¿Querés cambiar la billetera actual por la seleccionada?</p>
        <div className="logistics-confirm-route">
          <span>{currentRow ? walletLabel(currentRow) : 'Sin billetera actual'}</span>
          <ArrowRight size={14} aria-hidden="true" />
          <strong>{walletLabel(walletToConfirm)}</strong>
        </div>
        <div className="logistics-confirm-actions">
          <button type="button" className="secondary-button" onClick={() => setWalletToConfirm(null)} disabled={saving}>Cancelar</button>
          <button type="button" className="primary-button" onClick={confirmWalletSelection} disabled={saving}>{saving ? 'Guardando...' : 'Confirmar'} <Check size={14} /></button>
        </div>
      </section>
    </div>}
  </section>
}
function StatusCard({ boxId, setToast }) {
  const [catalog, setCatalog] = useState({ states: [], bonusTypes: [], bonusConditions: [], subplatforms: [] })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [sortBy, setSortBy] = useState('percentage')
  const [groupBy, setGroupBy] = useState('type')
  const [filtersOpen, setFiltersOpen] = useState(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError('')
    setCatalog({ states: [], bonusTypes: [], bonusConditions: [], subplatforms: [] })
    loadBonusCatalog(boxId).then(data => {
      if (active) setCatalog(data)
    }).catch(error => {
      if (active) setLoadError(error.message || 'No se pudieron cargar los estados')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [boxId])

  const filteredStates = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('es')
    return catalog.states
      .filter(state => !typeFilter || String(state.tipo_estado_id) === typeFilter)
      .filter(state => {
        if (!normalizedSearch) return true
        const searchable = [
          state.nombre,
          state.tipos_estado?.nombre,
          ...(state.lineas_estado || []).flatMap(line => [
            line.porcentaje,
            line.condiciones_bono?.nombre,
            line.subplataformas?.nombre,
            line.subplataformas?.plataformas?.nombre,
          ]),
        ].join(' ').toLocaleLowerCase('es')
        return searchable.includes(normalizedSearch)
      })
      .sort((left, right) => {
        if (sortBy === 'name') return left.nombre.localeCompare(right.nombre, 'es')
        if (sortBy === 'type') return (left.tipos_estado?.nombre || '').localeCompare(right.tipos_estado?.nombre || '', 'es')
        const leftPercentage = Math.min(...(left.lineas_estado || []).map(line => Number(line.porcentaje)), Infinity)
        const rightPercentage = Math.min(...(right.lineas_estado || []).map(line => Number(line.porcentaje)), Infinity)
        return leftPercentage - rightPercentage || left.nombre.localeCompare(right.nombre, 'es')
      })
  }, [catalog.states, search, sortBy, typeFilter])

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ key: 'all', title: 'Estados', items: filteredStates }]
    const grouped = new Map()
    for (const state of filteredStates) {
      const typeName = state.tipos_estado?.nombre || 'Sin tipo'
      if (!grouped.has(typeName)) grouped.set(typeName, [])
      grouped.get(typeName).push(state)
    }
    return [...grouped.entries()].map(([title, items]) => ({ key: title, title, items }))
  }, [filteredStates, groupBy])

  const downloadOriginal = async state => {
    const imageUrl = getStoragePublicUrl(state.imagen)
    if (!imageUrl) {
      setToast('Este estado no tiene una imagen original para descargar')
      return
    }
    try {
      const fileName = state.nombre.replace(/[\\/:*?"<>|]/g, '-') || 'estado'
      await downloadImageAsPng(imageUrl, fileName)
    } catch (error) {
      setToast(error.message || 'No se pudo descargar la imagen')
    }
  }

  return <section className="panel mini-card turn-state-card">
    <PanelTitle icon={Sparkles} title="Estados" action={<button type="button" className={`icon-button turn-state-filter-trigger ${filtersOpen ? 'selected' : ''}`} aria-label="Filtros de estados" title="Filtros" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(value => !value)}><SlidersHorizontal size={15} /></button>} />
    <label className="turn-state-search"><Search size={13} /><input aria-label="Buscar bono" placeholder="Buscar bono" value={search} onChange={event => setSearch(event.target.value)} /></label>
    {filtersOpen && <div className="turn-state-filter-panel">
      <label><span>TIPO</span><select aria-label="Filtrar estados por tipo" value={typeFilter} onChange={event => setTypeFilter(event.target.value)}>
        <option value="">Todos los tipos</option>
        {catalog.bonusTypes.map(type => <option value={String(type.id)} key={type.id}>{type.nombre}</option>)}
      </select></label>
      <label><span>ORDENAR POR</span><select aria-label="Ordenar estados" value={sortBy} onChange={event => setSortBy(event.target.value)}>
        <option value="percentage">Porcentaje</option><option value="name">Nombre</option><option value="type">Tipo de estado</option>
      </select></label>
      <label><span>AGRUPAR POR</span><select aria-label="Agrupar estados" value={groupBy} onChange={event => setGroupBy(event.target.value)}>
        <option value="type">Tipo de bono</option><option value="none">Sin agrupar</option>
      </select></label>
    </div>}
    {loadError ? <div className="turn-state-message"><strong>Error al cargar estados</strong><span>{loadError}</span></div>
      : loading ? <div className="turn-state-message">Cargando estados...</div>
        : filteredStates.length ? <div className="turn-state-scroll">{groups.map(group => <section className="turn-state-group" key={group.key}>
          <header><h3>{group.title}</h3><span>{group.items.length}</span></header>
          {group.items.map(state => {
            const image = getStoragePublicUrl(state.imagen_mini || state.imagen)
            const percentages = [...(state.lineas_estado || [])]
              .sort((left, right) => Number(left.porcentaje) - Number(right.porcentaje))
              .map(line => `${numberCompact.format(Number(line.porcentaje))}%`)
            return <article className="turn-state-row" key={state.id}>
              {image ? <img src={image} alt="" /> : <span className="turn-state-placeholder"><Gift size={15} /></span>}
              <div className="turn-state-info">
                <strong>{state.nombre}</strong>
                <span>{state.tipos_estado?.nombre || 'Sin tipo'}</span>
                <small>{percentages.join(' · ') || 'Sin porcentaje'}</small>
              </div>
              <button type="button" className="icon-button" title="Descargar imagen PNG" aria-label={`Descargar imagen PNG de ${state.nombre}`} disabled={!state.imagen} onClick={() => downloadOriginal(state)}><Download size={14} /></button>
            </article>
          })}
        </section>)}</div>
          : <div className="turn-state-message">{catalog.states.length ? 'No hay resultados' : 'Todavía no hay estados configurados.'}</div>}
  </section>
}
function UsersCard({ users, onCreate, onEdit }) {
  const [search, setSearch] = useState('')
  const matchingUsers = users.filter(user => [
    ...(user.nombres_usuario || []).map(item => item.nombre),
    ...(user.telefonos_usuario || []).map(item => item.numero),
    ...(user.titulares_usuario || []).map(item => item.nombre),
  ].join(' ').toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))

  return <section className="panel mini-card">
    <PanelTitle icon={Users} title="Usuarios" action={<button type="button" className="icon-button" title="Nuevo usuario" aria-label="Nuevo usuario" onClick={onCreate}><Plus size={15} /></button>} />
    <div className="search-line users-card-search"><Search size={14} /><input aria-label="Buscar usuario" placeholder="Buscar usuario" value={search} onChange={event => setSearch(event.target.value)} /></div>
    <div className="users-card-list">
      {matchingUsers.map(user => {
        const name = (user.nombres_usuario || []).map(item => item.nombre).filter(Boolean).join(' / ') || `Usuario #${user.id}`
        const holderNames = (user.titulares_usuario || []).map(holder => holder.nombre).filter(Boolean)
        const phoneNumbers = (user.telefonos_usuario || []).map(phone => phone.numero).filter(Boolean)
        const details = [holderNames.slice(0, 2).join(', '), phoneNumbers.slice(0, 2).join(', ')].filter(Boolean)
        return <article className={`users-card-row ${user.bloqueado ? 'blocked' : ''}`} key={user.id}>
          <span className="users-card-avatar"><UserRound size={14} /></span>
          <span className="users-card-info">
            <strong title={name}>{name}</strong>
            <small title={details.join(' · ') || (user.bloqueado ? 'Usuario bloqueado' : '')}>{details.join(' · ') || (user.bloqueado ? 'Usuario bloqueado' : 'Sin datos adicionales')}</small>
          </span>
          {user.bloqueado && <span className="users-card-blocked">Bloqueado</span>}
          <button type="button" className="users-card-chevron" title={`Editar ${name}`} aria-label={`Editar ${name}`} onClick={() => onEdit(user)}><ChevronRight size={14} aria-hidden="true" /></button>
        </article>
      })}
      {!matchingUsers.length && <p className="users-card-empty">{users.length ? 'No se encontraron usuarios.' : 'No hay usuarios registrados.'}</p>}
    </div>
  </section>
}
function MovementCard({ title, kind, shiftId, options = [], icon: Icon, amount, rows, onSaved, setToast }) {
  const [value, setValue] = useState('')
  const [detail, setDetail] = useState('')
  const [notes, setNotes] = useState('')
  const [typeId, setTypeId] = useState(options[0]?.id || '')
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const add = async () => {
    const parsedAmount = parseLocalizedAmount(value)
    if (!(parsedAmount > 0)) { setToast('Ingresá un monto válido'); return }
    setSaving(true)
    try {
      if (kind === 'expenses') await createExpense(shiftId, { typeId, value: parsedAmount, notes })
      else await createTip(shiftId, { value: parsedAmount, user: detail, notes })
      setValue('')
      setDetail('')
      setNotes('')
      setToast(`${title} guardado`)
      onSaved()
    } catch (error) {
      setToast(error.message || `No se pudo guardar ${title.toLowerCase()}`)
    } finally {
      setSaving(false)
    }
  }
  return <section className={`panel operation-card movement-card movement-card-${kind}`}>
    <PanelTitle icon={Icon} title={title} action={<div className="operation-panel-actions"><small>{rows.length} registros</small><button className="icon-button history-view-trigger" type="button" title={`Ver ${title.toLowerCase()}`} aria-label={`Ver ${title.toLowerCase()}`} onClick={() => setHistoryOpen(true)}><Eye size={15} /></button></div>} />
    <form className="operation-form" onSubmit={(event) => { event.preventDefault(); add() }}>
      {kind === 'expenses'
        ? <select aria-label="Tipo de gasto" value={typeId} onChange={(event) => setTypeId(event.target.value)} disabled={saving || !options.length}>
          {options.map(option => <option value={option.id} key={option.id}>{option.nombre}</option>)}
        </select>
        : <input aria-label="Usuario" placeholder="Usuario" value={detail} onChange={(event) => setDetail(event.target.value)} disabled={saving} />}
      <input aria-label="Monto" inputMode="decimal" placeholder="$ Monto" value={value} onChange={event => { if (!event.target.value.includes('-')) setValue(event.target.value) }} onKeyDown={event => { if (event.key === '-') event.preventDefault() }} disabled={saving} />
      <input aria-label="Notas" placeholder="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} disabled={saving} />
      <button className="operation-submit" type="submit" title={`Agregar ${title.toLowerCase()}`} aria-label={`Agregar ${title.toLowerCase()}`} disabled={saving}><Send size={14} /></button>
    </form>
    <small className="section-kicker">{kind === 'expenses' ? 'Últimos gastos' : 'Últimas propinas'}</small>
    {rows.slice(0, 10).map(row => <div className="movement-row" key={row.id}>
      <span>{kind === 'tips'
        ? [row.usuario_texto, row.notas].filter(Boolean).join(' · ') || 'Propina'
        : [row.tipos_gasto?.nombre, row.notas].filter(Boolean).join(' · ') || 'Gasto'}</span>
      <b>{money.format(row.monto)}</b>
    </div>)}
    {!rows.length && <EmptyInline text="No hay movimientos registrados." />}
    <footer className="operation-total">Total <strong>{money.format(amount)}</strong></footer>
    {historyOpen && (kind === 'expenses'
      ? <ExpenseHistoryModal rows={rows} options={options} onClose={() => setHistoryOpen(false)} onSaved={onSaved} setToast={setToast} />
      : <OperationHistoryModal
        title="Propinas del turno"
        items={rows.map(row => ({ id: row.id, createdAt: row.fecha_hora_creacion, label: row.usuario_texto || 'Propina', detail: row.usuario_texto || '', notes: row.notas || '', amount: row.monto }))}
        onSaveItem={(item, draft, amount) => updateTipLine(item.id, { user: draft.detail, value: amount, notes: draft.notes })}
        onDeleteItem={item => deleteTipLine(item.id)}
        onSaved={onSaved}
        setToast={setToast}
        onClose={() => setHistoryOpen(false)}
      />)}
  </section>
}

function ExpenseHistoryModal({ rows, options, onClose, onSaved, setToast }) {
  const createDrafts = () => Object.fromEntries(rows.map(row => [row.id, {
    typeId: String(row.tipo_gasto_id),
    amount: numberWithCents.format(row.monto),
    notes: row.notas || '',
  }]))
  const [drafts, setDrafts] = useState(createDrafts)
  const [savingId, setSavingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const savedDrafts = useRef(createDrafts())

  const changeDraft = (id, field, value) => {
    setDrafts(current => ({ ...current, [id]: { ...current[id], [field]: value } }))
  }

  const saveAll = async () => {
    const pending = rows.flatMap(row => {
      const draft = drafts[row.id]
      const saved = savedDrafts.current[row.id]
      if (!draft || (saved && saved.typeId === draft.typeId && saved.amount === draft.amount && saved.notes === draft.notes)) return []
      const amount = parseLocalizedAmount(draft.amount)
      return [{ row, draft, amount }]
    })
    const invalidAmount = pending.find(item => item.amount == null || item.amount < 0)
    if (invalidAmount) {
      setToast('Ingresá un monto válido')
      return
    }
    if (!pending.length) {
      onClose()
      return
    }

    setSaving(true)
    try {
      const results = await Promise.allSettled(pending.map(({ row, draft, amount }) => updateExpenseLine(row.id, { typeId: draft.typeId, value: amount, notes: draft.notes })))
      const successfulUpdates = []
      results.forEach((result, index) => {
        if (result.status !== 'fulfilled') return
        const { row, draft, amount } = pending[index]
        const savedDraft = { ...draft, amount: numberWithCents.format(amount) }
        savedDrafts.current[row.id] = savedDraft
        successfulUpdates.push([row.id, savedDraft])
      })
      if (successfulUpdates.length) {
        setDrafts(current => {
          const next = { ...current }
          successfulUpdates.forEach(([id, draft]) => { next[id] = draft })
          return next
        })
        onSaved()
      }
      const failedUpdate = results.find(result => result.status === 'rejected')
      if (failedUpdate) {
        setToast(failedUpdate.reason?.message || 'No se pudieron guardar todos los gastos')
        return
      }
      setToast('Gastos guardados')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const removeRow = async (row) => {
    if (!window.confirm('¿Querés borrar este gasto? Esta acción no se puede deshacer.')) return
    setSavingId(row.id)
    try {
      await deleteExpenseLine(row.id)
      setToast('Gasto eliminado')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar el gasto')
    } finally {
      setSavingId(null)
    }
  }

  return <PagePortal><div className="modal-backdrop expense-history-backdrop" onClick={() => !saving && !savingId && onClose()}>
    <section className="bonus-history-modal expense-history-modal history-view-dialog" role="dialog" aria-modal="true" aria-label="Gastos del turno" onClick={event => event.stopPropagation()}>
      <header>
        <div><h2><FileText size={16} /> Gastos del turno</h2><span>Editá los datos completos de cada movimiento.</span></div>
        <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={onClose} disabled={saving || Boolean(savingId)}><X size={17} /></button>
      </header>
      <div className="expense-history-scroll">
        {rows.length ? rows.map(row => {
          const draft = drafts[row.id] || { typeId: String(row.tipo_gasto_id), amount: numberWithCents.format(row.monto), notes: row.notas || '' }
          return <div className="expense-history-row" key={row.id}>
            <time>{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
            <select aria-label="Tipo de gasto" value={draft.typeId} onChange={event => changeDraft(row.id, 'typeId', event.target.value)} disabled={saving || savingId === row.id}>
              {options.map(option => <option value={option.id} key={option.id}>{option.nombre}</option>)}
            </select>
            <input aria-label="Monto del gasto" inputMode="decimal" value={draft.amount} onChange={event => { if (!event.target.value.includes('-')) changeDraft(row.id, 'amount', event.target.value) }} onKeyDown={event => { if (event.key === '-') event.preventDefault() }} disabled={saving || savingId === row.id} />
            <input aria-label="Notas del gasto" placeholder="Notas" value={draft.notes} onChange={event => changeDraft(row.id, 'notes', event.target.value)} disabled={saving || savingId === row.id} />
            <button className="delete-button" type="button" title="Eliminar gasto" aria-label="Eliminar gasto" onClick={() => removeRow(row)} disabled={saving || savingId === row.id}><Trash2 size={14} /></button>
          </div>
        }) : <EmptyInline text="Todavía no hay gastos registrados." />}
      </div>
      <footer><button className="close-button" type="button" onClick={saveAll} disabled={saving || Boolean(savingId)}>{saving ? 'Guardando...' : 'Listo'} <Check size={15} /></button></footer>
    </section>
  </div></PagePortal>
}

function OperationHistoryModal({ title, items, onClose, onSaveItem, onDeleteItem, onSaved, setToast, detailOptions = null, detailLabel = 'Usuario', allowNegativeAmounts = false }) {
  const createDrafts = () => Object.fromEntries(items.map(item => [item.id, {
    detail: item.detail || '',
    detailId: item.detailId == null ? '' : String(item.detailId),
    amount: numberWithCents.format(item.amount),
    notes: item.notes || '',
  }]))
  const [drafts, setDrafts] = useState(createDrafts)
  const [saving, setSaving] = useState(false)
  const [savingId, setSavingId] = useState(null)
  const savedDrafts = useRef(createDrafts())
  const editable = Boolean(onSaveItem)

  const changeDraft = (id, field, value) => {
    setDrafts(current => ({ ...current, [id]: { ...current[id], [field]: value } }))
  }

  const saveAll = async () => {
    const pending = items.flatMap(item => {
      const draft = drafts[item.id]
      const saved = savedDrafts.current[item.id]
      if (!draft || (saved && saved.detail === draft.detail && saved.detailId === draft.detailId && saved.amount === draft.amount && saved.notes === draft.notes)) return []
      return [{ item, draft, amount: parseLocalizedAmount(draft.amount) }]
    })
    if (pending.some(entry => entry.amount == null || (!allowNegativeAmounts && entry.amount < 0))) {
      setToast(allowNegativeAmounts ? 'Ingresá un monto válido' : 'Ingresá un monto válido, igual o mayor a cero')
      return
    }
    if (detailOptions && pending.some(entry => !entry.draft.detailId)) {
      setToast('Seleccioná una cuenta')
      return
    }
    if (!pending.length) {
      onClose()
      return
    }

    setSaving(true)
    try {
      const results = await Promise.allSettled(pending.map(({ item, draft, amount }) => onSaveItem(item, draft, amount)))
      const savedEntries = []
      results.forEach((result, index) => {
        if (result.status !== 'fulfilled') return
        const { item, draft, amount } = pending[index]
        const savedDraft = { ...draft, amount: numberWithCents.format(amount) }
        savedDrafts.current[item.id] = savedDraft
        savedEntries.push([item.id, savedDraft])
      })
      if (savedEntries.length) {
        setDrafts(current => {
          const next = { ...current }
          savedEntries.forEach(([id, draft]) => { next[id] = draft })
          return next
        })
        onSaved?.()
      }
      const failedResult = results.find(result => result.status === 'rejected')
      if (failedResult) {
        setToast(failedResult.reason?.message || 'No se pudieron guardar todos los cambios')
        return
      }
      setToast('Cambios guardados')
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const removeItem = async item => {
    if (!onDeleteItem || !window.confirm('¿Querés borrar este registro? Esta acción no se puede deshacer.')) return
    setSavingId(item.id)
    try {
      await onDeleteItem(item)
      setToast('Registro eliminado')
      onSaved?.()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar el registro')
    } finally {
      setSavingId(null)
    }
  }

  return <PagePortal><div className="modal-backdrop operation-history-backdrop" onClick={() => !saving && !savingId && onClose()}>
    <section className="bonus-history-modal operation-history-modal history-view-dialog" role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}>
      <header>
        <div><h2><Eye size={16} /> {title}</h2><span>{items.length} registros</span></div>
        <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={onClose} disabled={saving || Boolean(savingId)}><X size={17} /></button>
      </header>
      <div className="operation-history-scroll">
        {items.length ? items.map(item => {
          const draft = drafts[item.id] || { detail: item.detail || '', detailId: item.detailId == null ? '' : String(item.detailId), amount: numberWithCents.format(item.amount), notes: item.notes || '' }
          return <div className={`operation-history-row ${editable ? 'editable' : ''}`} key={item.id}>
          <time>{item.createdAt ? new Date(item.createdAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '—'}</time>
          {editable ? <>
            {detailOptions
              ? <select aria-label={detailLabel} value={draft.detailId} onChange={event => changeDraft(item.id, 'detailId', event.target.value)} disabled={saving || savingId === item.id}>
                <option value="">Seleccionar cuenta</option>
                {detailOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
              : <input aria-label={detailLabel} placeholder={detailLabel} value={draft.detail} onChange={event => changeDraft(item.id, 'detail', event.target.value)} disabled={saving || savingId === item.id} />}
            <input aria-label="Monto" inputMode={allowNegativeAmounts ? 'text' : 'decimal'} value={draft.amount} onChange={event => { if (allowNegativeAmounts || !event.target.value.includes('-')) changeDraft(item.id, 'amount', event.target.value) }} onKeyDown={event => { if (!allowNegativeAmounts && event.key === '-') event.preventDefault() }} disabled={saving || savingId === item.id} />
            <input aria-label="Notas" placeholder="Notas" value={draft.notes} onChange={event => changeDraft(item.id, 'notes', event.target.value)} disabled={saving || savingId === item.id} />
            <button className="delete-button" type="button" title="Eliminar registro" aria-label="Eliminar registro" onClick={() => removeItem(item)} disabled={saving || savingId === item.id}><Trash2 size={14} /></button>
          </> : <>
            <span>{[item.label, item.notes].filter(Boolean).join(' · ')}</span>
            <b>{money.format(item.amount)}</b>
          </>}
          </div>
        }) : <EmptyInline text="Todavía no hay registros." />}
      </div>
      <footer><button className="close-button" type="button" onClick={editable ? saveAll : onClose} disabled={saving || Boolean(savingId)}>{saving ? 'Guardando...' : 'Listo'} <Check size={15} /></button></footer>
    </section>
  </div></PagePortal>
}

function BonusOperationCard({ shiftId, shift, rows, platforms, colors, onSaved, onCreated, setToast }) {
  const [value, setValue] = useState('')
  const [type, setType] = useState('granted')
  const [platformOrigin, setPlatformOrigin] = useState('')
  const [optimisticRows, setOptimisticRows] = useState([])
  const pendingIdCounter = useRef(0)
  const [savingRecentId, setSavingRecentId] = useState(null)
  const [hiddenRecentIds, setHiddenRecentIds] = useState(() => new Set())
  const [historyOpen, setHistoryOpen] = useState(false)
  const [entryOpen, setEntryOpen] = useState(false)
  const [entryNotes, setEntryNotes] = useState('')
  const [entrySaving, setEntrySaving] = useState(false)
  const displayRows = [...rows, ...optimisticRows.filter(optimistic => !rows.some(row => String(row.id) === String(optimistic.id)))]
    .sort((left, right) => new Date(right.fecha_hora_creacion) - new Date(left.fecha_hora_creacion))
  const activeRows = displayRows.filter(row => !hiddenRecentIds.has(row.id))
  const grantedCount = activeRows.filter(row => bonusTypeOf(row) === 'granted').length
  const recoveredCount = activeRows.filter(row => bonusTypeOf(row) === 'recovered').length
  const publicityCount = activeRows.filter(row => bonusTypeOf(row) === 'publicity').length
  const bonusTotals = activeRows.reduce((totals, row) => {
    totals[bonusTypeOf(row)] += Number(row.valor || 0)
    return totals
  }, { granted: 0, recovered: 0, publicity: 0 })
  const cycleType = () => setType(current => {
    const order = ['granted', 'recovered', 'publicity']
    return order[(order.indexOf(current) + 1) % order.length]
  })
  const cyclePlatformOrigin = () => setPlatformOrigin(current => {
    const order = ['', '1', '2']
    return order[(order.indexOf(current) + 1) % order.length]
  })
  const add = async event => {
    if (!['Enter', '+', '-'].includes(event.key)) return
    event.preventDefault()
    const amount = parseLocalizedAmount(value)
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    const submittedType = event.key === '+' ? 'recovered' : event.key === '-' ? 'publicity' : type
    const pendingId = `pending-${++pendingIdCounter.current}`
    const pendingBonus = {
      id: pendingId,
      valor: amount,
      recuperado: submittedType === 'recovered',
      es_publicidad: submittedType === 'publicity',
      plataforma_origen: platformOrigin ? Number(platformOrigin) : null,
      fecha_hora_creacion: new Date().toISOString(),
      pending: true,
    }
    setOptimisticRows(current => [pendingBonus, ...current])
    setValue('')
    try {
      const createdBonus = await createBonusLine(shiftId, { value: amount, type: submittedType, platformOrigin, bonusId: rows[0]?.bono_id })
      setOptimisticRows(current => current.map(bonus => bonus.id === pendingId ? createdBonus : bonus))
      setType('granted')
      setToast(`${bonusTypeLabels[submittedType]} guardado`)
      onCreated(createdBonus)
    } catch (error) {
      setOptimisticRows(current => current.filter(bonus => bonus.id !== pendingId))
      setValue(current => current || value)
      setToast(error.message || 'No se pudo guardar el bono')
    }
  }
  const saveManualEntry = async () => {
    const amount = parseLocalizedAmount(value)
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    setEntrySaving(true)
    try {
      const createdBonus = await createBonusLine(shiftId, {
        value: amount,
        type,
        platformOrigin,
        notes: entryNotes,
        bonusId: rows[0]?.bono_id,
      })
      setValue('')
      setEntryNotes('')
      setEntryOpen(false)
      setType('granted')
      setToast(`${bonusTypeLabels[type]} guardado`)
      onCreated(createdBonus)
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el bono')
    } finally {
      setEntrySaving(false)
    }
  }
  const saveRecentAmount = async (event, bonus) => {
    if (event.type === 'keydown' && event.key !== 'Enter') return
    if (event.type === 'keydown') {
      event.preventDefault()
      event.currentTarget.blur()
      return
    }
    const input = event.currentTarget
    const amount = parseLocalizedAmount(input.value)
    if (amount == null || amount < 0) {
      setToast('Ingresá un monto válido')
      return
    }
    setSavingRecentId(bonus.id)
    try {
      if (amount === 0) {
        setHiddenRecentIds(current => new Set(current).add(bonus.id))
        await deleteBonusLine(bonus.id)
        setToast('Bono eliminado')
      } else {
        await updateBonusLine(bonus.id, { value: amount })
        input.value = moneyWithCents.format(amount)
        setToast('Bono actualizado')
      }
      onSaved()
    } catch (error) {
      if (amount === 0) {
        setHiddenRecentIds(current => {
          const next = new Set(current)
          next.delete(bonus.id)
          return next
        })
      }
      setToast(error.message || 'No se pudo guardar el monto del bono')
    } finally {
      setSavingRecentId(null)
    }
  }
  return <section className="panel operation-card operation-bonus-card">
    <PanelTitle icon={Gift} title="Bonos" meta={`Bonos: ${grantedCount} Otorgados | ${recoveredCount} Recuperados | ${publicityCount} Publicidad`} action={<div className="operation-panel-actions">
      <button className="icon-button bonus-placeholder-button" type="button" title="Agregar bono manual" aria-label="Agregar bono manual" onClick={() => setEntryOpen(true)}><Plus size={15} /></button>
      <button className="icon-button history-view-trigger" type="button" title="Ver bonos del turno" aria-label="Ver bonos del turno" onClick={() => setHistoryOpen(true)}><Eye size={15} /></button>
    </div>} />
    <div className={`bonus-inline-entry bonus-type-${type}`}>
      <label><span>$</span><input aria-label="Monto del bono" inputMode="decimal" placeholder={`Insertar Bono ${bonusTypeLabels[type]}`} value={value} onChange={event => setValue(event.target.value)} onKeyDown={add} /></label>
      <button className={`bonus-mode-button bonus-type-${type}`} type="button" title={`Tipo: ${bonusTypeLabels[type]}. Cambiar tipo`} aria-label={`Tipo de bono: ${bonusTypeLabels[type]}`} onClick={cycleType}><ArrowLeftRight size={14} /></button>
      <BonusPlatformButton value={platformOrigin} platforms={platforms} colors={colors} onClick={cyclePlatformOrigin} />
    </div>
    <div className="operation-recent-list">
      <small>Últimos bonos</small>
      {displayRows.filter(row => !hiddenRecentIds.has(row.id)).map(row => <div className={`operation-recent-row bonus-type-${bonusTypeOf(row)}`} key={row.id}>
        <span>{bonusTypeLabels[bonusTypeOf(row)]}{row.pending && <small className="bonus-pending-status"> · Guardando…</small>}</span>
        <BonusOriginIndicator bonus={row} platforms={platforms} colors={colors} />
        <time>{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
        <b className="operation-bonus-amount"><input
          aria-label={`Monto de bono ${bonusTypeLabels[bonusTypeOf(row)]}`}
          defaultValue={moneyWithCents.format(row.valor)}
          inputMode="decimal"
          disabled={row.pending || savingRecentId === row.id}
          onFocus={event => { event.currentTarget.value = numberWithCents.format(row.valor); event.currentTarget.select() }}
          onBlur={event => saveRecentAmount(event, row)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } }}
        /></b>
      </div>)}
      {!activeRows.length && <EmptyInline text="Sin bonos registrados." />}
    </div>
    <footer className="operation-total operation-bonus-totals">
      <div><span>Otorgados</span><strong>{moneyWithCents.format(bonusTotals.granted)}</strong></div>
      <div><span>Recuperados</span><strong>{moneyWithCents.format(bonusTotals.recovered)}</strong></div>
      <div><span>Publicidad</span><strong>{moneyWithCents.format(bonusTotals.publicity)}</strong></div>
      <div><span>Neto</span><strong>{moneyWithCents.format(bonusNetTotal(activeRows))}</strong></div>
    </footer>
    {historyOpen && <BonusHistoryModal bonuses={activeRows} shift={shift} platforms={platforms} colors={colors} onClose={() => setHistoryOpen(false)} onSaved={onSaved} onDeleted={id => setHiddenRecentIds(current => new Set(current).add(id))} setToast={setToast} editableAmounts />}
    {entryOpen && <PagePortal><div className="modal-backdrop" onClick={() => !entrySaving && setEntryOpen(false)}>
      <section className="modal bonus-entry-modal" role="dialog" aria-modal="true" aria-label="Agregar bono" onClick={event => event.stopPropagation()}>
        <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={() => setEntryOpen(false)} disabled={entrySaving}><X size={18} /></button>
        <div className="modal-icon"><Gift size={20} /></div>
        <h2>Agregar bono</h2>
        <p>Elegí el tipo, indicá el monto y confirmá.</p>
        <label className="modal-field"><span>Tipo</span><select value={type} onChange={event => setType(event.target.value)} disabled={entrySaving}>
          <option value="granted">Otorgado</option>
          <option value="recovered">Recuperado</option>
          <option value="publicity">Publicidad</option>
        </select></label>
        <label className="modal-field"><span>Monto</span><input inputMode="decimal" value={value} onChange={event => setValue(event.target.value)} disabled={entrySaving} /></label>
        <label className="modal-field"><span>Origen</span><select value={platformOrigin} onChange={event => setPlatformOrigin(event.target.value)} disabled={entrySaving}>
          <option value="">Sin clasificar</option>
          <option value="1">Ganamos</option>
          <option value="2">MultiPanel</option>
        </select></label>
        <label className="modal-field"><span>Nota</span><input value={entryNotes} onChange={event => setEntryNotes(event.target.value)} placeholder="Nota del bono" disabled={entrySaving} /></label>
        <div className="modal-actions">
          <button className="ghost-button" type="button" onClick={() => setEntryOpen(false)} disabled={entrySaving}>Cancelar</button>
          <button className="close-button" type="button" onClick={saveManualEntry} disabled={entrySaving}>{entrySaving ? 'Guardando...' : 'Guardar'} <Check size={15} /></button>
        </div>
      </section>
    </div></PagePortal>}
  </section>
}

function TaChargesCard({ shiftId, rows, onSaved, setToast }) {
  const [user, setUser] = useState('')
  const [value, setValue] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const add = async (event) => {
    event.preventDefault()
    const amount = parseLocalizedAmount(value)
    if (amount == null || amount === 0) { setToast('Ingresá un monto válido'); return }
    setSaving(true)
    try {
      await createTaCharge(shiftId, { value: amount, user, notes })
      setUser('')
      setValue('')
      setNotes('')
      setToast('Carga T.A. guardada')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la carga T.A.')
    } finally {
      setSaving(false)
    }
  }
  const total = rows.reduce((sum, row) => sum + Number(row.monto || 0), 0)
  return <section className="panel operation-card operation-ta-charges">
    <PanelTitle icon={Banknote} title="Cargas T.A." action={<div className="operation-panel-actions"><small>{rows.length} registros</small><button className="icon-button history-view-trigger" type="button" title="Ver cargas T.A." aria-label="Ver cargas T.A." onClick={() => setHistoryOpen(true)}><Eye size={15} /></button></div>} />
    <form className="operation-form" onSubmit={add}>
      <input aria-label="Usuario" placeholder="Usuario" value={user} onChange={event => setUser(event.target.value)} disabled={saving} />
      <input aria-label="Monto de carga T.A." inputMode="decimal" placeholder="$ Monto" value={value} onChange={event => setValue(event.target.value)} disabled={saving} />
      <input aria-label="Notas de carga T.A." placeholder="Notas" value={notes} onChange={event => setNotes(event.target.value)} disabled={saving} />
      <button className="operation-submit" type="submit" title="Agregar carga T.A." aria-label="Agregar carga T.A." disabled={saving}><Send size={14} /></button>
    </form>
    <div className="operation-recent-list">
      <small>Últimas cargas</small>
      {rows.slice(0, 9).map(row => <div className="operation-recent-row" key={row.id}>
        <span>{[row.usuario_texto, row.notas].filter(Boolean).join(' · ') || 'Carga T.A.'}</span>
        <b>{money.format(row.monto)}</b>
      </div>)}
      {!rows.length && <EmptyInline text="Sin movimientos todavía." />}
    </div>
    <footer className="operation-total">Total <strong>{money.format(total)}</strong></footer>
    {historyOpen && <OperationHistoryModal
      title="Cargas T.A. del turno"
      items={rows.map(row => ({ id: row.id, createdAt: row.fecha_hora_creacion, detail: row.usuario_texto || '', notes: row.notas || '', amount: row.monto }))}
      onSaveItem={(item, draft, amount) => updateTaChargeLine(item.id, { user: draft.detail, value: amount, notes: draft.notes })}
      onDeleteItem={item => deleteTaChargeLine(item.id)}
      onSaved={onSaved}
      setToast={setToast}
      allowNegativeAmounts
      onClose={() => setHistoryOpen(false)}
    />}
  </section>
}

function FoundMoneyCard({ accounts, rows, onSaved, setToast }) {
  const [holderId, setHolderId] = useState('')
  const [walletId, setWalletId] = useState('')
  const [value, setValue] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const accountName = account => `${account.cuentas?.titulares?.nombre || 'Sin titular'} · ${account.cuentas?.billeteras?.nombre || 'Sin billetera'}`
  const holders = [...new Map(accounts.map(account => [
    String(account.cuentas?.titular_id ?? account.cuentas?.titulares?.id ?? ''),
    account.cuentas?.titulares?.nombre || 'Sin titular',
  ])).entries()]
  const selectedHolderId = holderId
  const holderAccounts = accounts.filter(account => String(account.cuentas?.titular_id ?? account.cuentas?.titulares?.id ?? '') === selectedHolderId)
  const wallets = [...new Map(holderAccounts.map(account => [
    String(account.cuentas?.billetera_id ?? account.cuentas?.billeteras?.id ?? ''),
    account.cuentas?.billeteras?.nombre || 'Sin billetera',
  ])).entries()]
  const selectedWalletId = walletId
  const selectedAccount = holderAccounts.find(account => String(account.cuentas?.billetera_id ?? account.cuentas?.billeteras?.id ?? '') === selectedWalletId)
  const add = async (event) => {
    event.preventDefault()
    const amount = parseLocalizedAmount(value)
    if (!selectedAccount) { setToast('Seleccioná un titular y una billetera disponibles'); return }
    if (amount == null || amount === 0) { setToast('Ingresá un monto válido'); return }
    setSaving(true)
    try {
      await createFoundMoney({ accountShiftId: selectedAccount.id, value: amount, notes })
      setValue('')
      setNotes('')
      setToast('Dinero encontrado guardado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el dinero encontrado')
    } finally {
      setSaving(false)
    }
  }
  const total = rows.reduce((sum, row) => sum + Number(row.monto || 0), 0)
  return <section className="panel operation-card operation-found-money">
    <PanelTitle icon={Search} title="Dinero encontrado" action={<div className="operation-panel-actions"><small>{rows.length} registros</small><button className="icon-button history-view-trigger" type="button" title="Ver dinero encontrado" aria-label="Ver dinero encontrado" onClick={() => setHistoryOpen(true)}><Eye size={15} /></button></div>} />
    <form className="operation-form operation-found-money-form" onSubmit={add}>
      <select aria-label="Titular donde se encontró dinero" value={selectedHolderId} onChange={event => { setHolderId(event.target.value); setWalletId('') }} disabled={saving || !holders.length}>
        <option value="">Titular</option>
        {holders.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
      </select>
      <select aria-label="Billetera donde se encontró dinero" value={selectedWalletId} onChange={event => setWalletId(event.target.value)} disabled={saving || !selectedHolderId || !wallets.length}>
        <option value="">Billetera</option>
        {wallets.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
      </select>
      <input aria-label="Monto encontrado" inputMode="text" placeholder="$ Monto" value={value} onChange={event => setValue(event.target.value)} disabled={saving} />
      <input aria-label="Notas del dinero encontrado" placeholder="Nota" value={notes} onChange={event => setNotes(event.target.value)} disabled={saving} />
      <button className="operation-submit" type="submit" title="Agregar dinero encontrado" aria-label="Agregar dinero encontrado" disabled={saving || !selectedAccount}><Send size={14} /></button>
    </form>
    <div className="operation-recent-list">
      <small>Últimos registros</small>
      {rows.slice(0, 9).map(row => <div className="operation-recent-row" key={row.id}>
        <span>{accounts.find(account => String(account.id) === String(row.cuenta_x_turno_id)) ? accountName(accounts.find(account => String(account.id) === String(row.cuenta_x_turno_id))) : row.notas || 'Dinero encontrado'}</span>
        <b>{money.format(row.monto)}</b>
      </div>)}
      {!rows.length && <EmptyInline text="Sin movimientos todavía." />}
    </div>
    <footer className="operation-total">Total <strong>{money.format(total)}</strong></footer>
    {historyOpen && <OperationHistoryModal
      title="Dinero encontrado del turno"
      items={rows.map(row => ({ id: row.id, createdAt: row.fecha_hora_creacion, detailId: row.cuenta_x_turno_id, detail: accountName(accounts.find(account => String(account.id) === String(row.cuenta_x_turno_id)) || {}), notes: row.notas || '', amount: row.monto }))}
      detailLabel="Cuenta"
      detailOptions={accounts.map(account => ({ value: String(account.id), label: accountName(account) }))}
      onSaveItem={(item, draft, amount) => updateFoundMoneyLine(item.id, { accountShiftId: draft.detailId, value: amount, notes: draft.notes })}
      onDeleteItem={item => deleteFoundMoneyLine(item.id)}
      onSaved={onSaved}
      setToast={setToast}
      allowNegativeAmounts
      onClose={() => setHistoryOpen(false)}
    />}
  </section>
}

function ShiftNotesCard({ shiftId, notes, onSaved, setToast }) {
  const [draft, setDraft] = useState({ general: notes?.nota_general || '', inheritable: notes?.nota_heredable || '' })
  const [saving, setSaving] = useState(false)
  useEffect(() => setDraft({ general: notes?.nota_general || '', inheritable: notes?.nota_heredable || '' }), [notes?.id, notes?.nota_general, notes?.nota_heredable])
  const save = async () => {
    if (draft.general === (notes?.nota_general || '') && draft.inheritable === (notes?.nota_heredable || '')) return
    setSaving(true)
    try {
      await saveShiftNotes(shiftId, draft)
      setToast('Notas del turno guardadas')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudieron guardar las notas')
    } finally {
      setSaving(false)
    }
  }
  return <section className="panel operation-card shift-notes-card">
    <PanelTitle icon={FileText} title="Notas del turno" />
    <label className="shift-note-field"><span>Nota actual</span><textarea value={draft.general} onChange={event => setDraft(current => ({ ...current, general: event.target.value }))} onBlur={save} placeholder="Información importante de este turno" /></label>
    <label className="shift-note-field"><span>Para el próximo turno</span><textarea value={draft.inheritable} onChange={event => setDraft(current => ({ ...current, inheritable: event.target.value }))} onBlur={save} placeholder="Información que conviene heredar" /></label>
  </section>
}

function TransferMovementsCard({ shift, boxes, activeTurns, activeTurnAccountLinks, accounts, rows, onSaved, setToast }) {
  const [fromBoxId, setFromBoxId] = useState(shift.caja_id?.toString() || boxes[0]?.id?.toString() || '')
  const [toBoxId, setToBoxId] = useState(boxes.find(box => String(box.id) !== String(shift.caja_id))?.id?.toString() || '')
  const [destinationShiftId, setDestinationShiftId] = useState('')
  const [savingsHolderId, setSavingsHolderId] = useState('')
  const [savingsWalletId, setSavingsWalletId] = useState('')
  const [value, setValue] = useState('')
  const [notes, setNotes] = useState('')
  const [savings, setSavings] = useState(false)
  const [saving, setSaving] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [transferDrafts, setTransferDrafts] = useState({})
  const [editingSavingsId, setEditingSavingsId] = useState(null)
  const [savingsDraft, setSavingsDraft] = useState(null)
  const [savingMovementId, setSavingMovementId] = useState(null)
  const [deletingMovementId, setDeletingMovementId] = useState(null)
  useEffect(() => {
    setFromBoxId(shift.caja_id?.toString() || boxes[0]?.id?.toString() || '')
    setDestinationShiftId('')
  }, [shift.id])
  const openTurnsByBox = [...activeTurns]
    .sort((left, right) => Number(left.id) - Number(right.id))
    .filter((turn, index, turns) => (
      turns.findIndex(candidate => String(candidate.caja_id) === String(turn.caja_id)) === index
    ))
  const originTurns = openTurnsByBox.filter(turn => (
    activeTurnAccountLinks.some(link => String(link.turno_id) === String(turn.id))
  ))
  const selectedOriginTurn = originTurns.find(turn => String(turn.caja_id) === String(fromBoxId))
  const selectedOriginAccountLink = activeTurnAccountLinks.find(link => (
    String(link.turno_id) === String(selectedOriginTurn?.id)
  ))
  const destinationTurns = originTurns.filter(turn => String(turn.caja_id) !== String(fromBoxId))
  const selectedDestinationTurn = destinationTurns.find(turn => String(turn.id) === String(destinationShiftId))
    || destinationTurns[0]
  const savingsAccounts = savingsAccountsFor(accounts)
  const savingsHolders = savingsHoldersFor(savingsAccounts)
  const selectedSavingsHolderId = savingsHolderId
  const savingsWallets = savingsAccounts.filter(account => savingsAccountHolderId(account) === selectedSavingsHolderId)
  const selectedSavingsWalletId = savingsWalletId
  const selectedSavingsAccount = savingsWallets.find(account => savingsAccountWalletId(account) === selectedSavingsWalletId)
  const boxColor = id => boxes.find(box => String(box.id) === String(id))?.colores?.hex || 'var(--line)'
  const swapBoxes = () => {
    if (!selectedOriginTurn || !selectedDestinationTurn) return
    setFromBoxId(String(selectedDestinationTurn.caja_id))
    setDestinationShiftId(String(selectedOriginTurn.id))
  }
  const add = async (event, movementType = 'transfer') => {
    event?.preventDefault()
    const amount = parseLocalizedAmount(value)
    if (movementType === 'transfer' && !selectedOriginTurn) { setToast('Seleccioná una caja de origen con turno abierto'); return }
    if (movementType === 'transfer' && !selectedDestinationTurn) { setToast('Seleccioná un turno abierto de destino'); return }
    if (movementType !== 'transfer' && (boxes.length < 2 || String(fromBoxId) === String(toBoxId))) { setToast('Se necesitan dos cajas distintas para crear un movimiento'); return }
    const selectedAccountId = movementType === 'transfer' ? selectedOriginAccountLink?.id?.toString() : selectedSavingsAccount?.id?.toString()
    if (!selectedAccountId) { setToast(movementType === 'transfer' ? 'No hay cuentas configuradas para registrar el movimiento' : 'No hay una billetera de ahorro disponible para este titular'); return }
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    setSaving(true)
    try {
      const depositing = movementType !== 'withdrawal'
      const movementFromBoxId = movementType === 'transfer' ? selectedOriginTurn.caja_id : depositing ? fromBoxId : toBoxId
      const movementToBoxId = movementType === 'transfer' ? selectedDestinationTurn.caja_id : depositing ? toBoxId : fromBoxId
      await createTransferMovement(movementType === 'transfer' ? selectedOriginTurn.id : shift.id, {
        fromBoxId: movementFromBoxId,
        toBoxId: movementToBoxId,
        destinationShiftId: movementType === 'transfer' ? selectedDestinationTurn.id : null,
        accountShiftId: selectedAccountId,
        value: amount,
        notes: movementType === 'transfer' ? '' : notes,
        savings: movementType !== 'transfer',
      })
      setValue('')
      setNotes('')
      setToast(movementType === 'withdrawal' ? 'Retiro de ahorro guardado' : movementType === 'deposit' ? 'Depósito de ahorro guardado' : 'Movimiento guardado')
      await onSaved()
    } catch (error) {
      setToast(error.message || `No se pudo guardar ${movementType === 'withdrawal' ? 'el retiro' : movementType === 'deposit' ? 'el depósito' : 'el movimiento'}`)
    } finally {
      setSaving(false)
    }
  }
  const boxName = id => boxes.find(box => String(box.id) === String(id))?.nombre || 'Caja'
  const accountName = id => {
    const account = accounts.find(item => String(item.id) === String(id))
    return account ? `${account.cuentas?.titulares?.nombre || 'Sin titular'} · ${account.cuentas?.billeteras?.nombre || 'Sin billetera'}` : 'Cuenta'
  }
  const transferRows = rows.filter(row => !row.es_ahorro)
  const savingsRows = rows.filter(row => row.es_ahorro)
  const movementLabel = row => {
    const route = `${boxName(row.caja_desde_id)} → ${boxName(row.caja_hasta_id)}`
    if (!row.es_ahorro) return route
    const direction = String(row.caja_desde_id) === String(shift.caja_id) ? 'Depósito' : 'Retiro'
    return [`${direction} · ${accountName(row.cuenta_x_turno_id)}`, route, row.notas].filter(Boolean).join(' · ')
  }
  const movementIsIncoming = row => row.es_ahorro
    ? String(row.caja_hasta_id) === String(shift.caja_id)
    : String(row.turno_destino_id) === String(shift.id)
  const defaultTransferDraftFor = row => ({
    fromBoxId: String(row.caja_desde_id),
    destinationShiftId: String(row.turno_destino_id || originTurns.find(turn => (
      String(turn.caja_id) === String(row.caja_hasta_id)
    ))?.id || ''),
    amount: numberWithCents.format(row.monto),
  })
  const transferDraftFor = row => transferDrafts[row.id] || defaultTransferDraftFor(row)
  const updateTransferDraft = (row, changes) => setTransferDrafts(current => ({
    ...current,
    [row.id]: { ...(current[row.id] || defaultTransferDraftFor(row)), ...changes },
  }))
  const saveTransferMovement = async (row, draft) => {
    if (!shift.abierto || !transferDrafts[row.id]) return
    const amount = parseLocalizedAmount(draft.amount)
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    const originTurn = originTurns.find(turn => String(turn.caja_id) === String(draft.fromBoxId))
    if (!originTurn) { setToast('Seleccioná una caja de origen con turno abierto'); return }
    const destinationTurns = originTurns.filter(turn => String(turn.caja_id) !== String(draft.fromBoxId))
    const destinationTurn = destinationTurns.find(turn => String(turn.id) === String(draft.destinationShiftId))
      || destinationTurns[0]
    if (!destinationTurn) { setToast('Seleccioná un turno abierto de destino'); return }
    const accountLink = activeTurnAccountLinks.find(link => String(link.turno_id) === String(originTurn.id))
    if (!accountLink) { setToast('No hay cuentas configuradas para registrar el movimiento'); return }
    if (
      String(originTurn.id) === String(row.turno_id)
      && String(destinationTurn.id) === String(row.turno_destino_id)
      && amount === Number(row.monto)
    ) return
    setSavingMovementId(row.id)
    try {
      await updateTransferMovement(row.id, {
        originShiftId: originTurn.id,
        fromBoxId: originTurn.caja_id,
        destinationShiftId: destinationTurn.id,
        toBoxId: destinationTurn.caja_id,
        accountShiftId: accountLink.id,
        value: amount,
      })
      setTransferDrafts(current => ({
        ...current,
        [row.id]: {
          fromBoxId: String(originTurn.caja_id),
          destinationShiftId: String(destinationTurn.id),
          amount: numberWithCents.format(amount),
        },
      }))
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo actualizar el movimiento entre cajas')
    } finally {
      setSavingMovementId(null)
    }
  }
  const removeTransferMovement = async row => {
    if (!shift.abierto) return
    if (!window.confirm('¿Querés borrar este movimiento entre cajas? Esta acción no se puede deshacer.')) return
    setDeletingMovementId(row.id)
    try {
      await deleteTransferMovement(row.id)
      setTransferDrafts(current => Object.fromEntries(
        Object.entries(current).filter(([id]) => String(id) !== String(row.id)),
      ))
      setToast('Movimiento entre cajas eliminado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar el movimiento entre cajas')
    } finally {
      setDeletingMovementId(null)
    }
  }
  const renderHistoryRows = movementRows => movementRows.length
    ? movementRows.map(row => {
      const isOwnMovement = String(row.turno_id) === String(shift.id)
        && row.tarea_x_turno_id == null
      const editable = shift.abierto && isOwnMovement
      const busy = savingMovementId != null || deletingMovementId != null
      const draft = transferDraftFor(row)
      const originTurn = originTurns.find(turn => String(turn.caja_id) === String(draft.fromBoxId))
      const destinationTurns = originTurns.filter(turn => String(turn.caja_id) !== String(draft.fromBoxId))
      if (row.turno_destino_id != null && !destinationTurns.some(turn => String(turn.id) === String(row.turno_destino_id)) && String(row.caja_hasta_id) !== String(draft.fromBoxId)) {
        destinationTurns.push({ id: row.turno_destino_id, caja_id: row.caja_hasta_id })
      }
      const destinationTurn = destinationTurns.find(turn => String(turn.id) === String(draft.destinationShiftId))
        || destinationTurns[0]
      return <div className="transfer-history-item" key={row.id}>
        {editable
          ? <form className="transfer-history-editor" onSubmit={event => event.preventDefault()} onBlurCapture={event => {
          if (event.currentTarget.contains(event.relatedTarget)) return
          if (event.relatedTarget?.closest?.('.transfer-history-delete')) return
          saveTransferMovement(row, draft)
        }}>
          <time className="transfer-history-time">{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
          <label className="transfer-field transfer-box-field"><span>Desde</span><span className="transfer-box-select" style={{ '--transfer-box-color': boxColor(originTurn?.caja_id || draft.fromBoxId) }}><i aria-hidden="true" /><select aria-label="Caja de origen" value={draft.fromBoxId} onChange={event => updateTransferDraft(row, { fromBoxId: event.target.value, destinationShiftId: '' })} disabled={busy || !originTurns.length} required>
            {originTurns.map(turn => <option value={turn.caja_id} key={turn.id}>{boxName(turn.caja_id)}</option>)}
          </select></span></label>
          <button className="transfer-swap" type="button" aria-label="Invertir cajas de origen y destino" onClick={() => updateTransferDraft(row, { fromBoxId: String(destinationTurn?.caja_id || ''), destinationShiftId: String(originTurn?.id || '') })} disabled={busy || !originTurn || !destinationTurn}><ArrowLeftRight size={14} /></button>
          <label className="transfer-field transfer-box-field"><span>Hasta</span><span className="transfer-box-select" style={{ '--transfer-box-color': boxColor(destinationTurn?.caja_id) }}><i aria-hidden="true" /><select aria-label="Caja de destino" value={destinationTurn?.id?.toString() || ''} onChange={event => updateTransferDraft(row, { destinationShiftId: event.target.value })} disabled={busy || !destinationTurns.length} required>
            {destinationTurns.map(turn => <option value={turn.id} key={turn.id}>{boxName(turn.caja_id)}</option>)}
          </select></span></label>
          <label className="transfer-field transfer-amount"><span>Monto</span><span className="transfer-amount-input"><b>$</b><input aria-label="Monto del movimiento" inputMode="decimal" value={draft.amount} onChange={event => updateTransferDraft(row, { amount: event.target.value })} disabled={busy} required /></span></label>
          <button className="delete-button transfer-history-delete" type="button" title="Eliminar movimiento entre cajas" aria-label="Eliminar movimiento entre cajas" onClick={() => removeTransferMovement(row)} disabled={busy}><Trash2 size={13} /></button>
        </form>
          : <div className="operation-history-row transfer-history-row">
            <time>{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
            <span>{movementLabel(row)}</span>
            <b>{money.format(row.monto)}</b>
            {isOwnMovement && <button className="delete-button transfer-history-delete" type="button" title="Eliminar movimiento entre cajas" aria-label="Eliminar movimiento entre cajas" onClick={() => removeTransferMovement(row)} disabled><Trash2 size={13} /></button>}
          </div>}
      </div>
    })
    : <p className="transfer-history-empty">Sin movimientos registrados.</p>
  const editSavingsMovement = row => {
    if (!shift.abierto || String(row.turno_id) !== String(shift.id) || row.tarea_x_turno_id != null) return
    const account = savingsAccounts.find(item => String(item.id) === String(row.cuenta_x_turno_id))
    setEditingSavingsId(row.id)
    setSavingsDraft({
      direction: String(row.caja_desde_id) === String(shift.caja_id) ? 'deposit' : 'withdrawal',
      holderId: account ? savingsAccountHolderId(account) : '',
      walletId: account ? savingsAccountWalletId(account) : '',
      amount: numberWithCents.format(row.monto),
      notes: row.notas || '',
    })
  }
  const saveSavingsMovement = async (event, row) => {
    event.preventDefault()
    if (!shift.abierto || String(row.turno_id) !== String(shift.id) || row.tarea_x_turno_id != null) return
    const amount = parseLocalizedAmount(savingsDraft?.amount)
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    const account = savingsAccounts.find(item => (
      savingsAccountHolderId(item) === String(savingsDraft?.holderId)
      && savingsAccountWalletId(item) === String(savingsDraft?.walletId)
    ))
    if (!account) { setToast('Seleccioná una billetera de ahorro disponible'); return }
    const otherBoxId = [row.caja_desde_id, row.caja_hasta_id].find(id => String(id) !== String(shift.caja_id))
    if (otherBoxId == null) { setToast('No se pudo identificar la otra caja del movimiento'); return }
    const depositing = savingsDraft.direction === 'deposit'
    setSavingMovementId(row.id)
    try {
      await updateSavingsMovement(row.id, {
        fromBoxId: depositing ? shift.caja_id : otherBoxId,
        toBoxId: depositing ? otherBoxId : shift.caja_id,
        accountShiftId: account.id,
        value: amount,
        notes: savingsDraft.notes,
      })
      setEditingSavingsId(null)
      setSavingsDraft(null)
      setToast('Movimiento de ahorro actualizado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo actualizar el movimiento de ahorro')
    } finally {
      setSavingMovementId(null)
    }
  }
  const removeSavingsMovement = async row => {
    if (!shift.abierto || String(row.turno_id) !== String(shift.id) || row.tarea_x_turno_id != null) return
    if (!window.confirm('¿Querés borrar este movimiento de ahorro? Esta acción no se puede deshacer.')) return
    setDeletingMovementId(row.id)
    try {
      await deleteSavingsMovement(row.id)
      if (String(editingSavingsId) === String(row.id)) {
        setEditingSavingsId(null)
        setSavingsDraft(null)
      }
      setToast('Movimiento de ahorro eliminado')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo eliminar el movimiento de ahorro')
    } finally {
      setDeletingMovementId(null)
    }
  }
  const renderSavingsHistoryRows = () => savingsRows.length
    ? savingsRows.map(row => {
      const ownsMovement = String(row.turno_id) === String(shift.id) && row.tarea_x_turno_id == null
      const editing = shift.abierto && ownsMovement && String(editingSavingsId) === String(row.id)
      const editWallets = savingsAccounts.filter(account => (
        savingsAccountHolderId(account) === String(savingsDraft?.holderId ?? '')
      ))
      const busy = savingMovementId != null || deletingMovementId != null
      return <div className="savings-history-item" key={row.id}>
        <div className="operation-history-row savings-history-row">
          <time>{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time>
          <span>{movementLabel(row)}</span>
          <b>{money.format(row.monto)}</b>
          {row.tarea_x_turno_id == null
            ? <>
              <button className="icon-button" type="button" title="Editar movimiento de ahorro" aria-label="Editar movimiento de ahorro" onClick={() => editSavingsMovement(row)} disabled={busy || !shift.abierto || !ownsMovement}><Pencil size={13} /></button>
              <button className="delete-button" type="button" title="Eliminar movimiento de ahorro" aria-label="Eliminar movimiento de ahorro" onClick={() => removeSavingsMovement(row)} disabled={busy || !shift.abierto || !ownsMovement}><Trash2 size={13} /></button>
            </>
            : <small className="task-linked-movement-label">Tarea</small>}
        </div>
        {editing && <form className="savings-history-editor" onSubmit={event => saveSavingsMovement(event, row)}>
          <label><span>Tipo</span><select aria-label="Tipo de movimiento de ahorro" value={savingsDraft.direction} onChange={event => setSavingsDraft(current => ({ ...current, direction: event.target.value }))} disabled={busy}>
            <option value="deposit">Depósito</option>
            <option value="withdrawal">Retiro</option>
          </select></label>
          <label><span>Titular</span><select aria-label="Titular del ahorro a editar" value={savingsDraft.holderId} onChange={event => setSavingsDraft(current => ({ ...current, holderId: event.target.value, walletId: '' }))} disabled={busy}>
            <option value="">Titular</option>
            {savingsHolders.map(([holderId, holderName]) => <option value={holderId} key={holderId}>{holderName}</option>)}
          </select></label>
          <label><span>Billetera</span><select aria-label="Billetera de ahorro a editar" value={savingsDraft.walletId} onChange={event => setSavingsDraft(current => ({ ...current, walletId: event.target.value }))} disabled={busy || !editWallets.length}>
            <option value="">Billetera</option>
            {editWallets.map(account => <option value={savingsAccountWalletId(account)} key={account.id}>{account.cuentas?.billeteras?.nombre || 'Sin billetera'}</option>)}
          </select></label>
          <label><span>Monto</span><input aria-label="Monto del movimiento de ahorro a editar" inputMode="decimal" value={savingsDraft.amount} onChange={event => setSavingsDraft(current => ({ ...current, amount: event.target.value }))} disabled={busy} /></label>
          <label className="savings-history-editor-notes"><span>Notas</span><input aria-label="Notas del movimiento de ahorro a editar" value={savingsDraft.notes} onChange={event => setSavingsDraft(current => ({ ...current, notes: event.target.value }))} disabled={busy} /></label>
          <div className="savings-history-editor-actions">
            <button className="ghost-button" type="button" onClick={() => { setEditingSavingsId(null); setSavingsDraft(null) }} disabled={busy}>Cancelar</button>
            <button className="close-button" type="submit" disabled={busy}>{savingMovementId === row.id ? 'Guardando...' : 'Guardar'} <Check size={14} /></button>
          </div>
        </form>}
      </div>
    })
    : <p className="transfer-history-empty">Sin movimientos registrados.</p>
  const toggleSavings = checked => {
    setSavings(checked)
    if (checked && savingsAccounts.length) {
      const currentBoxId = String(shift.caja_id ?? boxes[0]?.id ?? '')
      const otherBoxId = boxes.find(box => String(box.id) !== currentBoxId)?.id?.toString() || ''
      setFromBoxId(currentBoxId)
      setToBoxId(otherBoxId)
      setSavingsHolderId('')
      setSavingsWalletId('')
    }
  }
  return <section className="panel operation-card transfer-card">
    <PanelTitle
      icon={ArrowLeftRight}
      title="Movimientos"
      meta={`${rows.length} registros`}
      action={<div className="operation-panel-actions">
        <label className="savings-toggle"><span>Movimientos de ahorro</span><input type="checkbox" checked={savings} onChange={event => toggleSavings(event.target.checked)} disabled={saving} /></label>
        <button className="icon-button history-view-trigger" type="button" title="Ver todos los movimientos" aria-label="Ver todos los movimientos" onClick={() => setHistoryOpen(true)}><Eye size={15} /></button>
      </div>}
    />
    {savings
      ? <form className="transfer-form savings-transfer-form" onSubmit={event => add(event, 'deposit')}>
        <label className="transfer-field"><span>Titular</span><select aria-label="Titular del ahorro" value={selectedSavingsHolderId} onChange={event => { setSavingsHolderId(event.target.value); setSavingsWalletId('') }} disabled={saving || !savingsHolders.length}>
          <option value="">Titular</option>
          {savingsHolders.map(([holderId, holderName]) => <option value={holderId} key={holderId}>{holderName}</option>)}
        </select></label>
        <label className="transfer-field"><span>Billetera</span><select aria-label="Billetera de ahorro" value={selectedSavingsWalletId} onChange={event => setSavingsWalletId(event.target.value)} disabled={saving || !selectedSavingsHolderId || !savingsWallets.length}>
          <option value="">Billetera</option>
          {savingsWallets.map(account => <option value={savingsAccountWalletId(account)} key={account.id}>{account.cuentas?.billeteras?.nombre || 'Sin billetera'}</option>)}
        </select></label>
        <label className="transfer-field transfer-amount"><span>Monto</span><input aria-label="Monto del ahorro" inputMode="decimal" placeholder="$ 0,00" value={value} onChange={event => setValue(event.target.value)} disabled={saving} /></label>
        <label className="transfer-field"><span>Notas</span><input className="transfer-notes savings-transfer-notes" aria-label="Nota del movimiento de ahorro" placeholder="Nota" value={notes} onChange={event => setNotes(event.target.value)} disabled={saving} /></label>
        <button className="operation-submit transfer-submit" type="submit" title="Depositar en ahorro" aria-label="Depositar en ahorro" disabled={saving || boxes.length < 2 || !selectedSavingsAccount}><Send size={14} /></button>
        <button className="operation-submit transfer-withdraw" type="button" title="Retirar del ahorro" aria-label="Retirar del ahorro" onClick={() => add(null, 'withdrawal')} disabled={saving || boxes.length < 2 || !selectedSavingsAccount}><Download size={14} /></button>
      </form>
      : <form className="transfer-form" onSubmit={event => add(event)}>
        <label className="transfer-field transfer-box-field"><span>Desde</span><span className="transfer-box-select" style={{ '--transfer-box-color': boxColor(fromBoxId) }}><i aria-hidden="true" /><select aria-label="Caja de origen" value={fromBoxId} onChange={event => { setFromBoxId(event.target.value); setDestinationShiftId('') }} disabled={saving || !originTurns.length} required>
          {originTurns.map(turn => <option value={turn.caja_id} key={turn.id}>{boxName(turn.caja_id)}</option>)}
        </select></span></label>
        <button className="transfer-swap" type="button" aria-label="Invertir cajas de origen y destino" onClick={swapBoxes} disabled={saving || !selectedOriginTurn || !selectedDestinationTurn}><ArrowLeftRight size={14} /></button>
        <label className="transfer-field transfer-box-field"><span>Hasta</span><span className="transfer-box-select" style={{ '--transfer-box-color': boxColor(selectedDestinationTurn?.caja_id) }}><i aria-hidden="true" /><select aria-label="Caja de destino" value={selectedDestinationTurn?.id?.toString() || ''} onChange={event => setDestinationShiftId(event.target.value)} disabled={saving || !destinationTurns.length} required>
          {destinationTurns.map(turn => <option value={turn.id} key={turn.id}>{boxName(turn.caja_id)}</option>)}
        </select></span></label>
        <label className="transfer-field transfer-amount"><span>Monto</span><input aria-label="Monto del movimiento" inputMode="decimal" placeholder="$ 0,00" value={value} onChange={event => setValue(event.target.value)} disabled={saving} /></label>
        <button className="operation-submit transfer-submit" type="submit" title="Agregar movimiento" aria-label="Agregar movimiento" disabled={saving || !selectedOriginAccountLink || !destinationTurns.length || !selectedDestinationTurn}><Send size={14} /></button>
      </form>}
    <div className="operation-recent-list">
      <small>Últimos movimientos</small>
      {rows.slice(0, 4).map(row => {
        const incoming = movementIsIncoming(row)
        return <div className="operation-recent-row" key={row.id}>
          <span>{row.es_ahorro
            ? `Ahorro · ${String(row.caja_desde_id) === String(shift.caja_id) ? 'Depósito' : 'Retiro'} · ${accountName(row.cuenta_x_turno_id)}`
            : `${boxName(row.caja_desde_id)} > ${boxName(row.caja_hasta_id)}`}</span>
          <b className={incoming ? 'movement-incoming' : 'movement-outgoing'}>{`${incoming ? '+' : '-'}${money.format(row.monto)}`}</b>
        </div>
      })}
      {!rows.length && <EmptyInline text="Sin movimientos todavía." />}
    </div>
    {historyOpen && <PagePortal><div className="modal-backdrop operation-history-backdrop" onClick={() => setHistoryOpen(false)}>
      <section className="bonus-history-modal operation-history-modal transfer-history-modal history-view-dialog" role="dialog" aria-modal="true" aria-label="Todos los movimientos" onClick={event => event.stopPropagation()}>
        <header>
          <div><h2><Eye size={16} /> Todos los movimientos</h2><span>{rows.length} registros</span></div>
          <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={() => setHistoryOpen(false)}><X size={17} /></button>
        </header>
        <div className="operation-history-scroll transfer-history-groups">
          <section className="transfer-history-section"><h3>Entre cajas <span>{transferRows.length}</span></h3>{renderHistoryRows(transferRows)}</section>
          <section className="savings-history-section"><h3>Movimientos de ahorro <span>{savingsRows.length}</span></h3>{renderSavingsHistoryRows()}</section>
        </div>
        <footer><button className="close-button" type="button" onClick={() => setHistoryOpen(false)}>Listo <Check size={15} /></button></footer>
      </section>
    </div></PagePortal>}
  </section>
}

function ChipControlCard({ chips, onSaved, onChipFinalSaved, setToast }) {
  const formatValue = value => value == null ? '' : numberWithCents.format(value)
  const [drafts, setDrafts] = useState(() => Object.fromEntries(chips.map(chip => [chip.id, formatValue(chip.fichas_final)])))
  const chipFinalsKey = chips.map(chip => `${chip.id}:${chip.fichas_final ?? ''}`).join('|')
  const [savingId, setSavingId] = useState(null)
  const [showLoads, setShowLoads] = useState(true)
  const [loadModalOpen, setLoadModalOpen] = useState(false)
  const [loadPlatformId, setLoadPlatformId] = useState(chips[0]?.id?.toString() || '')
  const [loadAmount, setLoadAmount] = useState('')
  const savingLoad = savingId === 'load'
  useEffect(() => {
    setDrafts(Object.fromEntries(chips.map(chip => [chip.id, formatValue(chip.fichas_final)])))
  }, [chipFinalsKey])
  const saveFinal = async chip => {
    const raw = drafts[chip.id] ?? formatValue(chip.fichas_final)
    const normalized = raw.trim().replace(/\s/g, '').replace(/\./g, '').replace(',', '.')
    const value = normalized ? Number(normalized) : null
    if (value != null && (!Number.isFinite(value) || value < 0)) {
      setToast('Ingresá un valor final válido, igual o mayor a cero')
      setDrafts(current => ({ ...current, [chip.id]: formatValue(chip.fichas_final) }))
      return
    }
    const savedValue = chip.fichas_final == null ? null : Number(chip.fichas_final)
    if (value === savedValue) return
    setSavingId(chip.id)
    try {
      await updateChipFinal(chip.id, value)
      onChipFinalSaved(chip.id, value)
      setDrafts(current => ({ ...current, [chip.id]: formatValue(value) }))
      setToast('Ficha final guardada')
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la ficha final')
      setDrafts(current => ({ ...current, [chip.id]: formatValue(chip.fichas_final) }))
    } finally {
      setSavingId(null)
    }
  }
  const addLoad = async event => {
    event.preventDefault()
    const amount = parseLocalizedAmount(loadAmount)
    if (!(amount > 0)) { setToast('Ingresá un monto válido'); return }
    if (!chips.some(chip => String(chip.id) === String(loadPlatformId))) {
      setToast('Seleccioná una plataforma')
      return
    }
    setSavingId('load')
    try {
      await createChipLoad(loadPlatformId, amount)
      await onSaved()
      setLoadAmount('')
      setLoadModalOpen(false)
      setToast('Carga de fichas guardada')
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la carga de fichas')
    } finally {
      setSavingId(null)
    }
  }
  const totalBalance = chips.reduce((sum, chip) => {
    return sum + Number(chip.fichas_inicial || 0) - Number(chip.fichas_final || 0)
  }, 0)
  return <section className="panel operation-card chip-control-card">
    <PanelTitle icon={Boxes} title="Control de fichas" meta={`${chips.length} plataformas`} action={<div className="operation-panel-actions">
      <button className="icon-button" type="button" title="Cargar fichas" aria-label="Cargar fichas" onClick={() => { setLoadPlatformId(chips[0]?.id?.toString() || ''); setLoadModalOpen(true) }} disabled={!chips.length}><Plus size={15} /></button>
      <button className={`icon-button ${!showLoads ? 'selected' : ''}`} type="button" title={showLoads ? 'Ocultar cargas registradas' : 'Mostrar cargas registradas'} aria-label={showLoads ? 'Ocultar cargas registradas' : 'Mostrar cargas registradas'} onClick={() => setShowLoads(current => !current)}><Eye size={15} /></button>
    </div>} />
    {chips.length ? <>
      <div className="chip-control-head"><span>Plataforma</span><span>Inicial</span><span>Final</span><span>Saldo</span></div>
      <div className="chip-control-list">{chips.map(chip => {
        const loads = (chip.cargas_fichas || []).reduce((sum, load) => sum + Number(load.valor || 0), 0)
        const balance = Number(chip.fichas_inicial || 0) - Number(chip.fichas_final || 0)
        return <div className="chip-control-row" key={chip.id}>
          <strong>{chip.plataformas?.nombre || 'Plataforma'}</strong>
          <span>{money.format(chip.fichas_inicial)}</span>
          <input className="chip-final-input" style={{ '--chip-color': chip.colorHex || 'var(--accent-border)' }} aria-label={`Ficha final ${chip.plataformas?.nombre || 'plataforma'}`} inputMode="decimal" placeholder="$ 0,00" value={drafts[chip.id] ?? formatValue(chip.fichas_final)} onChange={event => setDrafts(current => ({ ...current, [chip.id]: event.target.value }))} onBlur={() => saveFinal(chip)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} disabled={savingId === chip.id || savingLoad} />
          <span className={balance > 0 ? 'positive' : balance < 0 ? 'negative' : ''}>{money.format(balance)}</span>
          {showLoads && <small className="chip-load-total">Cargas registradas {money.format(loads)}</small>}
        </div>
      })}</div>
    </> : <EmptyInline text="No hay fichas configuradas para este turno." />}
    {Boolean(chips.length) && <footer className="operation-total chip-control-total">Total saldo <strong className={totalBalance > 0 ? 'positive' : totalBalance < 0 ? 'negative' : ''}>{money.format(totalBalance)}</strong></footer>}
    {loadModalOpen && <PagePortal><div className="modal-backdrop chip-load-backdrop" onClick={() => !savingLoad && setLoadModalOpen(false)}>
      <section className="modal chip-load-modal" role="dialog" aria-modal="true" aria-labelledby="chip-load-title" onClick={event => event.stopPropagation()}>
        <button className="modal-close" type="button" title="Cerrar" aria-label="Cerrar" onClick={() => setLoadModalOpen(false)} disabled={savingLoad}><X size={17} /></button>
        <h2 id="chip-load-title"><Boxes size={19} /> Carga de fichas</h2>
        <p>Sumá fichas al inicio de este turno.</p>
        <form onSubmit={addLoad}>
          <label><span>Monto</span><div className="chip-load-amount"><b>$</b><input aria-label="Monto de la carga" inputMode="decimal" placeholder="0,00" value={loadAmount} onChange={event => { if (!event.target.value.includes('-')) setLoadAmount(event.target.value) }} disabled={savingLoad} autoFocus /></div></label>
          <label><span>Plataforma</span><select aria-label="Plataforma para cargar fichas" value={loadPlatformId} onChange={event => setLoadPlatformId(event.target.value)} disabled={savingLoad}>
            {chips.map(chip => <option value={chip.id} key={chip.id}>{chip.plataformas?.nombre || 'Plataforma'}</option>)}
          </select></label>
          <div className="chip-load-modal-actions">
            <button className="secondary-button" type="button" onClick={() => setLoadModalOpen(false)} disabled={savingLoad}>Cancelar</button>
            <button className="close-button" type="submit" disabled={savingLoad}>{savingLoad ? 'Cargando...' : 'Cargar'} <Check size={15} /></button>
          </div>
        </form>
      </section>
    </div></PagePortal>}
  </section>
}

function LegacyBonusList({ shiftId, rows, onSaved, setToast }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [recovered, setRecovered] = useState(false)
  const [notes, setNotes] = useState('')
  const [platformOrigin, setPlatformOrigin] = useState('')
  const [saving, setSaving] = useState(false)
  const save = async () => {
    if (!Number(value)) { setToast('Ingresá un monto válido'); return }
    setSaving(true)
    try { await createBonusLine(shiftId, { value, recovered, notes, platformOrigin }); setOpen(false); setValue(''); setNotes(''); setRecovered(false); setPlatformOrigin(''); setToast('Bono guardado'); onSaved() } catch (error) { setToast(error.message || 'No se pudo guardar el bono') } finally { setSaving(false) }
  }
  return <section className="panel movement-card bonus-list"><PanelTitle icon={Gift} title="Bonos" meta={`${rows.filter(row => !row.recuperado).length} otorgados · ${rows.filter(row => row.recuperado).length} recuperados`} action={<button className="icon-button" title="Agregar bono" onClick={() => setOpen(true)}><Plus size={15} /></button>} /><div className="entry-form"><input placeholder="$ Insertar bono otorgado" value={value} onChange={(event) => setValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') save() }} /><button className="send-button" title="Agregar bono" onClick={save}><ArrowLeftRight size={14} /></button></div><small className="section-kicker">Últimos bonos</small>{rows.slice(0, 8).map(row => <div className="movement-row" key={row.id}><span className={row.recuperado ? 'success' : 'warning'}>{row.recuperado ? 'Recuperado' : 'Otorgado'}</span><time>{new Date(row.fecha_hora_creacion).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</time><b>{money.format(row.valor)}</b></div>)}{!rows.length && <EmptyInline text="No hay bonos registrados." />}{open && <PagePortal><div className="modal-backdrop" onClick={() => !saving && setOpen(false)}><div className="modal bonus-entry-modal" onClick={(event) => event.stopPropagation()}><button className="modal-close" title="Cerrar" onClick={() => setOpen(false)}><X size={18} /></button><div className="modal-icon"><Gift size={20} /></div><h2>Agregar bono</h2><p>Elegí el tipo, indicá el monto y confirmá.</p><label className="modal-field"><span>Tipo</span><select value={recovered ? 'recuperado' : 'otorgado'} onChange={(event) => setRecovered(event.target.value === 'recuperado')}><option value="otorgado">Otorgado</option><option value="recuperado">Recuperado</option></select></label><label className="modal-field"><span>Monto</span><AmountInput value={value} onChange={setValue} /></label><label className="modal-field"><span>Origen</span><select value={platformOrigin} onChange={event => setPlatformOrigin(event.target.value)}><option value="">Sin clasificar</option><option value="1">Ganamos</option><option value="2">MultiPanel</option></select></label><label className="modal-field"><span>Nota</span><input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Nota del bono" /></label><div className="modal-actions"><button className="ghost-button" onClick={() => setOpen(false)}>Cancelar</button><button className="close-button" onClick={save} disabled={saving}>{saving ? 'Guardando...' : 'Guardar'} <Check size={15} /></button></div></div></div></PagePortal>}</section>
}
function EmptyInline({ text }) { return <p className="empty-inline">{text}</p> }
function PanelTitle({ icon: Icon, title, meta, action }) { return <div className="panel-title"><div><Icon size={16} /><h2>{title}</h2>{meta && <small>{meta}</small>}</div>{action && <span className="panel-action">{action}</span>}</div> }

function ColorSelect({ colors = [], value, onChange, ariaLabel, allowNone = false, showHex = true, disabled = false }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const optionRefs = useRef([])
  const selectedColor = colors.find(color => String(color.id) === String(value))
  const options = allowNone ? [{ id: '', nombre: 'Sin color', hex: null }, ...colors] : colors

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsidePointer = event => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    optionRefs.current[0]?.focus()
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [open])

  const handleOptionKeyDown = (event, index) => {
    let nextIndex = index
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % options.length
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + options.length) % options.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = options.length - 1
    else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
      return
    } else return
    event.preventDefault()
    optionRefs.current[nextIndex]?.focus()
  }

  return <div className={`color-select ${open ? 'open' : ''}`} ref={rootRef}>
    <button
      ref={triggerRef}
      type="button"
      className="color-select-trigger"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      disabled={disabled || !options.length}
      onClick={() => setOpen(current => !current)}
      onKeyDown={event => {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
          event.preventDefault()
          setOpen(true)
        }
      }}
    >
      <span className={`color-select-swatch ${selectedColor ? '' : 'empty'}`} style={selectedColor ? { '--swatch-color': selectedColor.hex } : undefined} />
      <span className="color-select-current">{selectedColor?.nombre || (allowNone ? 'Sin color' : 'Elegir color')}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <div className="color-select-menu" role="listbox" aria-label={ariaLabel}>
      {options.map((color, index) => {
        const selected = String(color.id) === String(value)
        return <button
          ref={element => { optionRefs.current[index] = element }}
          type="button"
          role="option"
          aria-selected={selected}
          className={`color-select-option ${selected ? 'selected' : ''}`}
          key={color.id || 'none'}
          onClick={() => {
            onChange(color.id)
            setOpen(false)
            triggerRef.current?.focus()
          }}
          onKeyDown={event => handleOptionKeyDown(event, index)}
        >
          <span className={`color-select-swatch ${color.hex ? '' : 'empty'}`} style={color.hex ? { '--swatch-color': color.hex } : undefined} />
          <span className="color-select-option-name">{color.nombre}</span>
          {showHex && color.hex && <small>{color.hex}</small>}
          {selected && <Check size={13} aria-hidden="true" />}
        </button>
      })}
      {!options.length && <span className="color-select-empty">No hay colores configurados</span>}
    </div>}
  </div>
}

function EmojiSelect({ value = '', onChange, ariaLabel }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const triggerRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsidePointer = event => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [open])

  return <div className={`emoji-select ${open ? 'open' : ''}`} ref={rootRef}>
    <button
      ref={triggerRef}
      type="button"
      className="emoji-select-trigger"
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => setOpen(current => !current)}
    >
      <span className="emoji-select-value">{value || 'Elegir'}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <div className="emoji-select-menu">
      <React.Suspense fallback={<span className="emoji-select-loading">Cargando emojis...</span>}>
        <EmojiPicker
          emojiData={loadSpanishEmojiData}
          emojiStyle="native"
          colorScheme="dark"
          width="100%"
          height={320}
          lazyLoadEmojis
          autoFocusSearch
          labels={{
            searchPlaceholder: 'Buscar emojis...',
            searchLabel: 'Buscar emojis',
            searchClear: 'Limpiar búsqueda',
            searchResultsNone: 'No se encontraron emojis',
            searchResultsOne: '%n emoji encontrado',
            searchResultsMany: '%n emojis encontrados',
            categoryNavigation: 'Categorías de emojis',
            reactions: 'Reacciones',
            expandReactions: 'Mostrar todos los emojis',
            loading: 'Cargando emojis...',
            loadingError: 'No se pudieron cargar los emojis',
            retryLoading: 'Reintentar',
            skinToneNeutral: 'Tono de piel predeterminado',
            skinToneLight: 'Tono de piel claro',
            skinToneMediumLight: 'Tono de piel medio claro',
            skinToneMedium: 'Tono de piel medio',
            skinToneMediumDark: 'Tono de piel medio oscuro',
            skinToneDark: 'Tono de piel oscuro',
          }}
          previewConfig={{ showPreview: false }}
          onEmojiClick={({ emoji }) => {
            onChange(emoji)
            setOpen(false)
            triggerRef.current?.focus()
          }}
        />
      </React.Suspense>
    </div>}
  </div>
}

function ConfigList({ title, items, select }) { return <section className="panel config-list"><div className="panel-title"><h2>{title}</h2><small>{items.length} elementos</small></div>{items.map(item => <div className="config-row" key={item.id || item}><span className="drag">⠿</span><input defaultValue={item.nombre || item} />{select && <select defaultValue="Cobros + retiros"><option>Cobros + retiros</option><option>Solo cobros</option><option>Solo depósito</option></select>}<button className="icon-button"><Trash2 size={14} /></button></div>)}{!items.length && <EmptyInline text="No hay registros configurados." />}<button className="secondary-button"><Plus size={14} /> Agregar</button></section> }

function dateTone(value) {
  if (!value) return 'stale'
  const date = new Date(value)
  const now = new Date()
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (day === today) return 'today'
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  yesterday.setDate(yesterday.getDate() - 1)
  if (day === yesterday.getTime()) return 'yesterday'
  return 'stale'
}

function dateInputValue(value) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function latestLogisticsReset(row) {
  if (row.ultimo_reinicio_general) return row.ultimo_reinicio_general
  const dates = [row.ultimo_reinicio_cobros, row.ultimo_reinicio_retiros].filter(Boolean)
  return dates.sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0] || null
}

function logisticsDateLabel(value) {
  return value ? new Date(value).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : 'dd/mm/aaaa --:--'
}

function LiveLogistics({ data, setToast, onSaved }) {
  const [filter, setFilter] = useState('')
  const [addingAccount, setAddingAccount] = useState('')
  const [draggedId, setDraggedId] = useState(null)
  const [notes, setNotes] = useState({})
  const [flagOverrides, setFlagOverrides] = useState({})
  const [resetOverrides, setResetOverrides] = useState({})
  const [saving, setSaving] = useState(false)
  const dateInputRefs = useRef({})
  const allRows = [...(data.logistics || [])].sort((left, right) => (Number(left.num_orden) || Number.MAX_SAFE_INTEGER) - (Number(right.num_orden) || Number.MAX_SAFE_INTEGER) || Number(left.id) - Number(right.id))
  const activeRows = allRows.filter(row => !row.is_off)
  const hiddenRows = allRows.filter(row => row.is_off)
  const linkedShiftIds = new Set(allRows.map(row => String(row.cuenta_x_turno_id)))
  const accountOptions = [...(data.accounts || [])]
    .filter(link => {
      const type = (data.accountTypes || []).find(item => String(item.id) === String(link.cuentas?.tipo_cuenta_id))
      const isBoxScoped = !type?.es_deposito && !type?.es_compartido && !type?.ahorro
      return !linkedShiftIds.has(String(link.id))
        && (isBoxScoped ? link.caja_activa : link.cuentas?.activa !== false)
    })
    .sort((left, right) => Number(left.cuentas?.billeteras?.id || 0) - Number(right.cuentas?.billeteras?.id || 0) || Number(left.cuentas?.id || left.cuenta_id) - Number(right.cuentas?.id || right.cuenta_id))
  const filteredRows = activeRows.filter(row => {
    const account = row.cuentas_x_turno?.cuentas
    const text = `${account?.titulares?.nombre || ''} ${account?.billeteras?.nombre || ''}`
    return text.toLocaleLowerCase('es').includes(filter.trim().toLocaleLowerCase('es'))
  })
  const groups = [
    { key: 'normal', title: 'Billeteras normales', matches: account => !account?.accountType?.es_deposito && !account?.accountType?.es_compartido && !account?.accountType?.ahorro },
    { key: 'deposit', title: 'Billeteras depósitos', matches: account => account?.accountType?.es_deposito },
    { key: 'shared', title: 'Billeteras compartidas', matches: account => account?.accountType?.es_compartido },
    { key: 'saving', title: 'Billeteras ahorro', matches: account => account?.accountType?.ahorro },
  ].map(group => ({
    ...group,
    rows: filteredRows.filter(row => {
      const account = row.cuentas_x_turno?.cuentas
      const type = (data.accountTypes || []).find(item => String(item.id) === String(account?.tipo_cuenta_id))
      return group.matches({ ...account, accountType: type })
    }),
  }))

  useEffect(() => {
    setNotes(Object.fromEntries((data.logistics || []).map(row => [row.id, row.aclaracion || ''])))
    setFlagOverrides({})
    setResetOverrides({})
  }, [data.logistics])

  const addAccount = async event => {
    const accountShiftId = event.target.value
    if (!accountShiftId || !data.shift?.id) return
    setAddingAccount(accountShiftId)
    try {
      await createLogisticsLine(data.shift.id, Number(accountShiftId), allRows.length + 1)
      setToast('Billetera agregada a logística')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo agregar la billetera')
    } finally {
      setAddingAccount('')
    }
  }

  const toggleHidden = async row => {
    try {
      await updateLogisticsLine(row.id, { is_off: !row.is_off })
      setToast(row.is_off ? 'Billetera activada en logística' : 'Billetera ocultada')
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo actualizar la billetera')
    }
  }

  const saveNote = async row => {
    const value = notes[row.id] || ''
    if (value === (row.aclaracion || '')) return
    try {
      await updateLogisticsLine(row.id, { aclaracion: value || null })
      await onSaved()
    } catch (error) {
      setNotes(current => ({ ...current, [row.id]: row.aclaracion || '' }))
      setToast(error.message || 'No se pudo guardar la aclaración')
    }
  }

  const toggleActivity = async (row, accountLink, field, checked) => {
    const timestampField = field === 'cobros' ? 'ultimo_reinicio_cobros' : 'ultimo_reinicio_retiros'
    const now = new Date().toISOString()
    const previousChecked = Boolean(accountLink?.[field])
    setFlagOverrides(current => ({
      ...current,
      [row.id]: { ...current[row.id], [field]: checked },
    }))
    if (checked) {
      setResetOverrides(current => ({
        ...current,
        [row.id]: {
          [timestampField]: now,
          ultimo_reinicio_general: now,
        },
      }))
    }
    try {
      await updateAccountFlags(accountLink.id, field, checked)
      void onSaved()
    } catch (error) {
      setFlagOverrides(current => ({
        ...current,
        [row.id]: { ...current[row.id], [field]: previousChecked },
      }))
      setResetOverrides(current => {
        const next = { ...current }
        delete next[row.id]
        return next
      })
      setToast(error.message || 'No se pudo actualizar el estado de la billetera')
    }
  }

  const saveGeneralReset = async (row, value) => {
    try {
      await updateLogisticsLine(row.id, { ultimo_reinicio_general: value ? new Date(value).toISOString() : null })
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el último reinicio')
    }
  }

  const reorderRows = async (sourceId, targetId, targetGroup, insertAfter) => {
    if (!sourceId || sourceId === targetId) return
    const sourceGroup = groups.find(group => group.rows.some(row => String(row.id) === sourceId))
    if (!sourceGroup || sourceGroup.key !== targetGroup) return
    const nextGroupRows = [...sourceGroup.rows]
    const fromIndex = nextGroupRows.findIndex(row => String(row.id) === sourceId)
    const toIndex = nextGroupRows.findIndex(row => String(row.id) === String(targetId))
    if (fromIndex < 0 || toIndex < 0) return
    const [moved] = nextGroupRows.splice(fromIndex, 1)
    const insertionIndex = toIndex + (insertAfter ? 1 : 0) - (fromIndex < toIndex + (insertAfter ? 1 : 0) ? 1 : 0)
    nextGroupRows.splice(insertionIndex, 0, moved)
    const reorderedGroupIds = new Set(nextGroupRows.map(row => row.id))
    const nextRows = []
    let nextGroupIndex = 0
    activeRows.forEach(row => {
      if (reorderedGroupIds.has(row.id)) nextRows.push(nextGroupRows[nextGroupIndex++])
      else nextRows.push(row)
    })
    setSaving(true)
    try {
      await Promise.all([
        ...nextRows.map((row, index) => updateLogisticsLine(row.id, { num_orden: index + 1 })),
        ...hiddenRows.map((row, index) => updateLogisticsLine(row.id, { num_orden: nextRows.length + index + 1 })),
      ])
      await onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el orden de logística')
    } finally {
      setSaving(false)
      setDraggedId(null)
    }
  }

  const renderRow = (row, groupKey) => {
    const accountLink = row.cuentas_x_turno
    const account = accountLink?.cuentas
    const effectiveRow = { ...row, ...resetOverrides[row.id] }
    const latestReset = latestLogisticsReset(effectiveRow)
    const effectiveCobros = flagOverrides[row.id]?.cobros ?? Boolean(accountLink?.cobros)
    const effectiveRetiros = flagOverrides[row.id]?.retiros ?? Boolean(accountLink?.retiros)
    const accountType = (data.accountTypes || []).find(type => String(type.id) === String(account?.tipo_cuenta_id))
    const useVisible = Boolean(accountType?.cobros)
    const paymentsVisible = Boolean(accountType?.retiros)
    const displayDate = value => <time className="logistics-date">{logisticsDateLabel(value)}</time>
    return <div className={`logistics-data-row reset-${dateTone(latestReset)} ${draggedId === row.id ? 'dragging' : ''}`} key={row.id} onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault()
      const sourceId = event.dataTransfer.getData('text/plain')
      const bounds = event.currentTarget.getBoundingClientRect()
      void reorderRows(sourceId, row.id, groupKey, event.clientY >= bounds.top + bounds.height / 2)
    }}>
      <span className="logistics-drag-handle" title="Arrastrar para ordenar" draggable={!saving} onDragStart={event => {
        setDraggedId(row.id)
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(row.id))
      }} onDragEnd={() => setDraggedId(null)}><GripVertical size={14} /></span>
      <div className="logistics-activity-cell">
        {useVisible && <label title="En uso"><input type="checkbox" aria-label={`En uso ${account?.titulares?.nombre} · ${account?.billeteras?.nombre}`} checked={effectiveCobros} onChange={event => toggleActivity(row, accountLink, 'cobros', event.target.checked)} /></label>}
      </div>
      <div className="logistics-activity-cell logistics-payments-cell">
        {paymentsVisible && <label title="Pagos"><input type="checkbox" aria-label={`Pagos ${account?.titulares?.nombre} · ${account?.billeteras?.nombre}`} checked={effectiveRetiros} onChange={event => toggleActivity(row, accountLink, 'retiros', event.target.checked)} /></label>}
      </div>
      <strong className="logistics-holder">{account?.titulares?.nombre || 'Sin titular'}</strong>
      <strong className="logistics-wallet">{account?.billeteras?.nombre || 'Sin billetera'}</strong>
      <input className="logistics-note" aria-label={`Aclaración ${account?.titulares?.nombre} · ${account?.billeteras?.nombre}`} value={notes[row.id] ?? row.aclaracion ?? ''} onChange={event => setNotes(current => ({ ...current, [row.id]: event.target.value }))} onBlur={() => saveNote(row)} />
      <div className="logistics-reset-cell">{displayDate(effectiveRow.ultimo_reinicio_cobros)}</div>
      <div className="logistics-reset-cell">{displayDate(effectiveRow.ultimo_reinicio_retiros)}</div>
      <span className="logistics-date stale">-</span>
      <div className={`logistics-last-reset ${dateTone(latestReset)}`}>
        {displayDate(latestReset)}
        <input ref={element => { dateInputRefs.current[row.id] = element }} className="logistics-date-picker" type="datetime-local" aria-label={`Editar último reinicio ${account?.titulares?.nombre} · ${account?.billeteras?.nombre}`} value={dateInputValue(latestReset)} onChange={event => saveGeneralReset(row, event.target.value)} />
        <button type="button" className="logistics-date-button" title="Editar último reinicio" aria-label="Editar último reinicio" onClick={() => {
          const input = dateInputRefs.current[row.id]
          if (input?.showPicker) input.showPicker()
          else input?.click()
        }}><CalendarDays size={14} /></button>
      </div>
      <button type="button" className="icon-button logistics-hide-button" title="Ocultar billetera" aria-label={`Ocultar ${account?.titulares?.nombre} · ${account?.billeteras?.nombre}`} onClick={() => toggleHidden(row)}><EyeOff size={14} /></button>
    </div>
  }

  return <section className="panel logistics-page">
    <PanelTitle icon={WalletCards} title="Ruta de cuentas" action={<select className="logistics-add-select" aria-label="Agregar billetera a logística" value="" onChange={addAccount} disabled={Boolean(addingAccount)}>
      <option value="">{addingAccount ? 'Agregando...' : 'Agregar billetera...'}</option>
      {accountOptions.map(link => <option value={link.id} key={link.id}>{link.cuentas?.titulares?.nombre || 'Sin titular'} · {link.cuentas?.billeteras?.nombre || 'Sin billetera'}</option>)}
    </select>} />
    <div className="search-line wide"><Search size={14} /><input placeholder="Filtrar titular o billetera" value={filter} onChange={event => setFilter(event.target.value)} /></div>
    <div className="logistics-grid-scroll">
      <div className="logistics-grid">
        <div className="logistics-grid-head">
          <span aria-label="Orden" />
          <span>En uso</span><span>Pagos</span><span>Cuenta</span><span>Billetera</span><span>Aclaración</span>
          <span>Último R. Uso</span><span>Último R. Retiros</span><span>Último R. Caja</span><span>Último Reinicio</span><span />
        </div>
        {groups.map(group => group.rows.length > 0 && <section className="logistics-group" key={group.key}>
          <h3>{group.title}</h3>
          {group.rows.map(row => renderRow(row, group.key))}
        </section>)}
        {!activeRows.length && <EmptyInline text="Agregá billeteras para organizar la logística del turno." />}
        {activeRows.length > 0 && !filteredRows.length && <EmptyInline text="No hay billeteras que coincidan con la búsqueda." />}
      </div>
    </div>
    {hiddenRows.length > 0 && <div className="logistics-hidden">
      <span>Ocultas</span>
      {hiddenRows.map(row => {
        const account = row.cuentas_x_turno?.cuentas
        return <button type="button" key={row.id} onClick={() => toggleHidden(row)} title="Volver a activar billetera"><Eye size={12} /> × {account?.titulares?.nombre || 'Sin titular'} · {account?.billeteras?.nombre || 'Sin billetera'}</button>
      })}
    </div>}
  </section>
}

function LiveUsersView({ users, boxes, selectedBoxId, onCreate, onEdit, onSaved, setToast }) {
  const [expanded, setExpanded] = useState(null)
  const [search, setSearch] = useState('')
  const [boxFilters, setBoxFilters] = useState(null)
  const activeBoxFilters = boxFilters ?? (selectedBoxId == null ? [] : [String(selectedBoxId)])
  const allBoxesSelected = boxes.length > 0 && activeBoxFilters.length === boxes.length
  const boxFilteredUsers = users.filter(user => !activeBoxFilters.length
    || user.paneles_x_usuario?.some(link => activeBoxFilters.includes(String(link.caja_id))))
  const matchingUsers = boxFilteredUsers.filter(user => [
    ...(user.nombres_usuario || []).map(item => item.nombre),
    ...(user.telefonos_usuario || []).map(item => item.numero),
    ...(user.titulares_usuario || []).map(item => item.nombre),
  ].join(' ').toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')))
  const emptyTitle = !users.length
    ? 'Todavía no hay usuarios'
    : search.trim()
      ? 'No encontramos coincidencias'
      : !activeBoxFilters.length
        ? 'No hay usuarios para mostrar'
        : 'Sin usuarios en las cajas seleccionadas'
  const emptyDescription = !users.length
    ? 'Creá el primer registro para empezar a organizar tus usuarios.'
    : search.trim()
      ? 'Probá con otro nombre, teléfono o titular.'
      : !activeBoxFilters.length
        ? 'No hay usuarios registrados para mostrar.'
        : 'Podés cambiar de caja o ver el registro completo.'
  const userCountLabel = `${matchingUsers.length} ${matchingUsers.length === 1 ? 'usuario' : 'usuarios'}`

  return <section className="panel directory">
    <header className="directory-header">
      <div className="directory-header-title">
        <span className="directory-header-icon"><Users size={17} /></span>
        <span><h2>Usuarios</h2><small>Registro general de usuarios</small></span>
      </div>
      <div className="directory-header-actions">
        <div className="directory-header-filters">
          <div className="search-line directory-search-line"><Search size={14} /><input aria-label="Buscar usuario" placeholder="Buscar usuario" value={search} onChange={event => setSearch(event.target.value)} /></div>
          <fieldset className="directory-box-filter">
            <legend className="sr-only">Filtrar usuarios por caja</legend>
            <div className="directory-box-filter-options">
              <label className={`user-choice directory-box-choice ${allBoxesSelected ? 'selected' : ''}`}>
                <input type="checkbox" checked={allBoxesSelected} disabled={!boxes.length} onChange={event => setBoxFilters(event.target.checked ? boxes.map(box => String(box.id)) : [])} />
                <span>Todos</span>
              </label>
              {boxes.map(box => <label className={`user-choice directory-box-choice ${activeBoxFilters.includes(String(box.id)) ? 'selected' : ''}`} key={box.id} style={{ '--choice-color': box.colores?.hex || 'var(--line)' }}>
                <input type="checkbox" checked={activeBoxFilters.includes(String(box.id))} onChange={event => setBoxFilters(current => {
                  const active = current ?? (selectedBoxId == null ? [] : [String(selectedBoxId)])
                  return event.target.checked
                    ? [...new Set([...active, String(box.id)])]
                    : active.filter(id => id !== String(box.id))
                })} />
                <span>{box.nombre}</span>
              </label>)}
            </div>
          </fieldset>
        </div>
        <span className="directory-count">{userCountLabel}</span>
        <button type="button" className="primary-button" onClick={onCreate}><Plus size={14} /> Nuevo usuario</button>
      </div>
    </header>
    {!!matchingUsers.length && <div className="directory-list-head" aria-hidden="true">
      <span />
      <span>Usuario</span>
      <span>Titulares</span>
      <span>Teléfonos</span>
      <span>Cajas</span>
      <span>Paneles</span>
      <span>Categorías</span>
      <span />
    </div>}
    {matchingUsers.map(user => {
      const name = (user.nombres_usuario || []).map(item => item.nombre).filter(Boolean).join(' / ') || `Usuario #${user.id}`
      const isExpanded = expanded === user.id
      const panelNames = [...new Set((user.paneles_x_usuario || []).map(link => {
        const panelName = link.paneles?.nombre
        const boxName = link.cajas?.nombre
        return panelName && boxName ? `${boxName} - ${panelName}` : panelName
      }).filter(Boolean))]
      return <div className={`directory-row ${isExpanded ? 'expanded' : ''}`} key={user.id}>
        <button type="button" className="expand-button" aria-label={`${isExpanded ? 'Contraer' : 'Expandir'} ${name}`} onClick={() => setExpanded(isExpanded ? null : user.id)}>{isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
        <div className="directory-user-heading">
          <span className="directory-avatar"><UserRound size={15} /></span>
          <span><b className={user.bloqueado ? 'blocked' : ''}>{name}</b><small>Alta {new Date(user.fecha_creacion).toLocaleDateString('es-AR')}</small></span>
        </div>
        <div className="tags">{user.titulares_usuario?.length ? user.titulares_usuario.map(holder => <span key={holder.id}>{holder.nombre}</span>) : <small className="directory-muted">Sin titular</small>}</div>
        <div className="directory-user-phones">{user.telefonos_usuario?.length ? user.telefonos_usuario.map(phone => <span key={phone.id}>{phone.numero}</span>) : <small className="directory-muted">Sin teléfono</small>}</div>
        <div className="directory-user-boxes">{[...new Set(user.paneles_x_usuario?.map(link => link.cajas?.nombre).filter(Boolean))].map(boxName => <span key={boxName}>{boxName}</span>)}</div>
        <div className="directory-user-panels">{panelNames.length ? panelNames.map(panelName => <span key={panelName}>{panelName}</span>) : <small className="directory-muted">Sin panel</small>}</div>
        <div className="directory-user-categories">{(user.categorias_x_usuario || []).map(link => {
          const category = link.categorias_usuario
          if (!category) return null
          return <span className="directory-category-chip" key={category.id} style={{ '--category-color': category.colores?.hex || 'var(--line)' }}>
            <i aria-hidden="true" />
            {category.emote_tipo && <span>{category.emote_tipo}</span>}
            <span>{category.nombre}</span>
          </span>
        })}</div>
        <div className="directory-row-actions">
          <button type="button" className="icon-button" aria-label={`Editar ${name}`} title={`Editar ${name}`} onClick={() => onEdit(user)}><Pencil size={14} /></button>
          <button
            type="button"
            className={`icon-button directory-block-button ${user.bloqueado ? 'blocked' : ''}`}
            aria-label={user.bloqueado ? `Desbloquear ${name}` : `Bloquear ${name}`}
            title={user.bloqueado ? 'Desbloquear usuario' : 'Bloquear usuario'}
            onClick={async () => {
              const nextBlocked = !user.bloqueado
              const action = nextBlocked ? 'bloquear' : 'desbloquear'
              if (!window.confirm(`¿Querés ${action} a "${name}"?`)) return
              try {
                await setUserBlocked(user.id, nextBlocked)
                await onSaved()
                setToast(nextBlocked ? 'Usuario bloqueado' : 'Usuario desbloqueado')
              } catch (error) {
                setToast(error.message || `No se pudo ${action} al usuario`)
              }
            }}
          >{user.bloqueado ? <LockKeyholeOpen size={14} /> : <LockKeyhole size={14} />}</button>
        </div>
        {isExpanded && <div className="user-detail">
          <label>Nombres<input value={(user.nombres_usuario || []).map(item => item.nombre).join(', ')} readOnly /></label>
          <label>Teléfonos<input value={(user.telefonos_usuario || []).map(item => item.numero).join(', ')} readOnly /></label>
          <label>Titulares<input value={(user.titulares_usuario || []).map(item => item.nombre).join(', ')} readOnly /></label>
          <label>Cajas<input value={[...new Set((user.paneles_x_usuario || []).map(link => link.cajas?.nombre).filter(Boolean))].join(', ')} readOnly /></label>
          <label>Paneles<input value={(user.paneles_x_usuario || []).map(link => link.paneles?.nombre && link.cajas?.nombre ? `${link.cajas.nombre} - ${link.paneles.nombre}` : link.paneles?.nombre).filter(Boolean).join(', ')} readOnly /></label>
          <label>Categorías<input value={(user.categorias_x_usuario || []).map(link => link.categorias_usuario?.nombre).filter(Boolean).join(', ')} readOnly /></label>
          <label>Plataformas<input value={(user.subplataformas_x_usuario || []).map(link => link.subplataformas?.plataformas?.nombre && link.subplataformas?.nombre ? `${link.subplataformas.plataformas.nombre} · ${link.subplataformas.nombre}` : link.subplataformas?.nombre).filter(Boolean).join(', ')} readOnly /></label>
        </div>}
      </div>
    })}
    {!matchingUsers.length && <div className="directory-empty">
      <span className="directory-empty-icon"><UserRound size={20} /></span>
      <strong>{emptyTitle}</strong>
      <p>{emptyDescription}</p>
      {!users.length
        ? <button type="button" className="primary-button" onClick={onCreate}><Plus size={14} /> Crear usuario</button>
        : search.trim()
          ? <button type="button" className="secondary-button" onClick={() => setSearch('')}>Limpiar búsqueda</button>
          : activeBoxFilters.length > 0 && <button type="button" className="secondary-button" onClick={() => setBoxFilters([])}>Ver todas las cajas</button>}
    </div>}
  </section>
}

function UserCreateModal({ boxes, panels, userCategories, platforms, subplatforms, user = null, onClose, onSaved, setToast }) {
  const namesForUser = user?.nombres_usuario?.map(item => item.nombre).filter(Boolean)
  const phonesForUser = user?.telefonos_usuario?.map(item => item.numero).filter(Boolean)
  const holdersForUser = user?.titulares_usuario?.map(item => item.nombre).filter(Boolean)
  const [names, setNames] = useState(() => namesForUser?.length ? namesForUser : [''])
  const [phones, setPhones] = useState(() => phonesForUser?.length ? phonesForUser : [''])
  const [holders, setHolders] = useState(() => holdersForUser?.length ? holdersForUser : [''])
  const [createdAt, setCreatedAt] = useState(() => {
    if (!user?.fecha_creacion) return currentDateTimeInput()
    const date = new Date(user.fecha_creacion)
    if (Number.isNaN(date.getTime())) return currentDateTimeInput()
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  })
  const [panelIds, setPanelIds] = useState(() => (user?.paneles_x_usuario || []).map(link => String(link.panel_id)).filter(id => id !== 'null' && id !== 'undefined'))
  const [boxIds, setBoxIds] = useState(() => [...new Set((user?.paneles_x_usuario || []).map(link => String(link.caja_id)))])
  const [categoryIds, setCategoryIds] = useState(() => (user?.categorias_x_usuario || []).map(link => String(link.categoria_id)))
  const [subplatformIds, setSubplatformIds] = useState(() => (user?.subplataformas_x_usuario || []).map(link => String(link.subplataforma_id)))
  const [saving, setSaving] = useState(false)

  const updateList = (setter, index, value) => setter(current => current.map((item, itemIndex) => itemIndex === index ? value : item))
  const removeListItem = (setter, index) => setter(current => current.filter((_, itemIndex) => itemIndex !== index))
  const toggleBox = (box, checked) => {
    const id = String(box.id)
    setBoxIds(current => checked ? [...new Set([...current, id])] : current.filter(item => item !== id))
    if (!checked) {
      const removedPanelIds = panels.filter(panel => String(panel.caja_id) === id).map(panel => String(panel.id))
      setPanelIds(current => current.filter(panelId => !removedPanelIds.includes(panelId)))
    }
    if (!checked) {
      const removedSubplatformIds = subplatforms
        .filter(subplatform => String(platforms.find(platform => String(platform.id) === String(subplatform.plataforma_id))?.caja_id) === id)
        .map(subplatform => String(subplatform.id))
      setSubplatformIds(current => current.filter(subplatformId => !removedSubplatformIds.includes(subplatformId)))
    }
  }
  const toggleSubplatform = (id, checked) => {
    const normalizedId = String(id)
    setSubplatformIds(current => checked ? [...new Set([...current, normalizedId])] : current.filter(item => item !== normalizedId))
  }
  const togglePanel = (panel, checked) => {
    const panelId = String(panel.id)
    setPanelIds(current => checked ? [...new Set([...current, panelId])] : current.filter(item => item !== panelId))
    if (checked) setBoxIds(current => [...new Set([...current, String(panel.caja_id)])])
  }

  const renderTextList = (title, values, setter, placeholder, maxLength, addLabel, required = false) => <div className="user-form-list">
    <span className="user-form-label">{title}</span>
    {values.map((value, index) => <div className="user-form-list-row" key={`${title}-${index}`}>
      <input
        aria-label={`${title} ${index + 1}`}
        placeholder={`${placeholder}${required && index === 0 ? ' *' : ''}`}
        value={value}
        maxLength={maxLength}
        required={required && index === 0}
        disabled={saving}
        onChange={event => updateList(setter, index, event.target.value)}
      />
      {values.length > 1 && <button type="button" className="icon-button" aria-label={`Quitar ${title.toLowerCase()} ${index + 1}`} disabled={saving} onClick={() => removeListItem(setter, index)}><X size={14} /></button>}
    </div>)}
    <button type="button" className="user-add-field" disabled={saving} onClick={() => setter(current => [...current, ''])}><Plus size={14} /> Agregar {addLabel}</button>
  </div>

  const submit = async event => {
    event.preventDefault()
    setSaving(true)
    try {
      if (user) {
        await updateUser({ userId: user.id, names, phones, holders, createdAt, panelIds, boxIds, categoryIds, subplatformIds })
      } else {
        await createUser({ names, phones, holders, createdAt, panelIds, boxIds, categoryIds, subplatformIds })
      }
      await onSaved()
      onClose()
      setToast(user ? 'Usuario actualizado' : 'Usuario guardado')
    } catch (error) {
      setToast(error.message || 'No se pudo guardar el usuario')
    } finally {
      setSaving(false)
    }
  }

  return <div className="modal-backdrop user-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose() }}>
    <form className="modal user-form-modal" role="dialog" aria-modal="true" aria-label={user ? 'Editar usuario' : 'Nuevo usuario'} onSubmit={submit}>
      <header>
        <div className="modal-icon"><UserRound size={20} /></div>
        <div><h2>{user ? 'Editar usuario' : 'Nuevo usuario'}</h2><p>Solo el nombre de usuario es obligatorio.</p></div>
        <button type="button" className="modal-close" title="Cerrar" aria-label="Cerrar" disabled={saving} onClick={onClose}><X size={17} /></button>
      </header>
      <div className="user-form-fields">
        {renderTextList('NOMBRE DE USUARIO *', names, setNames, 'Nombre de usuario', 150, 'nombre de usuario', true)}
        {renderTextList('NÚMERO DE TELÉFONO', phones, setPhones, 'Número de teléfono', 50, 'número de teléfono')}
        {renderTextList('TITULAR', holders, setHolders, 'Titular', 150, 'titular')}
        <label className="user-form-created"><span>FECHA CREACIÓN</span><input type="datetime-local" value={createdAt} disabled={saving} onChange={event => setCreatedAt(event.target.value)} /></label>
        <fieldset className="user-form-boxes"><legend>CAJAS</legend>
          {boxes.map(box => <label className={`user-choice ${boxIds.includes(String(box.id)) ? 'selected' : ''}`} key={box.id} style={{ '--choice-color': box.colores?.hex || 'var(--line)' }}><input type="checkbox" checked={boxIds.includes(String(box.id))} disabled={saving} onChange={event => toggleBox(box, event.target.checked)} /><span>{box.nombre}</span></label>)}
          {!boxes.length && <small>No hay cajas configuradas.</small>}
        </fieldset>
        <fieldset className="user-form-panels"><legend>PANELES</legend>
          {panels.filter(panel => boxIds.includes(String(panel.caja_id))).map(panel => {
            const box = boxes.find(item => String(item.id) === String(panel.caja_id))
            return <label className={`user-choice user-panel-choice ${panelIds.includes(String(panel.id)) ? 'selected' : ''}`} key={panel.id} style={{ '--choice-color': box?.colores?.hex || 'var(--line)' }}>
              <input type="checkbox" checked={panelIds.includes(String(panel.id))} disabled={saving} onChange={event => togglePanel(panel, event.target.checked)} />
              <span>{box ? `${box.nombre} - ${panel.nombre}` : panel.nombre}</span>
            </label>
          })}
          {!boxIds.length && <small>Seleccioná una caja para ver sus paneles.</small>}
          {!!boxIds.length && !panels.some(panel => boxIds.includes(String(panel.caja_id))) && <small>No hay paneles configurados para las cajas seleccionadas.</small>}
        </fieldset>
        <fieldset className="user-form-categories"><legend>CATEGORÍAS</legend>
          {userCategories.map(category => <label className={`user-choice user-category-choice ${categoryIds.includes(String(category.id)) ? 'selected' : ''}`} key={category.id} style={{ '--choice-color': category.colores?.hex || 'var(--line)' }}>
            <input type="checkbox" checked={categoryIds.includes(String(category.id))} disabled={saving} onChange={event => setCategoryIds(current => event.target.checked
              ? [...new Set([...current, String(category.id)])]
              : current.filter(id => id !== String(category.id)))} />
            {category.emote_tipo && <span className="user-category-emoji">{category.emote_tipo}</span>}
            <span>{category.nombre}</span>
          </label>)}
          {!userCategories.length && <small>No hay categorías configuradas.</small>}
        </fieldset>
        <fieldset className="user-form-platforms"><legend>PLATAFORMAS</legend>
          {platforms.filter(platform => boxIds.includes(String(platform.caja_id))).map(platform => {
            const children = subplatforms.filter(item => String(item.plataforma_id) === String(platform.id))
            return children.length > 0 && <div className="user-platform-group" key={platform.id}>
              <strong>{platform.nombre}</strong>
              {children.map(subplatform => <label className="user-choice" key={subplatform.id}><input type="checkbox" checked={subplatformIds.includes(String(subplatform.id))} disabled={saving} onChange={event => toggleSubplatform(subplatform.id, event.target.checked)} /><span>{subplatform.nombre}</span></label>)}
            </div>
          })}
          {!boxIds.length && <small>Seleccioná una caja para ver sus plataformas.</small>}
          {boxIds.length > 0 && !platforms.some(platform => boxIds.includes(String(platform.caja_id)) && subplatforms.some(item => String(item.plataforma_id) === String(platform.id))) && <small>No hay plataformas configuradas para las cajas seleccionadas.</small>}
        </fieldset>
      </div>
      <footer>
        <button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Guardando...' : user ? 'Guardar cambios' : 'Guardar'} <Check size={14} /></button>
      </footer>
    </form>
  </div>
}

function accountTypeFlagsAfterToggle(type, field, enabled) {
  const flags = {
    shared: Boolean(type.es_compartido),
    deposit: Boolean(type.es_deposito),
    saving: Boolean(type.ahorro),
  }
  flags[field] = enabled
  if (enabled) {
    Object.keys(flags).forEach(key => {
      if (key !== field) flags[key] = false
    })
  }
  return flags
}

function CloseAndStartShiftModal({ data, boxId, pendingDatabaseWrites, onPrepareClose, onClose, onClosed, setToast }) {
  const [closing, setClosing] = useState(false)
  const currentShift = data.shift
  const pendingTasks = (data.tasks || []).filter(task => !task.completada && !task.ignorada && !task.eliminada)
  const targetBoxId = boxId ?? currentShift?.caja_id
  const shiftTypes = (data.shiftTypes || []).filter((type) => String(type.caja_id) === String(targetBoxId))
  const shiftDays = (data.shiftDays || []).filter((day) => shiftTypes.some((type) => String(type.id) === String(day.tipo_turno_id)))
  const currentDay = shiftDays.find((day) => String(day.id) === String(currentShift?.dias_turno?.id)) || currentShift?.dias_turno
  const closingAmount = getShiftCashTotal(data)
  const currentShiftTypeName = shiftTypes.find((type) => String(type.id) === String(currentDay?.tipo_turno_id))?.nombre
    || currentDay?.tipos_turno?.nombre
    || currentDay?.nombre
  let nextShiftChoice = null
  let scheduleError = ''
  try {
    if (!currentShift?.abierto) throw new Error('No hay un turno abierto para cerrar.')
    if (targetBoxId == null) throw new Error('Seleccioná una caja para cerrar el turno.')
    if (!currentDay) throw new Error('No se pudo identificar el turno actual.')
    const nextDay = findNextShiftDay(shiftDays, currentDay)
    const matchingShiftType = shiftTypes.find((type) => String(type.id) === String(nextDay.tipo_turno_id))
    nextShiftChoice = {
      dayId: nextDay.id,
      name: matchingShiftType?.nombre || nextDay.nombre || 'Turno siguiente',
      date: ['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom'][Number(nextDay.dia_semana) - 1] || '',
    }
  } catch (error) {
    scheduleError = error.message || 'No se pudo determinar el siguiente turno.'
  }

  const submit = async (event) => {
    event.preventDefault()
    if (scheduleError || !nextShiftChoice || !currentShift?.id) {
      setToast(scheduleError || 'No se pudo determinar el siguiente turno.')
      return
    }

    setClosing(true)
    try {
      await waitForPendingDatabaseWrites()
      const freshData = await onPrepareClose(targetBoxId, currentShift.id)
      const finalAmount = getShiftCashTotal(freshData)
      await closeAndStartNextShift({
        shiftId: currentShift.id,
        dayId: nextShiftChoice.dayId,
        finalAmount,
        startedAt: new Date().toISOString(),
      })
      setToast(`Caja cerrada; turno ${nextShiftChoice.name} abierto`)
      onClosed(targetBoxId)
    } catch (error) {
      setToast(error.message || 'No se pudo cerrar la caja y abrir el siguiente turno.')
    } finally {
      setClosing(false)
    }
  }

  return <div className="modal-backdrop shift-close-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !closing) onClose()
  }}>
    <form className="modal shift-close-modal" role="dialog" aria-modal="true" aria-labelledby="close-shift-title" onSubmit={submit}>
      <header className="shift-close-header">
        <span className="shift-close-icon"><ArrowRight size={20} /></span>
        <div><h2 id="close-shift-title">¿Cerrar caja y abrir el siguiente turno?</h2><p>El turno actual quedará guardado en el historial y el nuevo heredará los saldos, fichas, notas y logística. La publicidad se hereda de noche a mañana y de mañana a tarde; de tarde a noche comienza en cero. Las tareas activas se crearán nuevamente, sin completar y sin sus montos ni notas.</p></div>
        <button type="button" className="modal-close" title="Cancelar" aria-label="Cancelar" onClick={onClose} disabled={closing}><X size={17} /></button>
      </header>
      {scheduleError
        ? <p className="shift-close-error">{scheduleError}</p>
        : <div className="shift-close-summary">
          <span>Turno actual</span><strong>{currentShiftTypeName || 'Turno actual'}</strong>
          <ArrowRight size={15} aria-hidden="true" />
          <span>Siguiente turno</span><strong>{nextShiftChoice.name} · {nextShiftChoice.date}</strong>
        </div>}
      {pendingTasks.length > 0 && <div className="shift-close-task-warning" role="alert">
        <strong>Quedan {pendingTasks.length} {pendingTasks.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}</strong>
        <ul>{pendingTasks.map(task => <li key={task.id}>{task.titulo}</li>)}</ul>
        <small>Revisá la lista antes de continuar. Podés cerrar la caja aunque queden tareas pendientes.</small>
      </div>}
      <div className="shift-close-cash">
        <span>Caja final e inicial del siguiente turno</span>
        <strong>{moneyWithCents.format(closingAmount)}</strong>
      </div>
      <footer className="shift-close-actions">
        <button type="button" className="secondary-button" onClick={onClose} disabled={closing}>Cancelar</button>
        <button type="submit" className="shift-close-confirm" disabled={closing || pendingDatabaseWrites > 0 || Boolean(scheduleError)}>{closing ? 'Cerrando...' : pendingDatabaseWrites > 0 ? 'Esperando guardados...' : 'Cerrar caja'} <ArrowRight size={15} /></button>
      </footer>
    </form>
  </div>
}

function ShiftCloseModal({ data, boxId, onClose, onClosed, setToast }) {
  const [closing, setClosing] = useState(false)
  const currentShift = data.shift
  const targetBoxId = boxId ?? currentShift?.caja_id
  const shiftTypes = (data.shiftTypes || []).filter((type) => String(type.caja_id) === String(targetBoxId))
  const shiftDays = (data.shiftDays || []).filter((day) => shiftTypes.some((type) => String(type.id) === String(day.tipo_turno_id)))
  const currentDay = shiftDays.find((day) => String(day.id) === String(currentShift?.dias_turno?.id)) || currentShift?.dias_turno
  const currentShiftTypeName = shiftTypes.find((type) => String(type.id) === String(currentDay?.tipo_turno_id))?.nombre
    || currentDay?.tipos_turno?.nombre
    || currentDay?.nombre
  const now = new Date()
  let currentTimeShiftChoice = null
  let scheduleError = ''
  try {
    if (targetBoxId == null) throw new Error('Seleccioná una caja para crear el turno')
    const matchingDay = findCurrentShiftDay(shiftDays, now)
    const matchingShiftType = shiftTypes.find((type) => String(type.id) === String(matchingDay.tipo_turno_id))
    currentTimeShiftChoice = {
      dayId: matchingDay.id,
      name: matchingShiftType?.nombre || matchingDay.nombre || 'Turno actual',
      date: now.toLocaleDateString('es-AR'),
    }
  } catch (error) {
    scheduleError = error.message || 'No se pudo determinar el siguiente turno'
  }

  const submit = async (event) => {
    event.preventDefault()
    if (scheduleError || !currentTimeShiftChoice || targetBoxId == null) {
      setToast(scheduleError || 'No se pudo determinar el turno del horario actual')
      return
    }

    setClosing(true)
    try {
      await resetShiftHistory({
        boxId: targetBoxId,
        shiftId: currentShift?.abierto ? currentShift.id : null,
        dayId: currentTimeShiftChoice.dayId,
        startedAt: new Date().toISOString(),
      })
      setToast(`Historial reiniciado; turno ${currentTimeShiftChoice.name} abierto`)
      onClosed(targetBoxId)
    } catch (error) {
      setToast(error.message || 'No se pudo reiniciar el historial y abrir el turno nuevo')
    } finally {
      setClosing(false)
    }
  }

  return <div className="modal-backdrop shift-close-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget && !closing) onClose()
  }}>
    <form className="modal shift-close-modal" role="dialog" aria-modal="true" aria-labelledby="shift-close-title" onSubmit={submit}>
      <header className="shift-close-header">
        <span className="shift-close-icon"><LockKeyhole size={20} /></span>
        <div><h2 id="shift-close-title">¿Reiniciar turnos de esta caja?</h2><p>Se borrarán sus turnos y datos vinculados. También se eliminarán los movimientos conectados a esos turnos; la configuración de las demás cajas se conserva.</p></div>
        <button type="button" className="modal-close" title="Cancelar" aria-label="Cancelar" onClick={onClose} disabled={closing}><X size={17} /></button>
      </header>
      {scheduleError
        ? <p className="shift-close-error">{scheduleError}</p>
        : <div className="shift-close-summary">
          <span>{currentShift?.abierto ? 'Turno actual' : 'Estado'}</span><strong>{currentShift?.abierto ? currentShiftTypeName || 'Turno actual' : 'Sin turno activo'}</strong>
          <ArrowRight size={15} aria-hidden="true" />
          <span>Turno nuevo</span><strong>{currentTimeShiftChoice.name} · {currentTimeShiftChoice.date}</strong>
        </div>}
      <p className="shift-close-inherit">El turno nuevo empezará desde cero, con las cuentas y plataformas habilitadas para esta caja. No se heredarán saldos, fichas, notas ni logística.</p>
      <footer className="shift-close-actions">
        <button type="button" className="secondary-button" onClick={onClose} disabled={closing}>Cancelar</button>
        <button type="submit" className="shift-close-confirm" disabled={closing || Boolean(scheduleError)}>{closing ? 'Reiniciando...' : 'Confirmar reinicio'} <ArrowRight size={15} /></button>
      </footer>
    </form>
  </div>
}

function GanamosAccountSettings({ platforms = [] }) {
  const [accounts, setAccounts] = useState([])
  const [drafts, setDrafts] = useState({})
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    let active = true
    loadGanamosAccounts().then(result => {
      if (active) setAccounts(result)
    }).catch(reason => {
      if (active) setError(reason.message || 'No se pudieron cargar las cuentas de Ganamos.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  const save = async (event, platform) => {
    event.preventDefault()
    const draft = drafts[platform.id] || {}
    const account = accounts.find(item => String(item.plataforma_id) === String(platform.id))
    const username = String(draft.username ?? account?.username ?? '').trim()
    setSavingId(platform.id)
    setError('')
    setStatus('')
    try {
      const result = await saveGanamosAccount({
        platformId: platform.id,
        username,
        password: draft.password || '',
      })
      setAccounts(current => [
        ...current.filter(item => String(item.plataforma_id) !== String(platform.id)),
        result.account,
      ])
      setDrafts(current => ({ ...current, [platform.id]: { username, password: '' } }))
      setStatus(`Cuenta de ${platform.nombre} guardada cifrada en el servidor.`)
    } catch (reason) {
      setError(reason.message || 'No se pudo guardar la cuenta de Ganamos.')
    } finally {
      setSavingId(null)
    }
  }

  const remove = async platform => {
    if (!window.confirm(`¿Eliminar la cuenta de Ganamos asociada a ${platform.nombre}?`)) return
    setSavingId(platform.id)
    setError('')
    setStatus('')
    try {
      await deleteGanamosAccount(platform.id)
      setAccounts(current => current.filter(item => String(item.plataforma_id) !== String(platform.id)))
      setDrafts(current => ({ ...current, [platform.id]: { username: '', password: '' } }))
      setStatus(`Cuenta de ${platform.nombre} eliminada.`)
    } catch (reason) {
      setError(reason.message || 'No se pudo eliminar la cuenta de Ganamos.')
    } finally {
      setSavingId(null)
    }
  }

  return <section className="config-card platform-credentials-card">
    <div className="config-list-head"><h3>Cuentas de Ganamos por plataforma</h3><span>Caja activa</span></div>
    <p className="platform-credentials-note">Las credenciales se cifran en el servidor. La contraseña nunca vuelve a mostrarse en Caja.</p>
    {loading && <p className="platform-credentials-message">Cargando configuración…</p>}
    {!loading && platforms.filter(platform => platform.id != null).map(platform => {
      const account = accounts.find(item => String(item.plataforma_id) === String(platform.id))
      const draft = drafts[platform.id] || {}
      const saving = savingId != null && String(savingId) === String(platform.id)
      return <form className="platform-credential-row" key={platform.id} onSubmit={event => save(event, platform)}>
        <div className="platform-credential-title"><i style={{ backgroundColor: platform.colorHex || '#bb91ee' }} /><strong>{platform.nombre}</strong><span>{account ? 'Configurada' : 'Sin configurar'}</span></div>
        <label><span>Usuario de Ganamos</span><input autoComplete="username" value={draft.username ?? account?.username ?? ''} onChange={event => setDrafts(current => ({ ...current, [platform.id]: { ...current[platform.id], username: event.target.value } }))} disabled={saving} /></label>
        <label><span>Contraseña{account ? ' · opcional para mantener la actual' : ''}</span><input type="password" autoComplete="new-password" value={draft.password || ''} onChange={event => setDrafts(current => ({ ...current, [platform.id]: { ...current[platform.id], password: event.target.value } }))} placeholder={account ? 'Guardada de forma cifrada' : 'Ingresar contraseña'} disabled={saving} /></label>
        <div className="platform-credential-actions"><button type="submit" className="config-add" disabled={saving}>{saving ? 'Guardando…' : account ? 'Actualizar cuenta' : 'Guardar cuenta'}</button>{account && <button type="button" className="delete-button" title={`Eliminar cuenta de ${platform.nombre}`} onClick={() => remove(platform)} disabled={saving}>Eliminar</button>}</div>
      </form>
    })}
    {!loading && !platforms.some(platform => platform.id != null) && <p className="platform-credentials-message">Creá primero una plataforma para esta caja.</p>}
    {error && <p className="platform-credentials-error" role="alert">{error}</p>}
    {status && <p className="platform-credentials-message" role="status">{status}</p>}
  </section>
}

function LiveSettings({ data, selectedBoxId, setToast, onSaved, onCloseBox }) {
  const appImageInputRef = useRef(null)
  const [dragState, setDragState] = useState({ type: null, index: null })
  const [editingSnapshot, setEditingSnapshot] = useState({ holders: {}, wallets: {} })
  const [localData, setLocalData] = useState(data)
  const [formatting, setFormatting] = useState(false)
  const [selectedWeekdays, setSelectedWeekdays] = useState([])
  const [dayDraft, setDayDraft] = useState({ typeId: '', name: '', start: '08:00', end: '18:00', crossesMidnight: false })
  const [turnDraft, setTurnDraft] = useState({ dayId: '', initialAmount: '0' })
  const [salaryHolderDraft, setSalaryHolderDraft] = useState('')
  const weekdayLabels = ['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom']
  const currentBoxId = selectedBoxId ?? data.shift?.caja_id ?? data.boxes?.[0]?.id ?? null
  const currentBox = data.boxes?.find((box) => String(box.id) === String(currentBoxId))
  const currentShiftTypes = currentBoxId == null ? [] : (data.shiftTypes || []).filter((type) => String(type.caja_id) === String(currentBoxId))
  const currentShiftDays = (data.shiftDays || []).filter((day) => currentShiftTypes.some((type) => String(type.id) === String(day.tipo_turno_id)))
  const currentActiveTurns = (data.activeTurns || []).filter((turn) => String(turn.caja_id) === String(currentBoxId))

  useEffect(() => {
    setDayDraft((current) => ({ ...current, typeId: '' }))
    setTurnDraft((current) => ({ ...current, dayId: '' }))
  }, [currentBoxId])
  const appImageReference = data.appConfig?.[0]?.imagen_mini || data.appConfig?.[0]?.imagen
  const appImagePreview = getStoragePublicUrl(appImageReference)

  useEffect(() => {
    setLocalData(data)
  }, [data])

  const persistUpdate = async (action, successMessage) => {
    try {
      await action()
      const fresh = await refreshLocalData()
      setLocalData(fresh)
      onSaved(fresh)
      setToast(successMessage)
      return true
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la configuración')
      return false
    }
  }

  const requestCloseTurn = async (turn) => {
    let pendingTasks
    try {
      await waitForPendingDatabaseWrites()
      pendingTasks = await loadPendingShiftTasks(turn.id)
    } catch (error) {
      setToast(error.message || 'No se pudieron consultar las tareas pendientes')
      return
    }
    if (pendingTasks.length) {
      const taskNames = pendingTasks.map(task => `- ${task.titulo}`).join('\n')
      const confirmed = window.confirm(`Quedan ${pendingTasks.length} ${pendingTasks.length === 1 ? 'tarea pendiente' : 'tareas pendientes'}:\n\n${taskNames}\n\n¿Cerrar el turno de todas formas?`)
      if (!confirmed) return
    }
    const finalAmount = window.prompt('Caja final', String(turn.caja_inicial || 0))
    if (finalAmount === null) return
    try {
      await waitForPendingDatabaseWrites()
    } catch (error) {
      setToast(error.message || 'Hay guardados pendientes; no se pudo cerrar el turno')
      return
    }
    await persistUpdate(() => closeShift(turn.id, finalAmount), 'Turno cerrado')
  }

  const refreshLocalData = async () => {
    const fresh = await loadCurrentShiftData(currentBoxId)
    setLocalData(fresh)
    return fresh
  }

  const saveSalaryAccountField = async (event, account, field, changeKey, label, isAmount = false) => {
    const input = event.currentTarget
    const previousValue = account?.[field] ?? ''
    if (isAmount) {
      const previousAmount = Number(previousValue || 0)
      const amount = parseLocalizedAmount(input.value)
      if (amount == null || amount < 0) {
        input.value = numberCompact.format(previousAmount)
        setToast('Ingresá una meta válida para la cuenta de sueldo')
        return
      }
      if (!account || amount === previousAmount) {
        input.value = numberCompact.format(previousAmount)
        return
      }
      const saved = await persistUpdate(
        () => updateSalaryAccount(account.id, { [changeKey]: amount }),
        `${label} actualizada`,
      )
      input.value = numberCompact.format(saved ? amount : previousAmount)
      return
    }
    const value = input.value.trim()
    if (!account || value === String(previousValue)) {
      input.value = String(previousValue)
      return
    }
    const saved = await persistUpdate(
      () => updateSalaryAccount(account.id, { [changeKey]: value }),
      `${label} actualizado`,
    )
    input.value = saved ? value : String(previousValue)
  }

  const renameSalaryHolder = async (holder, event) => {
    const input = event.currentTarget
    const name = input.value.trim()
    if (!name || name === holder.nombre) {
      input.value = holder.nombre
      return
    }
    const saved = await persistUpdate(() => updateSalaryHolder(holder.id, { name }), 'Titular sueldo actualizado')
    input.value = saved ? name : holder.nombre
  }

  const saveSalaryAssignment = (account, values) => persistUpdate(
    () => saveSalaryAccountAssignment(account.id, values),
    'Asignación de sueldo actualizada',
  )

  const handleFormatDatabase = async () => {
    if (!window.confirm('Esto eliminará todos los datos de la aplicación y reiniciará los IDs. ¿Continuar?')) return
    if (!window.confirm('Confirmá nuevamente: esta acción no se puede deshacer.')) return
    setFormatting(true)
    try {
      await formatDatabase()
      setToast('Base de datos formateada e IDs reiniciados')
      onSaved()
    } catch (error) {
      setToast(error.message || 'No se pudo formatear la base de datos')
    } finally {
      setFormatting(false)
    }
  }

  const resolveBySnapshot = (type, index, fallbackName) => {
    const source = type === 'holders' ? (localData.holders || []) : (localData.wallets || [])
    const snapshot = editingSnapshot[type]?.[index]
    if (snapshot?.id) {
      return source.find((item) => String(item.id) === String(snapshot.id)) || source.find((item) => item.nombre === snapshot.name) || null
    }
    return source.find((item) => item.nombre === fallbackName) || null
  }

  const buildUniqueItems = (items, getItem) => {
    const unique = new Map()
    items.forEach((entry) => {
      const item = getItem(entry)
      const label = item?.nombre || item?.title || 'Sin dato'
      const key = String(label).trim().toLowerCase() || 'sin-dato'
      if (!unique.has(key)) {
        unique.set(key, { ...item, id: item?.id ?? key, nombre: label })
      }
    })
    return [...unique.values()]
  }

  const buildDefaultConfig = useMemo(() => {
    const sortByOrder = (items = []) => [...items].sort((left, right) => {
      const leftValue = Number(left?.orden_num ?? Number.MAX_SAFE_INTEGER)
      const rightValue = Number(right?.orden_num ?? Number.MAX_SAFE_INTEGER)
      if (leftValue !== rightValue) return leftValue - rightValue
      return String(left?.nombre || '').localeCompare(String(right?.nombre || ''))
    })

    const holdersFromData = sortByOrder(buildUniqueItems(localData.holders || localData.accounts || [], (entry) => (entry?.nombre ? entry : (entry?.cuentas?.titulares || { id: entry?.cuenta_id, nombre: 'Sin titular' }))))
    const walletsFromData = sortByOrder(buildUniqueItems(localData.wallets || localData.accounts || [], (entry) => (entry?.nombre ? entry : (entry?.cuentas?.billeteras || { id: entry?.cuenta_id, nombre: 'Sin billetera' }))))
    const availability = {}
    holdersFromData.forEach((holder) => {
      const holderName = holder.nombre || 'Sin titular'
      availability[holderName] = {}
      walletsFromData.forEach((wallet) => {
        const walletName = wallet.nombre || 'Sin billetera'
          const existingAccount = (localData.accounts || []).find((account) => {
            const accountHolder = account?.cuentas?.titulares?.nombre || localData.holders?.find((item) => item.id === account?.titular_id)?.nombre
            const accountWallet = account?.cuentas?.billeteras?.nombre || localData.wallets?.find((item) => item.id === account?.billetera_id)?.nombre
            return accountHolder === holderName && accountWallet === walletName
          })
          const accountType = localData.accountTypes?.find(type => String(type.id) === String(existingAccount?.cuentas?.tipo_cuenta_id))
          const isBoxScoped = !accountType?.es_compartido && !accountType?.es_deposito && !accountType?.ahorro
          availability[holderName][walletName] = isBoxScoped
            ? Boolean(existingAccount?.caja_activa)
            : Boolean(existingAccount?.cuentas?.activa)
      })
    })

    return {
      boxes: (localData.boxes || []).map((box) => {
        const color = localData.colors?.find((item) => item.id === box.color_id) || box.colores
        return { id: box.id, title: box.nombre || 'Caja', colorId: box.color_id, colorHex: color?.hex || null }
      }),
      accounts: {
        holders: holdersFromData.map((holder) => holder.nombre || 'Sin titular'),
        wallets: walletsFromData.map((wallet) => wallet.nombre || 'Sin billetera'),
        availability,
        walletModes: Object.fromEntries((walletsFromData.map((wallet) => [wallet.nombre || 'Sin billetera', wallet.tipos_billetera?.nombre || localData.walletTypes?.[0]?.nombre || 'Cobros y retiros']))),
      },
      expenses: (localData.expenseTypes || []).map((expense) => ({ id: expense.id, name: expense.nombre || 'Gasto', inverted: Boolean(expense.invertir_signo) })),
      platforms: (localData.platforms || [])
        .filter(platform => String(platform.caja_id) === String(currentBoxId))
        .sort((a, b) => a.id - b.id)
        .map((platform) => {
          const color = localData.colors?.find((item) => item.id === platform.color_id)
          return { id: platform.id, nombre: platform.nombre || 'Plataforma', colorId: platform.color_id, colorHex: color?.hex || null }
        }),
      subplatforms: (localData.subplatforms || [])
        .filter(subplatform => (localData.platforms || []).some(platform => String(platform.id) === String(subplatform.plataforma_id) && String(platform.caja_id) === String(currentBoxId)))
        .sort((a, b) => a.id - b.id)
        .map((subplatform) => {
          const color = localData.colors?.find((item) => item.id === subplatform.color_id)
          return { id: subplatform.id, nombre: subplatform.nombre || 'Subplataforma', platformId: subplatform.plataforma_id, colorId: subplatform.color_id, colorHex: color?.hex || null }
        }),
      panels: (localData.panels || [])
        .filter(panel => String(panel.caja_id) === String(currentBoxId))
        .sort((left, right) => Number(left.id) - Number(right.id))
        .map(panel => ({ id: panel.id, nombre: panel.nombre, cajaId: panel.caja_id })),
      userCategories: [...(localData.userCategories || [])]
        .sort((left, right) => Number(left.id) - Number(right.id))
        .map(category => {
          const color = localData.colors?.find(item => String(item.id) === String(category.color_id)) || category.colores
          return {
            id: category.id,
            nombre: category.nombre,
            colorId: category.color_id == null ? '' : String(category.color_id),
            colorHex: color?.hex || null,
            emoteType: category.emote_tipo || '',
          }
        }),
      bonusConditions: (localData.bonusConditions || []).map((condition) => ({ id: condition.id, label: condition.nombre || 'Condición', allow: Boolean(condition.plataforma) })),
      bonusTypes: (localData.bonusTypes || []).map((type) => ({ id: type.id, name: type.nombre || 'Tipo', percentageCount: Number(type.cantidad_porcentaje ?? 1) })),
    }
  }, [localData.accounts, localData.accountTypes, localData.boxes, localData.colors, localData.holders, localData.wallets, localData.walletTypes, localData.platforms, localData.subplatforms, localData.panels, localData.userCategories, localData.expenseTypes, localData.bonusConditions, localData.bonusTypes, currentBoxId])

  const [tab, setTab] = useState('boxes')
  const [draft, setDraft] = useState(buildDefaultConfig)
  const [selected, setSelected] = useState(null)

  useEffect(() => {
    setDraft(buildDefaultConfig)
  }, [buildDefaultConfig])

  const updateAccounts = (patch) => {
    setDraft((current) => ({ ...current, accounts: { ...current.accounts, ...patch } }))
  }

  const reorderAccountEntries = async (type, fromIndex, toIndex) => {
    if (dragState.type !== type || fromIndex === toIndex || fromIndex === null || toIndex === null) return

    const key = type === 'holders' ? 'holders' : 'wallets'
    const previous = [...draft.accounts[key]]
    const next = [...previous]
    const [moved] = next.splice(fromIndex, 1)
    next.splice(toIndex, 0, moved)
    updateAccounts({ [key]: next })

    const source = type === 'holders' ? (localData.holders || []) : (localData.wallets || [])
    const orderedIds = next
      .map((label) => source.find((item) => item.nombre === label)?.id)
      .filter(Boolean)

    try {
      await reorderEntityOrder(type === 'holders' ? 'titulares' : 'billeteras', orderedIds)
      onSaved()
    } catch (error) {
      updateAccounts({ [key]: previous })
      setToast(error.message || 'No se pudo guardar el orden')
    }
  }

  const getLatestAccountData = async () => {
    const latest = await loadCurrentShiftData(currentBoxId ?? data?.shift?.caja_id ?? null)
    return latest
  }

  const toggleWallet = async (holderName, walletName) => {
    const latest = await getLatestAccountData()
    const holder = latest.holders?.find((item) => item.nombre === holderName)
    const wallet = latest.wallets?.find((item) => item.nombre === walletName)

    if (!holder || !wallet) {
      return
    }

    const existingAccount = (latest.accounts || []).find((account) => {
      const accountHolder = account?.cuentas?.titulares?.nombre || latest.holders?.find((item) => item.id === account?.titular_id)?.nombre
      const accountWallet = account?.cuentas?.billeteras?.nombre || latest.wallets?.find((item) => item.id === account?.billetera_id)?.nombre
      return accountHolder === holderName && accountWallet === walletName
    })

    let account = existingAccount?.cuentas
    if (!account) {
      try {
        account = await getAccountByHolderWallet(holder.id, wallet.id)
      } catch (error) {
        setToast(error.message || 'No se pudo consultar la cuenta')
        return
      }
    }
    const typeId = account?.tipo_cuenta_id ?? latest.accountTypes?.[0]?.id ?? data.accountTypes?.[0]?.id ?? null
    const accountType = latest.accountTypes?.find(type => String(type.id) === String(typeId))
    const isBoxScoped = !accountType?.es_compartido && !accountType?.es_deposito && !accountType?.ahorro
    const currentChecked = isBoxScoped
      ? Boolean(existingAccount?.caja_activa)
      : Boolean(account?.activa ?? draft.accounts.availability?.[holderName]?.[walletName] ?? false)
    const nextValue = !currentChecked
    const boxId = latest.shift?.caja_id ?? currentBoxId

    setDraft((current) => ({
      ...current,
      accounts: {
        ...current.accounts,
        availability: {
          ...(current.accounts?.availability || {}),
          [holderName]: {
            ...((current.accounts?.availability || {})[holderName] || {}),
            [walletName]: nextValue,
          },
        },
      },
    }))

    try {
      let accountId = account?.id
      if (!account) {
        const created = await createAccount({
          holderId: holder.id,
          walletId: wallet.id,
          alias: '',
          cuil: '',
          password: '',
          notes: '',
          typeId: typeId ?? undefined,
          active: nextValue,
        })
        accountId = created.id
      } else {
        const payload = {
          alias: account.alias ?? '',
          cuil: account.cuil ?? '',
          password: account.patron ?? '',
          notes: account.notas ?? '',
          typeId: account.tipo_cuenta_id ?? null,
        }
        if (!isBoxScoped) payload.active = nextValue
        await updateAccount(account.id, payload)
      }

      if (boxId) {
        if (isBoxScoped) {
          await setAccountBoxAvailability({
            shiftId: latest.shift?.id ?? null,
            boxId,
            accountId,
            enabled: nextValue,
          })
        } else {
          await setAccountAvailability({
            shiftId: latest.shift?.id ?? null,
            boxId,
            accountId,
            enabled: nextValue,
            value: existingAccount?.valor ?? 0,
            canCollect: false,
            canWithdraw: false,
          })
        }
      }

      setToast(nextValue ? 'Cuenta activada' : 'Cuenta desactivada')
      const refreshed = await refreshLocalData()
      onSaved(refreshed)
      if (refreshed?.accounts) {
        const refreshedAccount = (refreshed.accounts || []).find((item) => {
          const accountHolder = item?.cuentas?.titulares?.nombre || refreshed.holders?.find((holderRow) => String(holderRow.id) === String(item?.titular_id))?.nombre
          const accountWallet = item?.cuentas?.billeteras?.nombre || refreshed.wallets?.find((walletRow) => String(walletRow.id) === String(item?.billetera_id))?.nombre
          return accountHolder === holderName && accountWallet === walletName
        })
        setDraft((current) => ({
          ...current,
          accounts: {
            ...current.accounts,
            availability: {
              ...(current.accounts?.availability || {}),
              [holderName]: {
                ...((current.accounts?.availability || {})[holderName] || {}),
                [walletName]: isBoxScoped
                  ? Boolean(refreshedAccount?.caja_activa)
                  : Boolean(refreshedAccount?.cuentas?.activa ?? nextValue),
              },
            },
          },
        }))
      }
    } catch (error) {
      setDraft((current) => ({
        ...current,
        accounts: {
          ...current.accounts,
          availability: {
            ...(current.accounts?.availability || {}),
            [holderName]: {
              ...((current.accounts?.availability || {})[holderName] || {}),
              [walletName]: currentChecked,
            },
          },
        },
      }))
      setToast(error.message || 'No se pudo guardar la cuenta')
    }
  }

  const buildTargetSetting = (holderName, walletName, sourceData = localData) => {
    const existingAccount = (sourceData?.accounts || []).find((account) => {
      const accountHolder = account?.cuentas?.titulares?.nombre || sourceData?.holders?.find((item) => item.id === account?.titular_id)?.nombre
      const accountWallet = account?.cuentas?.billeteras?.nombre || sourceData?.wallets?.find((item) => item.id === account?.billetera_id)?.nombre
      return accountHolder === holderName && accountWallet === walletName
    })

    const account = existingAccount?.cuentas || null
    return {
      holder: holderName,
      wallet: walletName,
      accountId: account?.id || existingAccount?.cuenta_id || null,
      typeId: account?.tipo_cuenta_id || localData.accountTypes?.[0]?.id || '',
      alias: account?.alias || '',
      cuil: account?.cuil || '',
      password: account?.patron || '',
      note: account?.notas || '',
    }
  }

  const saveAccountSettings = async () => {
    if (!selected) return
    try {
      const latest = await refreshLocalData()
      const holder = latest.holders?.find((item) => item.nombre === selected.holder)
      const wallet = latest.wallets?.find((item) => item.nombre === selected.wallet)

      if (!holder || !wallet) {
        setToast('No se encontró el titular o la billetera de esta cuenta')
        return
      }

      const payload = {
        alias: selected.alias || '',
        cuil: selected.cuil || '',
        password: selected.password || '',
        notes: selected.note || '',
        typeId: selected.typeId || latest.accountTypes?.[0]?.id || data.accountTypes?.[0]?.id || null,
      }

      if (!selected.accountId) {
        const account = await createAccount({
          holderId: holder.id,
          walletId: wallet.id,
          ...payload,
        })

        if (latest.shift?.id && latest.shift?.caja_id) {
          await setAccountAvailability({
            shiftId: latest.shift.id,
            boxId: latest.shift.caja_id,
            accountId: account.id,
            enabled: true,
            value: 0,
            canCollect: false,
            canWithdraw: false,
          })
        }
      } else {
        await updateAccount(selected.accountId, payload)
      }

      setSelected(null)
      setToast('Cuenta guardada')
      const refreshed = await refreshLocalData()
      onSaved(refreshed)
      const refreshedAccount = (refreshed.accounts || []).find((account) => {
        const accountHolder = account?.cuentas?.titulares?.nombre || refreshed.holders?.find((item) => item.id === account?.titular_id)?.nombre
        const accountWallet = account?.cuentas?.billeteras?.nombre || refreshed.wallets?.find((item) => item.id === account?.billetera_id)?.nombre
        return accountHolder === selected.holder && accountWallet === selected.wallet
      })
      const refreshedType = refreshed.accountTypes?.find(type => String(type.id) === String(refreshedAccount?.cuentas?.tipo_cuenta_id))
      const isBoxScoped = !refreshedType?.es_compartido && !refreshedType?.es_deposito && !refreshedType?.ahorro
      setDraft((current) => ({
        ...current,
        accounts: {
          ...current.accounts,
          availability: {
            ...(current.accounts?.availability || {}),
            [selected.holder]: {
              ...((current.accounts?.availability || {})[selected.holder] || {}),
              [selected.wallet]: isBoxScoped
                ? Boolean(refreshedAccount?.caja_activa)
                : Boolean(refreshedAccount?.cuentas?.activa),
            },
          },
        },
      }))
    } catch (error) {
      setToast(error.message || 'No se pudo guardar la cuenta')
    }
  }

  const addBlankConfigItem = (type) => {
    const key = type === 'holders' ? 'holders' : 'wallets'
    updateAccounts({ [key]: [...(draft.accounts?.[key] || []), ''] })
  }

  const renderTabButton = (id, label, Icon) => (
    <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}><Icon size={15} /> {label}</button>
  )

  const accountEntryRows = draft.accounts.holders.map((holder, holderIndex) => {
    const holderName = holder || 'Sin titular'
    return <div key={`holder-row-${holderIndex}`} className="availability-row" style={{ '--wallet-count': draft.accounts.wallets.length }}>
      <b>{holderName}</b>
      {draft.accounts.wallets.map((wallet, walletIndex) => {
        const walletName = wallet || 'Sin billetera'
        const match = (data.accounts || []).find((account) => {
          const accountHolder = account?.cuentas?.titulares?.nombre || data.holders?.find((item) => item.id === account?.titular_id)?.nombre
          const accountWallet = account?.cuentas?.billeteras?.nombre || data.wallets?.find((item) => item.id === account?.billetera_id)?.nombre
          return accountHolder === holderName && accountWallet === walletName
        })
        const type = data.accountTypes?.find(item => String(item.id) === String(match?.cuentas?.tipo_cuenta_id))
        const isBoxScoped = !type?.es_deposito && !type?.es_compartido && !type?.ahorro
        const matchAvailability = isBoxScoped
          ? match?.caja_activa
          : match?.cuentas?.activa ?? match?.cuentas?.check ?? match?.cuentas?.activo
        const enabled = Boolean(draft.accounts.availability?.[holderName]?.[walletName] ?? matchAvailability ?? false)
        return <div className="account-config-cell" key={`holder-${holderIndex}-wallet-${walletIndex}`}>
          <label className="toggle-cell" aria-label={`Activar ${holderName} · ${walletName}`}>
            <input type="checkbox" checked={enabled} onChange={() => toggleWallet(holderName, walletName)} />
            <span />
          </label>
          <button type="button" className="account-settings-button" title={`Configurar ${holderName} · ${walletName}`} onClick={async () => {
            const latest = await refreshLocalData()
            setSelected(buildTargetSetting(holderName, walletName, latest))
          }}>
            <Settings2 size={14} />
          </button>
        </div>
      })}
    </div>
  })

  return <>
    <div className="settings-page">
      <div className="settings-tabs">
        {renderTabButton('boxes', 'Cajas', Banknote)}
        {renderTabButton('turns', 'Turnos', Clock3)}
        {renderTabButton('accounts', 'Matriz de cuentas', WalletCards)}
        {renderTabButton('expenses', 'Gastos', FileText)}
        {renderTabButton('platforms', 'Control de fichas', Boxes)}
        {renderTabButton('users', 'Usuarios', Users)}
        {renderTabButton('bonuses', 'Estados', Gift)}
        {renderTabButton('goals', 'Objetivos', Target)}
        {renderTabButton('app', 'Aplicación', Settings2)}
      </div>

      <section className="settings-intro">
        <span className="eyebrow">Configuración</span>
        <h2>{tab === 'boxes' ? 'Cajas' : tab === 'turns' ? 'Turnos' : tab === 'accounts' ? 'Matriz de cuentas' : tab === 'expenses' ? 'Gastos' : tab === 'platforms' ? 'Control de fichas' : tab === 'users' ? 'Usuarios' : tab === 'bonuses' ? 'Estados' : tab === 'goals' ? 'Objetivos' : 'Aplicación'}</h2>
      </section>

      {tab === 'boxes' && <>
        <section className="config-list">
            <div className="config-list-head"><h3>Mis cajas</h3><span>{draft.boxes.length} espacios</span></div>
            {draft.boxes.map((box, index) => (
              <div className="config-list-row box-config-row" key={box.id || index}>
                <span className="box-config-dot" style={{ backgroundColor: box.colorHex || '#879598' }} />
                <input value={box.title} onChange={(event) => setDraft((current) => ({ ...current, boxes: current.boxes.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item) }))} onBlur={async (event) => {
                  const value = event.target.value.trim()
                  if (!box.id || !value) return
                  const savedName = localData.boxes?.find((item) => item.id === box.id)?.nombre
                  if (value === savedName) return
                  await persistUpdate(() => updateBox(box.id, { name: value, colorId: box.colorId }), 'Caja actualizada en Supabase')
                }} placeholder="Nombre" />
                <ColorSelect value={box.colorId == null ? '' : String(box.colorId)} colors={localData.colors || []} ariaLabel={`Color de ${box.title}`} onChange={(colorId) => {
                  const nextColorId = colorId || null
                  const selectedColor = localData.colors?.find((color) => String(color.id) === nextColorId)
                  setDraft((current) => ({ ...current, boxes: current.boxes.map((item, itemIndex) => itemIndex === index ? { ...item, colorId: nextColorId, colorHex: selectedColor?.hex || null } : item) }))
                  if (box.id) persistUpdate(() => updateBox(box.id, { name: box.title, colorId: nextColorId }), 'Color de caja actualizado en Supabase')
                }} />
                <button type="button" className="delete-button" title="Eliminar caja" onClick={() => {
                  if (!box.id) return
                  persistUpdate(() => deleteBox(box.id), 'Caja eliminada de Supabase')
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={async () => {
              const name = 'Nueva caja'
              await persistUpdate(() => createBox({ name, colorId: localData.colors?.[0]?.id ?? null }), 'Caja creada en Supabase')
            }}><Plus size={15} /> Agregar caja</button>
        </section>
      </>}

      {tab === 'turns' && <>
        <div className="config-two-columns">
          <section className="config-card">
            <div className="config-list-head"><h3>Tipos de turno</h3><span>{currentShiftTypes.length} registros</span></div>
            {currentShiftTypes.map((type) => (
              <div className="config-list-row" key={type.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '8px', alignItems: 'center' }}>
                <input defaultValue={type.nombre || ''} onBlur={async (event) => {
                  const next = event.target.value.trim()
                  if (!next || next === type.nombre) return
                  await persistUpdate(() => updateShiftType(type.id, { name: next, colorId: type.color_id }), 'Tipo de turno actualizado en Supabase')
                }} placeholder="Nombre del tipo" />
                <button type="button" className="delete-button" title="Eliminar tipo de turno" onClick={() => persistUpdate(() => deleteShiftType(type.id), 'Tipo de turno eliminado de Supabase')}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => persistUpdate(() => {
              if (!currentBoxId) throw new Error('No hay una caja seleccionada')
              return createShiftType({ boxId: currentBoxId, name: 'Nuevo turno', colorId: currentBox?.color_id ?? data.colors?.[0]?.id ?? null })
            }, 'Tipo de turno creado en Supabase')}><Plus size={15} /> Agregar tipo de turno</button>
          </section>

          <section className="config-card">
            <div className="config-list-head"><h3>Crear días de turno</h3><span>Un registro por cada día seleccionado</span></div>
            <div className="setup-fields">
              <label>Tipo de turno<select value={dayDraft.typeId} onChange={(event) => setDayDraft(current => ({ ...current, typeId: event.target.value }))}><option value="">Seleccionar tipo</option>{currentShiftTypes.map(type => <option value={type.id} key={type.id}>{type.nombre}</option>)}</select></label>
              <label>Nombre<input value={dayDraft.name} onChange={(event) => setDayDraft(current => ({ ...current, name: event.target.value }))} placeholder="Ej. Horario habitual" /></label>
              <label>Inicio<input type="time" value={dayDraft.start} onChange={(event) => setDayDraft(current => ({ ...current, start: event.target.value }))} /></label>
              <label>Fin<input type="time" value={dayDraft.end} onChange={(event) => setDayDraft(current => ({ ...current, end: event.target.value }))} /></label>
            </div>
            <div className="weekday-picker">{weekdayLabels.map((label, index) => <button type="button" key={label} className={selectedWeekdays.includes(index + 1) ? 'primary-button weekday-toggle active' : 'secondary-button weekday-toggle inactive'} onClick={() => setSelectedWeekdays(current => current.includes(index + 1) ? current.filter(day => day !== index + 1) : [...current, index + 1])}>{label}</button>)}</div>
            <label className="toggle-cell shift-midnight-toggle"><span>Cruza medianoche</span><input type="checkbox" checked={dayDraft.crossesMidnight} onChange={(event) => setDayDraft(current => ({ ...current, crossesMidnight: event.target.checked }))} /><span aria-hidden="true" /></label>
            <button type="button" className="config-add" onClick={() => persistUpdate(async () => {
              if (!dayDraft.typeId || !dayDraft.name.trim() || !selectedWeekdays.length) throw new Error('Seleccioná tipo, nombre y al menos un día')
              await createDayShifts({ typeId: dayDraft.typeId, name: dayDraft.name, weekdays: selectedWeekdays, start: dayDraft.start, end: dayDraft.end, crossesMidnight: dayDraft.crossesMidnight })
              setSelectedWeekdays([])
            }, 'Días de turno creados en Supabase')}><Plus size={15} /> Crear días seleccionados</button>
          </section>
        </div>

        <section className="config-card">
          <div className="config-list-head"><h3>Días configurados</h3><span>{currentShiftDays.length} registros</span></div>
          {currentShiftDays.map((day) => <div className="config-list-row" key={day.id} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr auto auto auto auto', gap: '8px', alignItems: 'center' }}>
            <span><strong>{currentShiftTypes.find(type => String(type.id) === String(day.tipo_turno_id))?.nombre || 'Tipo de turno'}</strong><br /><small>{day.nombre}</small></span>
            <b>{weekdayLabels[(day.dia_semana || 1) - 1] || '?'}</b>
            <input type="time" defaultValue={day.hora_inicio || '08:00'} onBlur={(event) => {
              if (event.target.value === (day.hora_inicio || '08:00')) return
              persistUpdate(() => updateDayShift(day.id, { name: day.nombre || 'Día', weekday: day.dia_semana, start: event.target.value, end: day.hora_fin || '18:00', crossesMidnight: Boolean(day.cruza_medianoche) }), 'Hora de inicio actualizada')
            }} />
            <input type="time" defaultValue={day.hora_fin || '18:00'} onBlur={(event) => {
              if (event.target.value === (day.hora_fin || '18:00')) return
              persistUpdate(() => updateDayShift(day.id, { name: day.nombre || 'Día', weekday: day.dia_semana, start: day.hora_inicio || '08:00', end: event.target.value, crossesMidnight: Boolean(day.cruza_medianoche) }), 'Hora de fin actualizada')
            }} />
            <label className="toggle-cell" title="Cruza medianoche"><input type="checkbox" checked={Boolean(day.cruza_medianoche)} onChange={(event) => persistUpdate(() => updateDayShift(day.id, { name: day.nombre || 'Día', weekday: day.dia_semana, start: day.hora_inicio || '08:00', end: day.hora_fin || '18:00', crossesMidnight: event.target.checked }), 'Cruce de medianoche actualizado')} /><span /></label>
            <button type="button" className="delete-button" title="Eliminar día" onClick={() => persistUpdate(() => deleteDayShift(day.id), 'Día de turno eliminado de Supabase')}><Trash2 size={14} /></button>
          </div>)}
          {!currentShiftDays.length && <EmptyInline text="Todavía no hay días de turno configurados para esta caja." />}
        </section>

        <section className="config-card" style={{ marginTop: '18px' }}>
          <div className="config-list-head"><h3>Turnos activos</h3><span>{currentActiveTurns.length} abiertos</span></div>
          <div className="setup-fields">
            <label>Día configurado<select value={turnDraft.dayId} onChange={(event) => setTurnDraft(current => ({ ...current, dayId: event.target.value }))}><option value="">Seleccionar día</option>{currentShiftDays.map(day => <option value={day.id} key={day.id}>{currentShiftTypes.find(type => String(type.id) === String(day.tipo_turno_id))?.nombre || 'Turno'} · {weekdayLabels[(day.dia_semana || 1) - 1]} · {day.nombre}</option>)}</select></label>
            <label>Caja inicial<input type="number" min="0" step="0.01" value={turnDraft.initialAmount} onChange={(event) => setTurnDraft(current => ({ ...current, initialAmount: event.target.value }))} /></label>
          </div>
          <button type="button" className="config-add" onClick={() => persistUpdate(async () => {
            if (!turnDraft.dayId) throw new Error('Seleccioná un día configurado')
            await createShift({ dayId: turnDraft.dayId, initialAmount: turnDraft.initialAmount })
            setTurnDraft({ dayId: '', initialAmount: '0' })
          }, 'Turno abierto en Supabase')}><Plus size={15} /> Abrir turno</button>
          {currentActiveTurns.map((turn) => <div className="config-list-row" key={turn.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: '8px', alignItems: 'center' }}>
            <span><strong>{turn.dias_turno?.tipos_turno?.nombre || 'Turno'}</strong><br /><small>{weekdayLabels[(turn.dias_turno?.dia_semana || 1) - 1]} · {turn.dias_turno?.nombre || 'Día'} · Caja inicial {money.format(turn.caja_inicial || 0)}</small></span>
            <small>{new Date(turn.fecha_hora_inicio).toLocaleString('es-AR')}</small>
            <button type="button" className="delete-button" title="Cerrar turno" onClick={() => {
              requestCloseTurn(turn)
            }}><Trash2 size={14} /></button>
          </div>)}
          {!currentActiveTurns.length && <EmptyInline text="No hay turnos activos para esta caja." />}
        </section>
      </>}

      {tab === 'accounts' && <>
        <div className="config-two-columns">
          <div className="config-list">
            <div className="config-list-head"><h3>Titulares</h3><span>{draft.accounts.holders.length} elementos</span></div>
            {draft.accounts.holders.map((holder, index) => (
              <div className="config-list-row" key={`holder-row-${index}`} draggable onDragStart={() => setDragState({ type: 'holders', index })} onDragOver={(event) => event.preventDefault()} onDrop={async () => { await reorderAccountEntries('holders', dragState.index, index); setDragState({ type: null, index: null }) }} onDragEnd={() => setDragState({ type: null, index: null })}>
                <span className="drag-handle" title="Reordenar"><GripVertical size={14} /></span>
                <input
                  value={holder}
                  onFocus={() => setEditingSnapshot((current) => ({
                    ...current,
                    holders: {
                      ...current.holders,
                      [index]: {
                        id: (data.holders || [])[index]?.id ?? (data.holders || []).find((item) => item.nombre === holder)?.id ?? null,
                        name: holder,
                      },
                    },
                  }))}
                  onChange={(event) => {
                    const next = [...draft.accounts.holders]
                    next[index] = event.target.value
                    updateAccounts({ holders: next })
                  }}
                  onBlur={async (event) => {
                    const value = event.target.value.trim()
                    if (!value) return
                    if (value.toLowerCase() === 'nuevo titular') {
                      setToast('Ingresá un nombre real para el titular')
                      return
                    }
                    const target = resolveBySnapshot('holders', index, holder)
                    if (!target) {
                      const created = await createHolder({
                        name: value,
                        boxId: data.shift?.caja_id ?? data.boxes?.[0]?.id ?? null,
                        shiftId: data.shift?.id ?? null,
                      })
                      if (created) {
                        const refreshed = await refreshLocalData()
                        const next = [...(refreshed.holders || []).map((item) => item.nombre)]
                        updateAccounts({ holders: next })
                      }
                      return
                    }
                    await persistUpdate(() => updateHolder(target.id, { name: value, orderNum: index + 1 }), 'Titular actualizado')
                  }}
                  placeholder="Nombre del titular"
                />
                <button type="button" className="delete-button" title="Eliminar titular" onClick={async () => {
                  const current = resolveBySnapshot('holders', index, holder)
                  if (!current) return
                  await persistUpdate(async () => {
                    await deleteHolder(current.id)
                    updateAccounts({ holders: draft.accounts.holders.filter((_, itemIndex) => itemIndex !== index) })
                  }, 'Titular desactivado')
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => addBlankConfigItem('holders')}><Plus size={15} /> Agregar titular</button>
          </div>

          <div className="config-list">
            <div className="config-list-head"><h3>Billeteras</h3><span>{draft.accounts.wallets.length} elementos</span></div>
            {draft.accounts.wallets.map((wallet, index) => (
              <div className="wallet-config-row" key={`wallet-row-${index}`} draggable onDragStart={() => setDragState({ type: 'wallets', index })} onDragOver={(event) => event.preventDefault()} onDrop={async () => { await reorderAccountEntries('wallets', dragState.index, index); setDragState({ type: null, index: null }) }} onDragEnd={() => setDragState({ type: null, index: null })}>
                <span className="drag-handle" title="Reordenar"><GripVertical size={14} /></span>
                <input
                  value={wallet}
                  onFocus={() => setEditingSnapshot((current) => ({
                    ...current,
                    wallets: {
                      ...current.wallets,
                      [index]: {
                        id: (data.wallets || [])[index]?.id ?? (data.wallets || []).find((item) => item.nombre === wallet)?.id ?? null,
                        name: wallet,
                      },
                    },
                  }))}
                  onChange={(event) => {
                    const next = [...draft.accounts.wallets]
                    next[index] = event.target.value
                    updateAccounts({ wallets: next })
                  }}
                  onBlur={async (event) => {
                    const value = event.target.value.trim()
                    if (!value) return
                    if (value.toLowerCase() === 'nueva billetera') {
                      setToast('Ingresá un nombre real para la billetera')
                      return
                    }
                    const target = resolveBySnapshot('wallets', index, wallet)
                    if (!target) {
                      const created = await createWallet({
                        name: value,
                        typeName: draft.accounts.walletModes?.[wallet] || localData.walletTypes?.[0]?.nombre || 'Cobros y retiros',
                        boxId: data.shift?.caja_id ?? data.boxes?.[0]?.id ?? null,
                        shiftId: data.shift?.id ?? null,
                      })
                      if (created) {
                        const refreshed = await refreshLocalData()
                        const next = [...(refreshed.wallets || []).map((item) => item.nombre)]
                        updateAccounts({ wallets: next })
                      }
                      return
                    }
                    await persistUpdate(() => updateWallet(target.id, { name: value, typeName: draft.accounts.walletModes?.[wallet] || localData.walletTypes?.[0]?.nombre || 'Cobros y retiros', orderNum: index + 1 }), 'Billetera actualizada')
                  }}
                  placeholder="Nombre de billetera"
                />
                <select value={draft.accounts.walletModes?.[wallet] || localData.walletTypes?.[0]?.nombre || ''} onChange={async (event) => {
                  const nextMode = event.target.value
                  updateAccounts({ walletModes: { ...(draft.accounts.walletModes || {}), [wallet]: nextMode } })
                  const target = resolveBySnapshot('wallets', index, wallet)
                  if (target) {
                    await persistUpdate(() => updateWallet(target.id, { name: wallet, typeName: nextMode }), 'Tipo de billetera actualizado en Supabase')
                  }
                }}>
                  {(localData.walletTypes || []).map((type) => <option key={type.id} value={type.nombre}>{type.nombre}</option>)}
                </select>
                <button type="button" className="delete-button" title="Eliminar billetera" onClick={async () => {
                  const current = resolveBySnapshot('wallets', index, wallet)
                  if (!current) return
                  await persistUpdate(async () => {
                    await deleteWallet(current.id)
                    updateAccounts({ wallets: draft.accounts.wallets.filter((_, itemIndex) => itemIndex !== index) })
                  }, 'Billetera desactivada')
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => addBlankConfigItem('wallets')}><Plus size={15} /> Agregar billetera</button>
          </div>
        </div>

        <section className="config-card matrix-config-card">
          <div className="config-list-head"><h3>Cuentas</h3><span>Activá y configurá cada cuenta</span></div>
          <div className="availability-table">
            <div className="availability-row availability-head" style={{ '--wallet-count': draft.accounts.wallets.length }}>
              <b>Titular</b>
              {draft.accounts.wallets.map((wallet) => <span key={wallet}>{wallet || 'Sin billetera'}</span>)}
            </div>
            {accountEntryRows}
          </div>
        </section>

        <section className="config-card salary-settings-card">
          <div className="config-list-head">
            <h3>Cuentas sueldo</h3>
            <span>Independientes de la caja y de los titulares operativos</span>
          </div>
          <p className="salary-settings-description">La meta, el monto por cobrar y lo cobrado en la quincena se comparten por cuenta. Asigná cada titular a una caja y turno fijo o configurá los siete días para una persona franquera.</p>
          <form className="salary-holder-add" onSubmit={async (event) => {
            event.preventDefault()
            const name = salaryHolderDraft.trim()
            if (!name) {
              setToast('Ingresá el nombre del titular de sueldo')
              return
            }
            const saved = await persistUpdate(() => createSalaryHolder({ name }), 'Titular y cuenta de sueldo creados')
            if (saved) setSalaryHolderDraft('')
          }}>
            <input value={salaryHolderDraft} onChange={(event) => setSalaryHolderDraft(event.target.value)} placeholder="Nombre del titular de sueldo" aria-label="Nombre del titular de sueldo" />
            <button type="submit" className="config-add"><Plus size={15} /> Agregar titular</button>
          </form>
          <div className="salary-settings-list">
            {getSalarySettingsGroups(
              localData.salaryHolders || [],
              localData.salaryAccounts || [],
              localData.boxes || [],
              localData.shiftTypes || [],
              localData.shiftDays || [],
            ).map(group => <section className="salary-settings-group" key={group.key}>
              <header className="salary-settings-group-heading">
                <h4>{group.title}</h4>
                <span>{group.description || `${group.rows.length} ${group.rows.length === 1 ? 'cuenta' : 'cuentas'}`}</span>
              </header>
              <div className="salary-settings-group-rows">
                {group.rows.map(({ holder, account, summary }) => <SalarySettingsAccountRow
                  key={holder.id}
                  holder={holder}
                  account={account}
                  summary={summary}
                  boxes={localData.boxes || []}
                  shiftTypes={localData.shiftTypes || []}
                  shiftDays={localData.shiftDays || []}
                  onToggleActive={(target, active) => persistUpdate(
                    () => updateSalaryAccount(target.id, { active }),
                    active ? 'Cuenta sueldo activada' : 'Cuenta sueldo desactivada',
                  )}
                  onRename={renameSalaryHolder}
                  onSaveField={saveSalaryAccountField}
                  onSaveAssignment={saveSalaryAssignment}
                />)}
              </div>
            </section>)}
            {!localData.salaryHolders?.length && <p className="salary-settings-empty">Todavía no hay titulares de sueldo.</p>}
          </div>
        </section>

        <div className="config-two-columns" style={{ marginTop: '18px', borderTop: '1px solid rgba(148, 163, 184, 0.25)', paddingTop: '18px' }}>
          <section className="config-card">
            <div className="config-list-head"><h3>Tipo de cuenta</h3><span>{(localData.accountTypes || []).length} registros</span></div>
            {(localData.accountTypes || []).map((type) => (
              <div className="config-list-row" key={type.id} style={{ display: 'grid', gridTemplateColumns: '1.3fr auto auto auto auto auto auto auto', gap: '8px', alignItems: 'center' }}>
                <input defaultValue={type.nombre || ''} onBlur={async (event) => {
                  const next = event.target.value.trim()
                  if (!next || next === type.nombre) return
                  await persistUpdate(() => updateAccountType(type.id, {
                    name: next,
                    shared: Boolean(type.es_compartido),
                    deposit: Boolean(type.es_deposito),
                    advertising: Boolean(type.es_publicidad),
                    saving: Boolean(type.ahorro),
                    canCollect: Boolean(type.cobros),
                    canWithdraw: Boolean(type.retiros),
                  }), 'Tipo de cuenta actualizado en Supabase')
                }} placeholder="Nombre del tipo" />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Cobros</small>
                  <label className="toggle-cell" title="Cobros"><input type="checkbox" checked={Boolean(type.cobros)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', shared: Boolean(type.es_compartido), deposit: Boolean(type.es_deposito), advertising: Boolean(type.es_publicidad), saving: Boolean(type.ahorro), canCollect: !Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Retiros</small>
                  <label className="toggle-cell" title="Retiros"><input type="checkbox" checked={Boolean(type.retiros)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', shared: Boolean(type.es_compartido), deposit: Boolean(type.es_deposito), advertising: Boolean(type.es_publicidad), saving: Boolean(type.ahorro), canCollect: Boolean(type.cobros), canWithdraw: !Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', borderLeft: '1px solid rgba(148, 163, 184, 0.35)', paddingLeft: '8px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Compartida</small>
                  <label className="toggle-cell" title="Compartida"><input type="checkbox" checked={Boolean(type.es_compartido)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', ...accountTypeFlagsAfterToggle(type, 'shared', !Boolean(type.es_compartido)), advertising: Boolean(type.es_publicidad), canCollect: Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Depósito</small>
                  <label className="toggle-cell" title="Depósito"><input type="checkbox" checked={Boolean(type.es_deposito)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', ...accountTypeFlagsAfterToggle(type, 'deposit', !Boolean(type.es_deposito)), advertising: Boolean(type.es_publicidad), canCollect: Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Ahorro</small>
                  <label className="toggle-cell" title="Ahorro"><input type="checkbox" checked={Boolean(type.ahorro)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', ...accountTypeFlagsAfterToggle(type, 'saving', !Boolean(type.ahorro)), advertising: Boolean(type.es_publicidad), canCollect: Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', borderLeft: '1px solid rgba(148, 163, 184, 0.35)', paddingLeft: '8px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Publicidad</small>
                  <label className="toggle-cell" title="Publicidad"><input type="checkbox" checked={Boolean(type.es_publicidad)} onChange={async () => persistUpdate(() => updateAccountType(type.id, { name: type.nombre || 'Tipo', shared: Boolean(type.es_compartido), deposit: Boolean(type.es_deposito), advertising: !Boolean(type.es_publicidad), saving: Boolean(type.ahorro), canCollect: Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de cuenta guardada')} /><span /></label>
                </div>
                <button type="button" className="delete-button" title="Desactivar tipo de cuenta" onClick={() => persistUpdate(() => deleteAccountType(type.id), 'Tipo de cuenta desactivado')}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => persistUpdate(() => createAccountType({ name: 'Nuevo tipo de cuenta', shared: false, deposit: false, advertising: false, saving: false, canCollect: true, canWithdraw: true }), 'Tipo de cuenta creado en Supabase')}><Plus size={15} /> Agregar tipo de cuenta</button>
          </section>

          <section className="config-card">
            <div className="config-list-head"><h3>Tipo de billetera</h3><span>{(localData.walletTypes || []).length} registros</span></div>
            {(localData.walletTypes || []).map((type) => (
              <div className="config-list-row" key={type.id} style={{ display: 'grid', gridTemplateColumns: '1.3fr auto auto auto', gap: '8px', alignItems: 'center' }}>
                <input defaultValue={type.nombre || ''} onBlur={async (event) => {
                  const next = event.target.value.trim()
                  if (!next || next === type.nombre) return
                  await persistUpdate(() => updateWalletType(type.id, {
                    name: next,
                    canCollect: Boolean(type.cobros),
                    canWithdraw: Boolean(type.retiros),
                  }), 'Tipo de billetera actualizado en Supabase')
                }} placeholder="Nombre del tipo" />
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Cobros</small>
                  <label className="toggle-cell" title="Cobros"><input type="checkbox" checked={Boolean(type.cobros)} onChange={async () => persistUpdate(() => updateWalletType(type.id, { name: type.nombre || 'Tipo', canCollect: !Boolean(type.cobros), canWithdraw: Boolean(type.retiros) }), 'Config de tipo de billetera guardada')} /><span /></label>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <small style={{ fontSize: '10px', opacity: 0.7 }}>Retiros</small>
                  <label className="toggle-cell" title="Retiros"><input type="checkbox" checked={Boolean(type.retiros)} onChange={async () => persistUpdate(() => updateWalletType(type.id, { name: type.nombre || 'Tipo', canCollect: Boolean(type.cobros), canWithdraw: !Boolean(type.retiros) }), 'Config de tipo de billetera guardada')} /><span /></label>
                </div>
                <button type="button" className="delete-button" title="Desactivar tipo de billetera" onClick={() => persistUpdate(() => deleteWalletType(type.id), 'Tipo de billetera desactivado')}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => persistUpdate(() => createWalletType({ name: 'Nuevo tipo de billetera', canCollect: true, canWithdraw: true }), 'Tipo de billetera creado en Supabase')}><Plus size={15} /> Agregar tipo de billetera</button>
          </section>
        </div>
      </>}

      {tab === 'expenses' && <section className="config-card expense-settings-card">
        <div className="config-list-head"><h3>Opciones del selector</h3><span>{draft.expenses.length} categorías</span></div>
        {draft.expenses.map((expense, index) => (
          <div className="config-list-row expense-config-row" key={expense.id || `expense-${index}`}>
            <input value={expense.name} onChange={(event) => setDraft((current) => ({ ...current, expenses: current.expenses.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item) }))} onBlur={async (event) => {
              const value = event.target.value.trim()
              if (!value || !expense.id) return
              const target = data.expenseTypes.find(item => item.id === expense.id)
              if (!target || value === target.nombre) return
              await persistUpdate(() => updateExpenseType(target.id, { name: value, inverted: expense.inverted }), 'Tipo de gasto actualizado en Supabase')
            }} placeholder="Nombre del gasto" />
            <label className="toggle-cell expense-invert-toggle">
              <span>{expense.inverted ? 'Entrada' : 'Gasto'}</span>
              <input type="checkbox" checked={expense.inverted} onChange={async () => {
                setDraft((current) => ({ ...current, expenses: current.expenses.map((item, itemIndex) => itemIndex === index ? { ...item, inverted: !item.inverted } : item) }))
                const target = data.expenseTypes.find(item => item.id === expense.id)
                if (target) {
                  await persistUpdate(() => updateExpenseType(target.id, { name: expense.name, inverted: !expense.inverted }), 'Regla de signo guardada en Supabase')
                }
              }} />
              <span aria-hidden="true" />
            </label>
            <button type="button" className="delete-button" title="Eliminar gasto" onClick={async () => {
              const target = data.expenseTypes.find(item => item.id === expense.id)
              if (!target) return
              await persistUpdate(() => deleteExpenseType(target.id), 'Tipo de gasto eliminado de Supabase')
            }}><Trash2 size={14} /></button>
          </div>
        ))}
        <button type="button" className="config-add" onClick={async () => {
          await persistUpdate(() => createExpenseType({ name: 'Nueva categoría', inverted: false }), 'Categoría creada en Supabase')
        }}><Plus size={15} /> Agregar categoría</button>
      </section>}

      {tab === 'platforms' && <div className="chip-platforms-grid">
        <section className="config-card">
          <div className="config-list-head"><h3>Plataformas</h3><span>{draft.platforms.length} elementos</span></div>
          {draft.platforms.map((platform, index) => (
            <div className="config-list-row box-config-row" key={platform.id || index}>
              <span className="box-config-dot" style={{ backgroundColor: platform.colorHex || '#879598' }} />
              <input value={platform.nombre} onChange={(event) => setDraft((current) => ({ ...current, platforms: current.platforms.map((item, itemIndex) => itemIndex === index ? { ...item, nombre: event.target.value } : item) }))} onBlur={async (event) => {
                const value = event.target.value.trim()
                if (!platform.id || !value) return
                const savedName = data.platforms?.find((item) => item.id === platform.id)?.nombre
                if (value === savedName) return
                await persistUpdate(() => updatePlatform(platform.id, { name: value, colorId: platform.colorId }), 'Plataforma actualizada en Supabase')
              }} placeholder="Nombre de plataforma" />
              <ColorSelect value={platform.colorId == null ? '' : String(platform.colorId)} colors={localData.colors || []} ariaLabel={`Color de ${platform.nombre}`} onChange={(colorId) => {
                const nextColorId = colorId || null
                const selectedColor = localData.colors?.find((color) => String(color.id) === nextColorId)
                setDraft((current) => ({ ...current, platforms: current.platforms.map((item, itemIndex) => itemIndex === index ? { ...item, colorId: nextColorId, colorHex: selectedColor?.hex || null } : item) }))
                if (platform.id) persistUpdate(() => updatePlatform(platform.id, { name: platform.nombre, colorId: nextColorId }), 'Color de plataforma actualizado en Supabase')
              }} />
              <button type="button" className="delete-button" title="Eliminar plataforma" onClick={async () => {
                if (!platform.id) return
                await persistUpdate(() => deletePlatform(platform.id), 'Plataforma eliminada de Supabase')
              }}><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" className="config-add" onClick={async () => {
            if (currentBoxId == null) {
              setToast('Seleccioná una caja antes de crear una plataforma')
              return
            }
            await persistUpdate(() => createPlatform({ name: 'Nueva plataforma', colorId: localData.colors?.[0]?.id ?? null, boxId: currentBoxId }), 'Plataforma creada en Supabase')
          }}><Plus size={15} /> Agregar plataforma</button>
        </section>

        <GanamosAccountSettings key={currentBoxId || 'no-box'} platforms={draft.platforms} />

        <section className="config-card">
          <div className="config-list-head"><h3>Subplataformas</h3><span>{draft.subplatforms.length} elementos</span></div>
          {draft.subplatforms.map((subplatform, index) => (
            <div className="config-list-row subplatform-config-row" key={subplatform.id}>
              <span className="box-config-dot" style={{ backgroundColor: subplatform.colorHex || '#879598' }} />
              <input value={subplatform.nombre} onChange={(event) => setDraft((current) => ({ ...current, subplatforms: current.subplatforms.map((item, itemIndex) => itemIndex === index ? { ...item, nombre: event.target.value } : item) }))} onBlur={async (event) => {
                const value = event.target.value.trim()
                const savedName = localData.subplatforms?.find(item => String(item.id) === String(subplatform.id))?.nombre
                if (!value || value === savedName) return
                await persistUpdate(() => updateSubplatform(subplatform.id, { name: value, platformId: subplatform.platformId, colorId: subplatform.colorId }), 'Subplataforma actualizada en Supabase')
              }} placeholder="Nombre de subplataforma" aria-label="Nombre de subplataforma" />
              <select value={String(subplatform.platformId)} aria-label="Plataforma asociada" onChange={(event) => {
                const platformId = event.target.value
                setDraft(current => ({ ...current, subplatforms: current.subplatforms.map((item, itemIndex) => itemIndex === index ? { ...item, platformId } : item) }))
                persistUpdate(() => updateSubplatform(subplatform.id, { name: subplatform.nombre, platformId, colorId: subplatform.colorId }), 'Plataforma asociada actualizada en Supabase')
              }}>
                {draft.platforms.map(platform => <option value={String(platform.id)} key={platform.id}>{platform.nombre}</option>)}
              </select>
              <ColorSelect value={String(subplatform.colorId ?? [...(localData.colors || [])].sort((left, right) => Number(left.id) - Number(right.id))[0]?.id ?? '')} colors={[...(localData.colors || [])].sort((left, right) => Number(left.id) - Number(right.id))} ariaLabel={`Color de subplataforma ${subplatform.nombre}`} onChange={(colorId) => {
                const nextColorId = colorId || null
                const selectedColor = localData.colors?.find(color => String(color.id) === nextColorId)
                setDraft(current => ({ ...current, subplatforms: current.subplatforms.map((item, itemIndex) => itemIndex === index ? { ...item, colorId: nextColorId, colorHex: selectedColor?.hex || null } : item) }))
                persistUpdate(() => updateSubplatform(subplatform.id, { name: subplatform.nombre, platformId: subplatform.platformId, colorId: nextColorId }), 'Color de subplataforma actualizado en Supabase')
              }} />
              <button type="button" className="delete-button" title="Eliminar subplataforma" onClick={async () => {
                if (!window.confirm(`¿Eliminar "${subplatform.nombre}"? También se eliminarán las líneas de estados y asignaciones vinculadas a esta subplataforma.`)) return
                await persistUpdate(() => deleteSubplatform(subplatform.id), 'Subplataforma eliminada de Supabase')
              }}><Trash2 size={14} /></button>
            </div>
          ))}
          {!draft.platforms.length && <div className="empty-inline-block">Creá primero una plataforma para poder asociar subplataformas.</div>}
          <button type="button" className="config-add" disabled={!draft.platforms.length} onClick={async () => {
            const parentPlatform = draft.platforms[0]
            if (!parentPlatform) return
            const defaultColor = [...(localData.colors || [])].sort((left, right) => Number(left.id) - Number(right.id))[0]
            await persistUpdate(() => createSubplatform({ name: 'Nueva subplataforma', platformId: parentPlatform.id, colorId: defaultColor?.id ?? null }), 'Subplataforma creada en Supabase')
          }}><Plus size={15} /> Agregar subplataforma</button>
        </section>
      </div>}

      {tab === 'users' && <div className="user-settings-grid">
        <section className="config-card">
          <div className="config-list-head"><h3>Paneles</h3><span>{draft.panels.length} elementos · {currentBox?.nombre || 'Sin caja'}</span></div>
          {draft.panels.map((panel, index) => {
            return <div className="user-panel-config-row" key={panel.id}>
              <input value={panel.nombre} aria-label={`Nombre del panel ${index + 1}`} onChange={event => setDraft(current => ({
                ...current,
                panels: current.panels.map((item, itemIndex) => itemIndex === index ? { ...item, nombre: event.target.value } : item),
              }))} onBlur={event => {
                const name = event.target.value.trim()
                const target = localData.panels?.find(item => item.id === panel.id)
                if (!target || !name || name === target.nombre) return
                persistUpdate(() => updatePanel(target.id, { name }), 'Panel actualizado en Supabase')
              }} placeholder="Nombre del panel" />
              <button type="button" className="delete-button" title={`Eliminar panel ${panel.nombre}`} onClick={() => {
                if (!window.confirm(`¿Eliminar el panel "${panel.nombre}"? Los usuarios asociados conservarán la caja, pero perderán esta asignación de panel.`)) return
                persistUpdate(() => deletePanel(panel.id), 'Panel eliminado de Supabase')
              }}><Trash2 size={14} /></button>
            </div>
          })}
          {!currentBox && <div className="empty-inline-block">Creá una caja para poder agregar paneles.</div>}
          {currentBox && !draft.panels.length && <div className="empty-inline-block">Todavía no hay paneles para {currentBox.nombre}.</div>}
          <button type="button" className="config-add" disabled={!currentBox} onClick={() => {
            if (!currentBoxId) return
            persistUpdate(() => createPanel({ name: 'Nuevo panel', boxId: currentBoxId }), 'Panel creado en Supabase')
          }}><Plus size={15} /> Agregar panel</button>
        </section>

        <section className="config-card">
          <div className="config-list-head"><h3>Categorías de usuario</h3><span>{draft.userCategories.length} elementos</span></div>
          {draft.userCategories.map((category, index) => (
            <div className="user-category-config-row" key={category.id}>
              <span className="box-config-dot" style={{ backgroundColor: category.colorHex || '#879598' }} />
              <input value={category.nombre} aria-label={`Nombre de categoría ${index + 1}`} onChange={event => setDraft(current => ({
                ...current,
                userCategories: current.userCategories.map((item, itemIndex) => itemIndex === index ? { ...item, nombre: event.target.value } : item),
              }))} onBlur={event => {
                const name = event.target.value.trim()
                const target = localData.userCategories?.find(item => item.id === category.id)
                if (!target || !name || name === target.nombre) return
                persistUpdate(() => updateUserCategory(target.id, { name, colorId: category.colorId, emoteType: category.emoteType }), 'Categoría actualizada en Supabase')
              }} placeholder="Nombre de categoría" />
              <EmojiSelect value={category.emoteType} ariaLabel={`Emote de ${category.nombre}`} onChange={emoteType => {
                setDraft(current => ({
                  ...current,
                  userCategories: current.userCategories.map((item, itemIndex) => itemIndex === index ? { ...item, emoteType } : item),
                }))
                persistUpdate(() => updateUserCategory(category.id, { name: category.nombre, colorId: category.colorId, emoteType }), 'Emote de categoría actualizado')
              }} />
              <ColorSelect value={category.colorId} colors={[...(localData.colors || [])].sort((left, right) => Number(left.id) - Number(right.id))} ariaLabel={`Color de ${category.nombre}`} allowNone onChange={colorId => {
                const color = localData.colors?.find(item => String(item.id) === colorId)
                setDraft(current => ({
                  ...current,
                  userCategories: current.userCategories.map((item, itemIndex) => itemIndex === index ? { ...item, colorId, colorHex: color?.hex || null } : item),
                }))
                persistUpdate(() => updateUserCategory(category.id, { name: category.nombre, colorId, emoteType: category.emoteType }), 'Color de categoría actualizado')
              }} />
              <button type="button" className="delete-button" title={`Eliminar categoría ${category.nombre}`} onClick={() => {
                if (!window.confirm(`¿Eliminar la categoría "${category.nombre}"? También se quitará de los usuarios que la tengan asignada.`)) return
                persistUpdate(() => deleteUserCategory(category.id), 'Categoría eliminada de Supabase')
              }}><Trash2 size={14} /></button>
            </div>
          ))}
          {!draft.userCategories.length && <div className="empty-inline-block">Todavía no hay categorías de usuario.</div>}
          <button type="button" className="config-add" onClick={() => persistUpdate(() => createUserCategory({
            name: 'Nueva categoría',
            colorId: localData.colors?.[0]?.id ?? null,
          }), 'Categoría creada en Supabase')}><Plus size={15} /> Agregar categoría</button>
        </section>
      </div>}

      {tab === 'bonuses' && <>
        <div className="config-two-columns bonus-settings-grid">
          <section className="config-card bonus-types-card">
            <div className="config-list-head"><h3>Tipos de estado</h3><span>{draft.bonusTypes.length} elementos</span></div>
            {draft.bonusTypes.map((type, index) => (
              <div className="config-list-row bonus-type-config-row" key={type.id || index}>
                <input value={type.name} aria-label="Nombre del tipo de bono" onChange={event => setDraft(current => ({
                  ...current,
                  bonusTypes: current.bonusTypes.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item),
                }))} onBlur={event => {
                  const name = event.target.value.trim()
                  const target = localData.bonusTypes?.find(item => item.id === type.id)
                  if (!target || !name || name === target.nombre) return
                  persistUpdate(() => updateBonusType(target.id, { name, percentageCount: type.percentageCount }), 'Tipo de bono actualizado')
                }} placeholder="Nombre del tipo" />
                <input type="number" min="0" step="1" value={type.percentageCount} aria-label={`Cantidad de porcentajes para ${type.name}`} title="Cantidad de porcentajes distintos que puede almacenar un bono" onChange={event => setDraft(current => ({
                  ...current,
                  bonusTypes: current.bonusTypes.map((item, itemIndex) => itemIndex === index ? { ...item, percentageCount: event.target.value } : item),
                }))} onBlur={event => {
                  const percentageCount = Number(event.target.value)
                  const target = localData.bonusTypes?.find(item => item.id === type.id)
                  if (!target) return
                  if (!Number.isInteger(percentageCount) || percentageCount < 0) {
                    setToast('La cantidad de porcentajes debe ser un entero igual o mayor a cero')
                    setDraft(current => ({
                      ...current,
                      bonusTypes: current.bonusTypes.map(item => item.id === type.id ? { ...item, percentageCount: Number(target.cantidad_porcentaje ?? 1) } : item),
                    }))
                    return
                  }
                  if (percentageCount === Number(target.cantidad_porcentaje)) return
                  persistUpdate(() => updateBonusType(target.id, { name: type.name, percentageCount }), 'Cantidad de porcentajes actualizada')
                }} />
                <button type="button" className="delete-button" title="Eliminar tipo de bono" aria-label={`Eliminar tipo ${type.name}`} onClick={() => {
                  const target = localData.bonusTypes?.find(item => item.id === type.id)
                  if (target) persistUpdate(() => deleteBonusType(target.id), 'Tipo de bono eliminado')
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={() => persistUpdate(() => createBonusType({ name: 'Nuevo tipo', percentageCount: 1 }), 'Tipo de bono creado')}><Plus size={15} /> Agregar tipo</button>
          </section>

          <section className="config-card">
            <div className="config-list-head"><h3>Condiciones de bono</h3><span>{draft.bonusConditions.length} elementos</span></div>
            {draft.bonusConditions.map((condition, index) => (
              <div className="config-list-row" key={condition.id || index}>
                <input value={condition.label} onChange={(event) => setDraft((current) => ({ ...current, bonusConditions: current.bonusConditions.map((item, itemIndex) => itemIndex === index ? { ...item, label: event.target.value } : item) }))} onBlur={async (event) => {
                  const value = event.target.value.trim()
                  const target = localData.bonusConditions?.find(item => item.id === condition.id)
                  if (!value || !target) return
                  await persistUpdate(() => updateBonusCondition(target.id, { name: value, platform: condition.allow }), 'Condición de bono guardada en Supabase')
                }} placeholder="Etiqueta" />
                <div className="bonus-condition-platform">
                  <label className="toggle-cell" aria-label={`Plataforma para ${condition.label}`}>
                    <input type="checkbox" checked={condition.allow} onChange={async () => {
                      setDraft((current) => ({ ...current, bonusConditions: current.bonusConditions.map((item, itemIndex) => itemIndex === index ? { ...item, allow: !item.allow } : item) }))
                      const target = localData.bonusConditions?.find(item => item.id === condition.id)
                      if (target) await persistUpdate(() => updateBonusCondition(target.id, { name: condition.label, platform: !condition.allow }), 'Condición de bono actualizada en Supabase')
                    }} />
                    <span />
                  </label>
                  <span>Plataforma</span>
                </div>
                <button type="button" className="delete-button" title="Eliminar condición" onClick={async () => {
                  const target = localData.bonusConditions?.find(item => item.id === condition.id)
                  if (!target) return
                  await persistUpdate(() => deleteBonusCondition(target.id), 'Condición de bono eliminada de Supabase')
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="config-add" onClick={async () => {
              await persistUpdate(() => createBonusCondition({ name: 'Nueva condición', platform: true }), 'Condición creada en Supabase')
            }}><Plus size={15} /> Agregar condición</button>
          </section>
        </div>
      </>}

      {tab === 'app' && <>
        <div className="app-settings-columns">
        <div className="app-settings-primary-column">
          <section className="config-card">
            <div className="config-list-head"><h3>Configuración de la aplicación</h3><span>Único registro activo</span></div>
            <div className="account-settings-fields app-config-fields">
              <label><span>Nombre</span><input defaultValue={(data.appConfig?.[0]?.nombre) || 'Caja Europa'} onBlur={async (event) => {
                const next = event.target.value.trim()
                if (!next || next === (data.appConfig?.[0]?.nombre || 'Caja Europa')) return
                await persistUpdate(() => saveAppConfig({ name: next }), 'Configuración de la app guardada en Supabase')
              }} /></label>
              <div className="app-image-upload">
                <span>Imagen</span>
                <div className="app-image-controls">
                  {appImagePreview && <img src={appImagePreview} alt="Vista previa de la imagen de la aplicación" />}
                  <div>
                    <input ref={appImageInputRef} type="file" accept="image/*" hidden onChange={async (event) => {
                      const file = event.target.files?.[0]
                      if (!file) return
                      try {
                        const imagePayload = await createAppImagePayload(file)
                        await persistUpdate(() => replaceAppImage(imagePayload.original, imagePayload.imageMini), 'Imagen de la aplicación actualizada')
                      } catch (error) {
                        setToast(error.message || 'No se pudo procesar la imagen')
                      } finally {
                        event.target.value = ''
                      }
                    }} />
                    <button type="button" className="secondary-button app-image-action" onClick={() => appImageInputRef.current?.click()}><Upload size={14} /> {appImageReference ? 'Reemplazar archivo' : 'Subir archivo'}</button>
                    <button type="button" className="delete-button app-image-delete" disabled={!appImageReference} onClick={() => persistUpdate(() => deleteAppImage(), 'Imagen de la aplicación eliminada')}><Trash2 size={14} /> Eliminar imagen</button>
                  </div>
                </div>
              </div>
              <div className="app-config-toggles">
                <label className="toggle-cell" aria-label={data.appConfig?.[0]?.tema ? 'Tema claro' : 'Tema oscuro'}><span>{data.appConfig?.[0]?.tema ? 'Tema claro' : 'Tema oscuro'}</span><input type="checkbox" checked={Boolean(data.appConfig?.[0]?.tema)} onChange={async () => persistUpdate(() => saveAppConfig({ theme: !Boolean(data.appConfig?.[0]?.tema) }), 'Tema actualizado')} /><span aria-hidden="true" /></label>
                <label className="toggle-cell" aria-label="Ver notas"><span>Ver notas</span><input type="checkbox" checked={Boolean(data.appConfig?.[0]?.ver_notas !== false)} onChange={async () => persistUpdate(() => saveAppConfig({ showNotes: !Boolean(data.appConfig?.[0]?.ver_notas !== false) }), 'Configuración visual guardada')} /><span aria-hidden="true" /></label>
              </div>
            </div>
          </section>
          <section className="config-card app-development-card">
            <div className="config-list-head"><h3>Zona de desarrollo</h3><span>Reinicio de turnos</span></div>
            <p className="muted-copy">Borra todos los turnos de esta caja y sus datos operativos; luego crea un turno limpio según el horario actual, sin heredar saldos ni registros.</p>
            <button type="button" className="secondary-button app-format-button" onClick={onCloseBox} disabled={!currentBoxId}>
              Reiniciar turnos
            </button>
            <p className="muted-copy">El formateo elimina todos los datos de la aplicación y reinicia las identidades desde 1.</p>
            <button type="button" className="secondary-button app-format-button" onClick={handleFormatDatabase} disabled={formatting}>{formatting ? 'Formateando...' : 'Formatear base de datos'}</button>
          </section>
        </div>
        <section className="config-card">
          <div className="config-list-head"><h3>Colores</h3><span>{(data.colors || []).length} registros</span></div>
          {(data.colors || []).map((color) => <div className="config-list-row app-color-row" key={color.id}>
            <input defaultValue={color.nombre || ''} onBlur={(event) => {
              const name = event.target.value.trim()
              if (!name || name === color.nombre) return
              persistUpdate(() => updateColor(color.id, { name, hex: color.hex || '#72D7CA' }), 'Nombre de color actualizado')
            }} />
            <input type="color" defaultValue={color.hex || '#72D7CA'} onBlur={(event) => {
              const hex = event.target.value
              if (hex === (color.hex || '#72D7CA')) return
              persistUpdate(() => updateColor(color.id, { name: color.nombre || 'Color', hex }), 'Color actualizado')
            }} />
            <button type="button" className="delete-button" title="Eliminar color" onClick={() => persistUpdate(() => deleteColor(color.id), 'Color eliminado')}><Trash2 size={14} /></button>
          </div>)}
          <button type="button" className="config-add" onClick={() => persistUpdate(() => createColor({ name: 'Nuevo color', hex: '#72D7CA' }), 'Color creado')}><Plus size={15} /> Agregar color</button>
        </section>
        </div>
      </>}

      {tab === 'goals' && <ObjectiveSettings
        configuration={localData.objectiveConfiguration}
        boxes={localData.boxes || []}
        shiftTypes={localData.shiftTypes || []}
        defaultBoxId={currentBoxId}
        setToast={setToast}
        onSaved={async () => {
          const fresh = await refreshLocalData()
          onSaved(fresh)
        }}
      />}

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal account-settings-modal" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="modal-close" onClick={() => setSelected(null)} title="Cerrar"><X size={18} /></button>
            <div className="modal-icon"><Settings2 size={21} /></div>
            <h2>{selected.holder} · {selected.wallet}</h2>
            <p>Datos del titular y la billetera para esta cuenta operativa.</p>
            <div className="account-settings-fields">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label><span>Alias</span><input value={selected.alias || ''} onChange={(event) => setSelected((current) => ({ ...current, alias: event.target.value }))} /></label>
                <label><span>CUIL</span><input value={selected.cuil || ''} onChange={(event) => setSelected((current) => ({ ...current, cuil: event.target.value }))} /></label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <label><span>Contraseña</span><input value={selected.password || ''} onChange={(event) => setSelected((current) => ({ ...current, password: event.target.value }))} /></label>
                <label><span>Tipo de cuenta</span>
                  <select value={selected.typeId || ''} onChange={(event) => setSelected((current) => ({ ...current, typeId: event.target.value }))}>
                    <option value="">Seleccionar</option>
                    {(data.accountTypes || []).map((type) => (
                      <option value={type.id} key={type.id}>{type.nombre}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="account-settings-note"><span>Nota</span><textarea rows="4" value={selected.note || ''} onChange={(event) => setSelected((current) => ({ ...current, note: event.target.value }))} /></label>
            </div>
            <div className="modal-actions">
              <button type="button" className="close-button" onClick={saveAccountSettings}>Listo <Check size={16} /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  </>
}

export default App
