import ThemeToggle from './ThemeToggle';

/** Sign-in and password reset share one layout: the lit brand panel and a calm form column. */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return <div className="auth">
    <aside className="auth-art" aria-hidden="true">
      <span className="auth-ring" />
      <img src="/brand/logo-dark.png" alt="" className="auth-logo" width={640} height={187} />
      <div className="auth-caption">
        <p>Design and print, from the first quote to collection.</p>
        <span>Tashmak Design &amp; Print</span>
      </div>
    </aside>
    <main className="auth-main">
      <img src="/brand/logo-dark.png" alt="Tashmak Design & Print" className="auth-mobile-logo" width={640} height={187} />
      <div className="auth-panel">{children}</div>
      <footer className="auth-foot"><span>© Tashmak Design &amp; Print</span><ThemeToggle /></footer>
    </main>
  </div>;
}
