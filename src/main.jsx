import React, { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, Landmark, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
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
    if (signOutError) throw signOutError
  }

  const updateProfile = async ({ displayName, profileColor, invertPublicityExpenses, sectionScroll, animations }) => {
    if (!supabase) throw new Error('Supabase no está configurado.')
    const { data, error: updateError } = await supabase.auth.updateUser({
      data: {
        display_name: displayName,
        profile_color: profileColor,
        invert_publicity_expenses: invertPublicityExpenses,
        section_scroll: sectionScroll,
        animations,
      },
    })
    if (updateError) throw updateError
    if (!data.user) throw new Error('Supabase no devolvió el usuario actualizado.')
    setSession(current => current ? { ...current, user: data.user } : current)
    return data.user
  }

  if (!supabase) return <App />
  if (loading) return <main className="auth-screen">
    <div className="auth-layout auth-loading">
      <div className="auth-loading-mark"><Landmark size={24} strokeWidth={1.6} /></div>
      <span>Comprobando sesión segura…</span>
    </div>
  </main>
  if (!session) return <main className="auth-screen">
    <section className="auth-layout">
      <aside className="auth-aside">
        <div className="auth-brand">
          <div className="auth-brand-mark"><Landmark size={21} strokeWidth={1.7} /></div>
          <div><strong>Caja Europa</strong><span>CONTROL OPERATIVO</span></div>
        </div>
        <div className="auth-art" aria-hidden="true">
          <div className="auth-art-orbit auth-art-orbit-outer" />
          <div className="auth-art-orbit auth-art-orbit-inner" />
          <div className="auth-art-glow" />
          <div className="auth-art-icon"><Landmark size={62} strokeWidth={1.2} /></div>
          <span className="auth-art-dot auth-art-dot-one" />
          <span className="auth-art-dot auth-art-dot-two" />
        </div>
        <div className="auth-aside-copy">
          <span className="auth-eyebrow"><i /> ESPACIO DE TRABAJO</span>
          <h2>Todo en orden.<br /><span>Cada turno cuenta.</span></h2>
          <p>Tu espacio de control operativo, listo para continuar.</p>
        </div>
        <div className="auth-aside-footer"><ShieldCheck size={15} strokeWidth={1.8} /><span>Acceso exclusivo para el equipo</span></div>
      </aside>
      <form className="auth-card" onSubmit={signIn}>
        <div className="auth-card-heading">
          <span className="auth-eyebrow">BIENVENIDO DE NUEVO</span>
          <h1>Iniciar sesión</h1>
          <p>Ingresá con tu cuenta autorizada de Caja.</p>
        </div>
        <div className="auth-fields">
          <label><span>Correo electrónico</span><div className="auth-input-wrap"><Mail size={17} strokeWidth={1.7} aria-hidden="true" /><input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required disabled={submitting} placeholder="nombre@equipo.com" /></div></label>
          <label><span>Contraseña</span><div className="auth-input-wrap"><LockKeyhole size={17} strokeWidth={1.7} aria-hidden="true" /><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required disabled={submitting} placeholder="Tu contraseña" /></div></label>
        </div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button type="submit" disabled={submitting}><span>{submitting ? 'Ingresando…' : 'Ingresar'}</span><ArrowRight size={17} strokeWidth={2} /></button>
        <div className="auth-card-note"><LockKeyhole size={13} strokeWidth={1.8} /><span>Conexión privada · Caja Europa</span></div>
      </form>
    </section>
  </main>
  return <App authUser={session.user} onSignOut={signOut} onUpdateProfile={updateProfile} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthGate />
  </StrictMode>,
)
