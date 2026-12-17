'use client';
import { useEffect, useState } from 'react';
import { completePasswordReset, requestPasswordReset } from '@/lib/password-reset-actions';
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
  const [info, setInfo] = useState('');
  // The server sends at most one code a minute per email; a code was just requested on the sign-in page.
  const [wait, setWait] = useState(60);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function resend() {
    setErr(''); setInfo('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setErr('Enter the email the code is sent to first.'); return; }
    setBusy(true);
    const result = await requestPasswordReset(email);
    setBusy(false);
    if (!result.ok) { setErr(result.error || 'Could not send a new code. Try again in a few minutes.'); return; }
    setCode(''); setWait(60);
    setInfo('If that email belongs to an account, a new code is on its way. It replaces any earlier code.');
  }

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get('email');
    if (value) setEmail(value);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr('');
    if (!/^\d{4}$/.test(code)) { setErr('Enter the four-digit code from your email.'); return; }
    if (a.length < 8 || a.length > 128) { setErr('Use 8 to 128 characters.'); return; }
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
      <p className="auth-sub">If the details you entered match an account, a 4-digit code has been emailed to it.</p>
      <form onSubmit={submit} className="auth-form">
        <div className="auth-field">
          <label htmlFor="reset-email">Email the code was sent to</label>
          <input id="reset-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required />
          <span className="auth-hint">Staff: the recovery email the owner saved for you. Owner: your sign-in email.</span>
        </div>
        <div className="auth-field">
          <div className="auth-label-row"><label htmlFor="reset-code">4-digit code</label><button type="button" className="auth-link" onClick={resend} disabled={busy || wait > 0}>{wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}</button></div>
          <input id="reset-code" className="auth-code" inputMode="numeric" autoComplete="one-time-code" maxLength={4} pattern="[0-9]{4}" placeholder="••••" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} required />
          <span className="auth-hint">Works once, for 10 minutes. After 5 wrong tries it stops working; send a new code.</span>
        </div>
        <div className="auth-field"><label htmlFor="pw-new">New password</label><PasswordInput id="pw-new" value={a} onChange={setA} autoComplete="new-password" placeholder="8 to 128 characters" required /></div>
        <div className="auth-field"><label htmlFor="pw-again">Repeat new password</label><PasswordInput id="pw-again" value={b} onChange={setB} autoComplete="new-password" required /></div>
        {err && <div className="alert bad" role="alert">{err}</div>}
        {info && <div className="alert ok">{info}</div>}
        <button className="auth-go" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        <a className="auth-alt" href="/login">Back to sign in</a>
      </form>
      <p className="auth-help">No email? Check your spam folder and always use the newest code. Only one code can be sent each minute.</p>
    </>}
  </AuthShell>;
}
