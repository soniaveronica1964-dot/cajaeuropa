import React, { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { authSupabase as supabase } from './lib/supabase'
import './styles.css'

function AuthGate() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!supabase) return undefined
    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)
      setLoading(false)
      setError('')
    })
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError(sessionError.message)
      setSession(data.session)
      setLoading(false)
    }).catch(reason => {
      if (!active) return
      setError(reason.message || 'No se pudo comprobar la sesión de Caja.')
      setLoading(false)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const signIn = async event => {
    event.preventDefault()
    if (!supabase) return
    setSubmitting(true)
    setError('')
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (signInError) setError(signInError.message || 'No se pudo iniciar sesión.')
    } catch (reason) {
      setError(reason.message || 'No se pudo iniciar sesión.')
    } finally {
      setSubmitting(false)
    }
  }

  const signOut = async () => {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setError(signOutError.message || 'No se pudo cerrar la sesión.')
  }

  if (!supabase) return <App />
  if (loading) return <div className="auth-screen"><div className="auth-card">Comprobando sesión segura…</div></div>
  if (!session) return <main className="auth-screen">
    <form className="auth-card" onSubmit={signIn}>
      <div className="auth-brand"><strong>Caja Europa</strong><span>Control operativo</span></div>
      <h1>Iniciar sesión</h1>
      <p>Ingresá con tu cuenta autorizada de Caja.</p>
      <label><span>Correo electrónico</span><input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required disabled={submitting} /></label>
      <label><span>Contraseña</span><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required disabled={submitting} /></label>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <button type="submit" disabled={submitting}>{submitting ? 'Ingresando…' : 'Ingresar'}</button>
    </form>
  </main>
  return <App authUser={session.user} onSignOut={signOut} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
)
