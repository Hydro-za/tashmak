'use client';
import { useState } from 'react';
import { createClient } from '../../lib/supabase/client';
import AuthShell from '../../components/AuthShell';
import PasswordInput from '../../components/PasswordInput';
import { requestPasswordReset } from '@/lib/password-reset-actions';

export default function Login() {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');

  const toEmail = (v: string) => {
    v = v.trim().toLowerCase();
    return v.includes('@') ? v : v + '@employees.invalid';
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr('');
    setInfo('');
    const sb = createClient();
    const { error } = await sb.auth.signInWithPassword({ email: toEmail(id), password: pw });
    if (error) {
      setErr('Incorrect username or password.');
      setBusy(false);
      return;
    }
    window.location.href = '/';
  }

  async function forgot() {
    setErr('');
    setInfo('');
    const identifier = id.trim();
    if (!identifier) {
      setErr('Enter your username or registered email address above first.');
      return;
    }
    setBusy(true);
    try {
      const result = await requestPasswordReset(identifier);
      if (!result.ok) {
        setErr(result.error || 'Could not send the reset email. Please try again.');
        setBusy(false);
        return;
      }
      const email = identifier.includes('@') ? identifier.toLowerCase() : '';
      window.location.href = '/change-password' + (email ? '?email=' + encodeURIComponent(email) : '');
    } catch {
      setErr('Could not send the reset email. Please try again in a few minutes.');
      setBusy(false);
    }
  }

  return <AuthShell>
    <h1>Sign in</h1>
    <p className="auth-sub">Use your Tashmak username or email.</p>
    <form onSubmit={submit} className="auth-form">
      <div className="auth-field">
        <label htmlFor="u">Username or email</label>
        <input id="u" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" placeholder="e.g. jsmith" value={id} onChange={e => setId(e.target.value)} required />
      </div>
      <div className="auth-field">
        <div className="auth-label-row"><label htmlFor="p">Password</label><button type="button" className="auth-link" onClick={forgot} disabled={busy}>Forgot password?</button></div>
        <PasswordInput id="p" value={pw} onChange={setPw} autoComplete="current-password" required />
      </div>
      {err && <div className="alert bad" role="alert">{err}</div>}
      {info && <div className="alert ok">{info}</div>}
      <button className="auth-go" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="auth-help">New to the team? The owner creates your account and gives you your username.</p>
  </AuthShell>;
}
