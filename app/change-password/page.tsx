'use client';
import { useEffect, useState } from 'react';
import { completePasswordReset } from '@/lib/password-reset-actions';
import AuthShell from '../../components/AuthShell';
import PasswordInput from '../../components/PasswordInput';

export default function ChangePassword() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('email');
    if (value) setEmail(value);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr('');
    if (!/^\d{4}$/.test(code)) { setErr('Enter the four-digit code from your email.'); return; }
    if (a.length < 8) { setErr('Use at least 8 characters.'); return; }
    if (a !== b) { setErr('The two passwords do not match.'); return; }
    setBusy(true);
    const result = await completePasswordReset(email, code, a);
    if (!result.ok) { setErr(result.error || 'Could not change the password. Try again.'); setBusy(false); return; }
    setSuccess(true);
    setBusy(false);
  }

  return <AuthShell>
    {success ? <>
      <div className="auth-done" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></div>
      <h1>Password updated</h1>
      <p className="auth-sub">You can now sign in with your new password.</p>
      <a className="auth-go" href="/login" style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}>Back to sign in</a>
    </> : <>
      <ol className="auth-steps" aria-hidden="true"><li className="on" /><li className={code.length === 4 ? 'on' : ''} /><li className={a.length >= 8 && a === b ? 'on' : ''} /></ol>
      <h1>Reset your password</h1>
      <p className="auth-sub">We emailed a four-digit code to your recovery email. It works once and expires in 10 minutes.</p>
      <form onSubmit={submit} className="auth-form">
        <div className="auth-field"><label htmlFor="reset-email">Recovery email</label><input id="reset-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required /></div>
        <div className="auth-field"><label htmlFor="reset-code">Code from the email</label><input id="reset-code" className="auth-code" inputMode="numeric" autoComplete="one-time-code" maxLength={4} pattern="[0-9]{4}" placeholder="••••" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} required /></div>
        <div className="auth-field"><label htmlFor="pw-new">New password</label><PasswordInput id="pw-new" value={a} onChange={setA} autoComplete="new-password" placeholder="At least 8 characters" required /></div>
        <div className="auth-field"><label htmlFor="pw-again">Repeat new password</label><PasswordInput id="pw-again" value={b} onChange={setB} autoComplete="new-password" required /></div>
        {err && <div className="alert bad" role="alert">{err}</div>}
        <button className="auth-go" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        <a className="auth-alt" href="/login">Back to sign in</a>
      </form>
      <p className="auth-help">No email? Check your spam folder and use the newest code. You can ask for a new one once a minute from the sign-in page. Signed up with a username? Enter the recovery email the owner saved for you.</p>
    </>}
  </AuthShell>;
}
