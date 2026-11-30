import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useHash, segments, navigate, currentRoute } from '@/lib/hash'
import { TEAM_NAME } from '@/lib/config'
import { AdminHeader } from '@/components/chrome'
import { Spinner } from '@/components/bits'
import PublicSchedule from '@/pages/PublicSchedule'
import PublicSignup from '@/pages/PublicSignup'
import AdminLogin from '@/pages/AdminLogin'
import AdminRaces from '@/pages/AdminRaces'
import AdminRaceDetail from '@/pages/AdminRaceDetail'
import AdminRoster from '@/pages/AdminRoster'
import AdminImport from '@/pages/AdminImport'
import AdminSettings from '@/pages/AdminSettings'
import AdminAccessGate from '@/pages/AdminAccessGate'
import AdminPreview from '@/pages/AdminPreview'
import ConsoleTeams, { type ConsoleTeamsPreview } from '@/pages/ConsoleTeams'
import ConsoleTeamDetail, { type ConsoleTeamPreview } from '@/pages/ConsoleTeamDetail'
import Join, { type JoinPreview } from '@/pages/Join'
import AccountHome, { type AccountHomePreview } from '@/pages/AccountHome'
import Onboard, { type OnboardPreview } from '@/pages/Onboard'
import AcceptInvite, { type AcceptInvitePreview } from '@/pages/AcceptInvite'
import InviteAuth, { type InviteAuthPreview } from '@/pages/InviteAuth'
import ForgotPassword from '@/pages/ForgotPassword'
import ResetPassword from '@/pages/ResetPassword'
import DesignFoundation from '@/pages/DesignFoundation'
import { SoftwareHome } from '@/pages/HomeMockups'
import { getTenant, clearTenantCache } from '@/lib/api'
import { setTeamName, setTenantSlug } from '@/lib/tenant'

type TenantLoad =
  | { state: 'loading' }
  | { state: 'notfound' }
  | { state: 'ok'; status: string; id: string }

export default function App() {
  const route = useHash()
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [tenantResult, setTenantResult] = useState<{
    slug: string
    load: Exclude<TenantLoad, { state: 'loading' }>
  } | null>(null)

  useEffect(() => {
    const previewRoute = segments(currentRoute())
    if (previewRoute[0] === 'mockups' && previewRoute[1] === 'admin') return
    // PKCE emails carry ?code=…. Implicit emails are marked with
    // ?auth_callback=1 before Supabase consumes their #access_token=… fragment.
    const params = new URLSearchParams(window.location.search)
    const inviteToken = params.get('invite')
    const inviteReturn = inviteToken && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(inviteToken)
      ? `/invite/${inviteToken}`
      : null
    const fromEmailLink = params.has('code') || params.get('auth_callback') === '1' || !!inviteReturn
    const fromRecoveryLink = segments(currentRoute())[0] === 'reset-password'
      || params.get('recovery') === '1'
    let emailReturnHandled = false

    const finishEmailReturn = () => {
      if (emailReturnHandled || !fromEmailLink || fromRecoveryLink) return
      emailReturnHandled = true
      window.history.replaceState(null, '', window.location.pathname)
      const back = inviteReturn || sessionStorage.getItem('crewlist_auth_return')
      sessionStorage.removeItem('crewlist_auth_return')
      navigate(back || '/login')
    }

    const failEmailReturn = () => {
      if (emailReturnHandled || !fromEmailLink || fromRecoveryLink) return
      emailReturnHandled = true
      setSession(null)
      setAuthReady(true)
      if (inviteReturn) {
        sessionStorage.setItem('crewlist_invite_notice', 'We couldn’t sign you in automatically. If your email is already confirmed, sign in with your password to continue.')
      }
      window.history.replaceState(null, '', window.location.pathname)
      const back = inviteReturn || sessionStorage.getItem('crewlist_auth_return') || '/login'
      navigate(back)
    }

    // A stalled Auth callback must never become a permanent loading page. The
    // invitation token in the URL lets the recipient continue with a password
    // even when the email opened in another browser or storage was unavailable.
    const callbackWatchdog = window.setTimeout(() => {
      if (fromRecoveryLink) {
        if (inviteReturn) sessionStorage.setItem('crewlist_auth_return', inviteReturn)
        setAuthReady(true)
        window.history.replaceState(null, '', window.location.pathname)
        navigate('/reset-password')
      } else {
        failEmailReturn()
      }
    }, 12000)

    supabase.auth.getSession().then(({ data }) => {
      window.clearTimeout(callbackWatchdog)
      setSession(data.session)
      setAuthReady(true)
      // Auth events can fire before this React subscription exists. Resolve
      // emailed callbacks here as well so routing never depends on event timing.
      if (fromRecoveryLink) {
        if (inviteReturn) sessionStorage.setItem('crewlist_auth_return', inviteReturn)
        window.history.replaceState(null, '', window.location.pathname)
        navigate('/reset-password')
      } else if (fromEmailLink) {
        if (data.session) finishEmailReturn()
        else failEmailReturn()
      }
    }).catch(() => {
      window.clearTimeout(callbackWatchdog)
      setSession(null)
      setAuthReady(true)
      if (fromRecoveryLink) {
        if (inviteReturn) sessionStorage.setItem('crewlist_auth_return', inviteReturn)
        window.history.replaceState(null, '', window.location.pathname)
        navigate('/reset-password')
      } else {
        failEmailReturn()
      }
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') {
        if (inviteReturn) sessionStorage.setItem('crewlist_auth_return', inviteReturn)
        window.history.replaceState(null, '', window.location.pathname)
        navigate('/reset-password')
        return
      }
      if (event === 'SIGNED_IN') finishEmailReturn()
    })
    return () => {
      window.clearTimeout(callbackWatchdog)
      sub.subscription.unsubscribe()
    }
  }, [])

  const seg = segments(route)
  const slug = seg[0] === 't' ? seg[1] : null

  // Load whichever team the URL points at (multi-tenant).
  useEffect(() => {
    if (!slug) return
    setTenantSlug(slug)
    clearTenantCache()
    setTeamName(TEAM_NAME) // fallback wordmark until the real name lands
    let cancelled = false
    getTenant()
      .then(t => {
        if (cancelled) return
        setTeamName(t.name)
        setTenantResult({ slug, load: { state: 'ok', status: t.status ?? 'active', id: t.id } })
      })
      .catch(() => { if (!cancelled) setTenantResult({ slug, load: { state: 'notfound' } }) })
    return () => { cancelled = true }
  }, [slug])

  const tenantLoad: TenantLoad = slug && tenantResult?.slug === slug
    ? tenantResult.load
    : { state: 'loading' }

  const signOut = async () => { await supabase.auth.signOut() }
  const center = (node: React.ReactNode) => <div className="min-h-100dvh grid place-content-center">{node}</div>

  // Password recovery lives outside tenant routing so it also works for
  // console, invitation and onboarding return destinations.
  if (seg[0] === 'forgot-password') return <ForgotPassword />
  if (seg[0] === 'reset-password') return <ResetPassword session={session} authReady={authReady} />

  // Isolated design previews; the production root remains Scallywag.
  if (seg[0] === 'mockups' && seg[1] === 'admin') return <AdminPreview />
  if (seg[0] === 'mockups' && seg[1] === 'auth') {
    const page = seg[2] ?? 'login'
    const state = seg[3] ?? 'default'
    if (page === 'login') {
      if (state === 'loading') return <AdminLogin key="login-loading" crewlist preview="loading" />
      if (state === 'error') return <AdminLogin key="login-error" crewlist preview="error" />
      return <AdminLogin key="login-default" crewlist preview="default" />
    }
    if (page === 'forgot-password') {
      if (state === 'loading') return <ForgotPassword key="forgot-loading" preview="loading" />
      if (state === 'error') return <ForgotPassword key="forgot-error" preview="error" />
      if (state === 'sent') return <ForgotPassword key="forgot-sent" preview="sent" />
      if (state === 'invitation') return <ForgotPassword key="forgot-invitation" preview="invitation" />
      return <ForgotPassword key="forgot-default" preview="default" />
    }
    if (page === 'reset-password') {
      if (state === 'checking') return <ResetPassword key="reset-checking" session={null} authReady preview="checking" />
      if (state === 'invalid') return <ResetPassword key="reset-invalid" session={null} authReady preview="invalid" />
      if (state === 'validation') return <ResetPassword key="reset-validation" session={null} authReady preview="validation" />
      if (state === 'mismatch') return <ResetPassword key="reset-mismatch" session={null} authReady preview="mismatch" />
      if (state === 'loading') return <ResetPassword key="reset-loading" session={null} authReady preview="loading" />
      if (state === 'error') return <ResetPassword key="reset-error" session={null} authReady preview="error" />
      if (state === 'success') return <ResetPassword key="reset-success" session={null} authReady preview="success" />
      if (state === 'warning') return <ResetPassword key="reset-warning" session={null} authReady preview="warning" />
      return <ResetPassword key="reset-form" session={null} authReady preview="form" />
    }
  }
  if (seg[0] === 'mockups' && seg[1] === 'onboarding') {
    const page = seg[2] ?? 'join'
    const state = seg[3] ?? 'default'
    if (page === 'join') {
      const allowed: JoinPreview[] = ['default', 'checking', 'available', 'taken', 'validation', 'loading', 'error', 'sent', 'signed-in']
      const preview = allowed.includes(state as JoinPreview) ? state as JoinPreview : 'default'
      return <Join key={`join-${preview}`} session={null} preview={preview} />
    }
    if (page === 'account') {
      const allowed: AccountHomePreview[] = ['default', 'loading', 'empty', 'error', 'suspended']
      const preview = allowed.includes(state as AccountHomePreview) ? state as AccountHomePreview : 'default'
      return <AccountHome key={`account-${preview}`} email="alex@example.com" userId="synthetic-user" preview={preview} />
    }
    if (page === 'wizard') {
      const allowed: OnboardPreview[] = [
        'loading', 'error', 'team', 'team-loading', 'team-error',
        'calendar', 'calendar-preview', 'calendar-empty', 'calendar-loading', 'calendar-error',
        'crew', 'crew-ready', 'crew-loading', 'crew-error', 'live', 'live-imported',
      ]
      const preview = allowed.includes(state as OnboardPreview) ? state as OnboardPreview : 'team'
      return <Onboard key={`wizard-${preview}`} email="alex@example.com" preview={preview} />
    }
  }
  if (seg[0] === 'mockups' && seg[1] === 'invitations') {
    const page = seg[2] ?? 'auth'
    const state = seg[3] ?? 'setup'
    if (page === 'auth') {
      const allowed: InviteAuthPreview[] = [
        'loading', 'invalid', 'setup', 'signin', 'notice', 'validation',
        'setup-loading', 'setup-error', 'existing-account', 'sent', 'signin-loading', 'signin-error',
      ]
      const preview = allowed.includes(state as InviteAuthPreview) ? state as InviteAuthPreview : 'setup'
      return <InviteAuth key={`invite-auth-${preview}`} token="11111111-1111-4111-8111-111111111111" preview={preview} />
    }
    if (page === 'accept') {
      const allowed: AcceptInvitePreview[] = ['accepting', 'success', 'error', 'incomplete']
      const preview = allowed.includes(state as AcceptInvitePreview) ? state as AcceptInvitePreview : 'accepting'
      return (
        <AcceptInvite
          key={`invite-accept-${preview}`}
          token={preview === 'incomplete' ? '' : '11111111-1111-4111-8111-111111111111'}
          email="invited.admin@testing101.invalid"
          onSignOut={async () => {}}
          preview={preview}
        />
      )
    }
  }
  if (seg[0] === 'mockups' && seg[1] === 'signup' && seg[2] === 'closed') {
    return <PublicSignup key="signup-closed-preview" preview previewClosed />
  }
  if (seg[0] === 'mockups' && seg[1] === 'signup') return <PublicSignup key="signup-open-preview" preview />
  if (seg[0] === 'mockups' && seg[1] === 'schedule') return <PublicSchedule preview />
  if (seg[0] === 'mockups' && seg[1] === 'home') return <SoftwareHome />
  if (seg[0] === 'mockups' && seg[1] === 'console') {
    const page = seg[2] ?? 'teams'
    const state = seg[3] ?? 'ready'
    if (page === 'team') {
      const allowed: ConsoleTeamPreview[] = ['ready', 'loading', 'error', 'denied', 'confirm', 'notice', 'busy']
      const preview = allowed.includes(state as ConsoleTeamPreview) ? state as ConsoleTeamPreview : 'ready'
      return (
        <ConsoleTeamDetail
          key={`console-team-${preview}`}
          teamId="preview-sea-wolf"
          email="console.owner@example.com"
          onSignOut={() => {}}
          preview={preview}
        />
      )
    }
    const allowed: ConsoleTeamsPreview[] = ['ready', 'loading', 'error', 'denied', 'empty']
    const preview = allowed.includes(state as ConsoleTeamsPreview) ? state as ConsoleTeamsPreview : 'ready'
    return <ConsoleTeams key={`console-teams-${preview}`} email="console.owner@example.com" onSignOut={() => {}} preview={preview} />
  }
  if (seg[0] === 'mockups') return <DesignFoundation />

  // ---- Crewlist console (super admin) ----
  if (seg[0] === 'console') {
    if (!authReady) return center(<Spinner />)
    if (!session) {
      sessionStorage.setItem('crewlist_auth_return', currentRoute())
      return <AdminLogin crewlist />
    }
    const email = session.user.email ?? ''
    return seg[1]
      ? <ConsoleTeamDetail teamId={seg[1]} email={email} onSignOut={signOut} />
      : <ConsoleTeams email={email} onSignOut={signOut} />
  }

  // ---- join / login ----
  if (seg[0] === 'join') {
    if (!authReady) return center(<Spinner />)
    return <Join session={session} />
  }
  if (seg[0] === 'login') {
    if (!authReady) return center(<Spinner />)
    if (!session) {
      sessionStorage.setItem('crewlist_auth_return', '/login')
      return <AdminLogin crewlist />
    }
    return <AccountHome email={session.user.email ?? ''} userId={session.user.id} />
  }

  // ---- co-admin invite acceptance ----
  if (seg[0] === 'invite') {
    if (!authReady) return center(<Spinner />)
    const token = seg[1] ?? ''
    if (!session) {
      sessionStorage.setItem('crewlist_auth_return', currentRoute())
      return <InviteAuth token={token} />
    }
    return <AcceptInvite key={token || 'incomplete'} token={token} email={session.user.email ?? ''} onSignOut={signOut} />
  }

  // The neutral Crewlist homepage lives at the root. Team schedules retain
  // their direct /t/<slug>/schedule links; Auth callbacks still finish first.
  if (seg.length === 0) {
    const params = new URLSearchParams(window.location.search)
    const authCallback = params.has('code')
      || params.get('auth_callback') === '1'
      || params.get('recovery') === '1'
      || params.has('invite')
    if (!authCallback) return <SoftwareHome production />
  }

  // ---- tenant routes: /t/<slug>/... ----
  if (!slug) return center(<Spinner label="Loading Crewlist…" />)
  if (tenantLoad.state === 'loading') return center(<Spinner label="Loading team…" />)
  if (tenantLoad.state === 'notfound') {
    return (
      <main className="page py-16">
        <div className="panel p-8 text-center space-y-2">
          <p className="font-semibold" style={{ fontSize: 20 }}>No team at this address</p>
          <p className="text-sm" style={{ color: 'hsl(var(--slate))' }}>
            Check the link you were sent, or start your own team on Crewlist.
          </p>
          <button className="btn-primary mt-2" onClick={() => navigate('/join')}>Go to Crewlist</button>
        </div>
      </main>
    )
  }

  // Suspended teams: neutral notice, data untouched. The owner manages this
  // from the console; there is no self-serve reactivate.
  if (tenantLoad.state === 'ok' && tenantLoad.status === 'suspended') {
    return (
      <main className="page py-16">
        <div className="panel p-8 text-center space-y-2">
          <p className="font-semibold" style={{ fontSize: 20 }}>This team is currently unavailable</p>
          <p className="text-sm" style={{ color: 'hsl(var(--slate))' }}>
            Its races, crew and sign-ups are safe. If you admin this team, contact Crewlist to reactivate it.
          </p>
        </div>
      </main>
    )
  }

  const page = seg[2] ?? 'schedule'

  // ---- public ----
  if (page === 'signup') return <PublicSignup />
  if (page === 'schedule') return <PublicSchedule />

  // ---- onboarding wizard (team admin, just created) ----
  if (page === 'onboard') {
    if (!authReady) return center(<Spinner />)
    if (!session) {
      sessionStorage.setItem('crewlist_auth_return', currentRoute())
      return <AdminLogin crewlist />
    }
    return (
      <AdminAccessGate key={`${tenantLoad.id}:${session.user.id}`} tenantId={tenantLoad.id} userId={session.user.id} onSignOut={signOut}>
        <Onboard email={session.user.email ?? ''} />
      </AdminAccessGate>
    )
  }

  // ---- admin ----
  if (page === 'admin') {
    if (!authReady) return center(<Spinner />)
    if (!session) return <AdminLogin />
    const sub = seg[3] ?? 'races'
    return (
      <AdminAccessGate key={`${tenantLoad.id}:${session.user.id}`} tenantId={tenantLoad.id} userId={session.user.id} onSignOut={signOut}>
        <div className="cl-root cl-admin-app">
          <AdminHeader onSignOut={signOut} />
          {sub === 'races' && seg[4] && <AdminRaceDetail raceId={seg[4]} />}
          {sub === 'races' && !seg[4] && <AdminRaces />}
          {sub === 'roster' && <AdminRoster crewId={seg[4]} />}
          {sub === 'import' && <AdminImport />}
          {sub === 'settings' && <AdminSettings />}
          {!['races', 'roster', 'import', 'settings'].includes(sub) && <AdminRaces />}
        </div>
      </AdminAccessGate>
    )
  }

  return <PublicSchedule />
}
