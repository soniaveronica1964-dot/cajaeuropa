import {
  encryptPassword,
  getServiceClient,
  HttpError,
  readJsonBody,
  requireUser,
  sendError,
  sendJson,
} from '../../server/ganamos.js'

const accountColumns = 'id, user_id, caja_id, plataforma_id, proveedor, username, password_ciphertext, password_iv, password_tag'

async function loadPlatform(client, platformId) {
  const { data, error } = await client
    .from('plataformas')
    .select('id, caja_id')
    .eq('id', platformId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'No existe la plataforma seleccionada en la configuración de Caja.')
  return data
}

export default async function handler(request, response) {
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
    response.setHeader('Allow', 'GET, POST, DELETE')
    return sendJson(response, 405, { error: 'Método no permitido.' })
  }

  try {
    const user = await requireUser(request)
    const client = getServiceClient()

    if (request.method === 'GET') {
      const { data, error } = await client
        .from('integraciones_plataformas')
        .select('caja_id, plataforma_id, proveedor, username, updated_at')
        .eq('user_id', user.id)
        .eq('proveedor', 'ganamos')
        .order('plataforma_id', { ascending: true })
      if (error) throw error
      return sendJson(response, 200, { accounts: data || [] })
    }

    const body = readJsonBody(request)
    const platformId = Number(body.platformId)
    if (!Number.isSafeInteger(platformId) || platformId <= 0) {
      return sendJson(response, 400, { error: 'Seleccioná una plataforma válida.' })
    }
    const platform = await loadPlatform(client, platformId)

    if (request.method === 'DELETE') {
      const { error } = await client
        .from('integraciones_plataformas')
        .delete()
        .eq('user_id', user.id)
        .eq('plataforma_id', platformId)
        .eq('proveedor', 'ganamos')
      if (error) throw error
      return sendJson(response, 200, { deleted: true })
    }

    const username = String(body.username || '').trim()
    const password = String(body.password || '')
    if (!username || username.length > 200) return sendJson(response, 400, { error: 'Ingresá el usuario de Ganamos.' })

    const { data: existing, error: existingError } = await client
      .from('integraciones_plataformas')
      .select(accountColumns)
      .eq('user_id', user.id)
      .eq('plataforma_id', platformId)
      .eq('proveedor', 'ganamos')
      .maybeSingle()
    if (existingError) throw existingError
    if (!password && !existing) return sendJson(response, 400, { error: 'Ingresá la contraseña de Ganamos.' })
    if (password.length > 1000) return sendJson(response, 400, { error: 'La contraseña ingresada es demasiado larga.' })

    const encrypted = password ? encryptPassword(password) : {
      password_ciphertext: existing.password_ciphertext,
      password_iv: existing.password_iv,
      password_tag: existing.password_tag,
    }
    const { error } = await client
      .from('integraciones_plataformas')
      .upsert({
        user_id: user.id,
        caja_id: platform.caja_id,
        plataforma_id: platform.id,
        proveedor: 'ganamos',
        username,
        ...encrypted,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,plataforma_id' })
    if (error) throw error
    return sendJson(response, 200, {
      account: { caja_id: platform.caja_id, plataforma_id: platform.id, proveedor: 'ganamos', username },
    })
  } catch (error) {
    return sendError(response, error)
  }
}