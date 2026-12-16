import { authSupabase } from './supabase'

async function callPlatformApi(path, options = {}) {
  if (!authSupabase) throw new Error('Supabase no está configurado.')
  const { data, error: sessionError } = await authSupabase.auth.getSession()
  if (sessionError) throw sessionError
  const token = data.session?.access_token
  if (!token) throw new Error('Iniciá sesión en Caja para consultar las plataformas.')

  const response = await fetch(path, {
    ...options,
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${token}`,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const text = await response.text()
  let result
  try {
    result = text ? JSON.parse(text) : {}
  } catch {
    throw new Error('El servidor de plataformas devolvió una respuesta inválida.')
  }
  if (!response.ok) throw new Error(result.error || 'No se pudo completar la solicitud de plataformas.')
  return result
}

export async function loadGanamosAccounts() {
  const result = await callPlatformApi('/api/ganamos/config')
  return result.accounts
}

export async function saveGanamosAccount({ platformId, username, password }) {
  return callPlatformApi('/api/ganamos/config', {
    method: 'POST',
    body: JSON.stringify({ platformId, username, password }),
  })
}

export async function deleteGanamosAccount(platformId) {
  return callPlatformApi('/api/ganamos/config', {
    method: 'DELETE',
    body: JSON.stringify({ platformId }),
  })
}

export async function createGanamosStatisticsJob({ from, to, platformIds }) {
  return callPlatformApi('/api/ganamos/stats', {
    method: 'POST',
    body: JSON.stringify({ from, to, platformIds }),
  })
}

export async function loadGanamosStatisticsJob(jobId) {
  return callPlatformApi(`/api/ganamos/stats?jobId=${encodeURIComponent(jobId)}`)
}

export async function advanceGanamosStatisticsJob(jobId) {
  return callPlatformApi('/api/ganamos/stats/step', {
    method: 'POST',
    body: JSON.stringify({ jobId }),
  })
}

export async function cancelGanamosStatisticsJob(jobId) {
  return callPlatformApi('/api/ganamos/stats', {
    method: 'POST',
    body: JSON.stringify({ action: 'cancel', jobId }),
  })
}
