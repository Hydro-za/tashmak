'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import Logo, { LogoMark } from './Logo';
import NavIcon from './NavIcons';
import GlobalSearch from './GlobalSearch';
import NotificationBell from './NotificationBell';
import { toast } from './ToastHost';

type Item = { href: string; label: string; icon: string; group?: string };
const GROUP: Record<string, string> = { '/dashboard': 'Work', '/jobs': 'Work', '/my-jobs': 'Work', '/completed': 'Work', '/quotes': 'Work', '/invoices': 'Work', '/customers': 'Shop', '/stock': 'Shop', '/products': 'Shop', '/employees': 'Admin', '/reports': 'Admin', '/settings': 'Admin' };
export type ShellProps = { name: string; roleName: string; isOwner: boolean; perms: string[]; unread: number; children: React.ReactNode };

function navFor(isOwner: boolean, perms: string[]): Item[] {
  const can = (...p: string[]) => isOwner || p.some(x => perms.includes(x));
  const items: Item[] = [];
  if (can('jobs.view_all')) items.push({ href: '/dashboard', label: 'Dashboard', icon: 'dashboard' }, { href: '/jobs', label: 'Jobs', icon: 'jobs' });
  if (can('sales.manage')) items.push({ href: '/quotes', label: 'Quotes', icon: 'quotes' }, { href: '/invoices', label: 'Invoices', icon: 'invoices' });
  if (can('customers.view', 'customers.manage')) items.push({ href: '/customers', label: 'Customers', icon: 'customers' });
  if (can('stock.manage')) items.push({ href: '/stock', label: 'Stock', icon: 'stock' });
  if (can('sales.manage')) items.push({ href: '/products', label: 'Products & Pricing', icon: 'products' });
  // Employee directory, role management and owner accounts are owner-only routes.
  if (isOwner) items.push({ href: '/employees', label: 'Employees', icon: 'employees' });
  if (can('reports.view')) items.push({ href: '/reports', label: 'Reports', icon: 'reports' });
  if (can('settings.manage')) items.push({ href: '/settings', label: 'Settings', icon: 'settings' });
  const works = !isOwner && (perms.some(p => ['jobs.work_design', 'jobs.work_production', 'qc.perform'].includes(p)) || !perms.includes('jobs.view_all'));
  if (works) items.unshift({ href: '/my-jobs', label: 'My jobs', icon: 'my-jobs' }, { href: '/completed', label: 'Completed', icon: 'completed' });
  // Notifications live behind the bell and Profile behind your name, so they are not repeated in the menu.
  return items.map(i => ({ ...i, group: GROUP[i.href] }));
}

export default function Shell({ name, roleName, isOwner, perms, unread, children }: ShellProps) {
  const path = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const items = navFor(isOwner, perms);
  // A short menu (typical for designers and production staff) needs no overflow sheet: Profile gets its own tab.
  const compact = items.length <= 3;
  const on = (href: string) => path === href || path.startsWith(href + '/');
  const viewAll = isOwner || perms.includes('jobs.view_all');
  const canSearch = isOwner || perms.some(p => ['jobs.view_all', 'customers.view', 'employees.view'].includes(p));
  const router = useRouter();
  // Quick keys (not while typing): n new quote, i new invoice, c new customer, ? list them. "/" search lives in GlobalSearch.
  useEffect(() => {
    const can = (p: string) => isOwner || perms.includes(p);
    const keys: [string, string, string][] = ([['n', '/quotes/new', 'sales.manage'], ['i', '/invoices/new', 'sales.manage'], ['c', '/customers/new', 'customers.manage']] as [string, string, string][]).filter(k => can(k[2]));
    const names: Record<string, string> = { n: 'new quote', i: 'new invoice', c: 'new customer' };
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || document.querySelector('.overlay')) return;
      const hit = keys.find(x => x[0] === e.key);
      if (hit) { e.preventDefault(); router.push(hit[1]); }
      else if (e.key === '?') toast(['/ search', ...keys.map(x => x[0] + ' ' + names[x[0]])].join(' · '));
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [isOwner, perms, router]);

  async function signOut() {
    await createClient().auth.signOut();
    window.location.href = '/login';
  }

  return (
    <div className="app">
      <aside className="side glass-surface">
        <div className="brand"><Logo width={168} /></div>
        <nav className="nav" aria-label="Workspace navigation">
          {items.map((item, i) => <Fragment key={item.href}>{item.group && item.group !== items[i - 1]?.group && <span className="navgroup">{item.group}</span>}<Link href={item.href} className={on(item.href) ? 'on' : ''} aria-current={on(item.href) ? 'page' : undefined}><NavIcon name={item.icon} /><span>{item.label}</span></Link></Fragment>)}
        </nav>
        <div className="who">
          <Link href="/profile" className="whoid" aria-label="Your profile">
            <span className="avatar" aria-hidden="true">{name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
            <span className="whotxt"><b>{name}</b><small>{roleName}</small></span>
          </Link>
          <button className="btn sm" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        <div className="hdr glass-surface">
          <span className="mobilemark"><LogoMark size={32} /></span>
          {canSearch ? <GlobalSearch jobBase={viewAll ? '/jobs' : '/my-jobs'} canViewEmployees={isOwner} /> : <b style={{ flex: 1 }}>{name}</b>}
          <NotificationBell initialUnread={unread} jobBase={viewAll ? '/jobs' : '/my-jobs'} canQuotes={isOwner || perms.includes('sales.manage')} />
        </div>
        {children}
      </main>
      {!compact && more && <button type="button" className="moreback" aria-label="Close menu" onClick={() => setMore(false)} />}
      {!compact && more && <div className="moresheet glass-surface" role="menu">
        {items.slice(4).map(item => <Link key={item.href} href={item.href} className={on(item.href) ? 'on' : ''} role="menuitem"><NavIcon name={item.icon} /><span>{item.label}</span></Link>)}
        <Link href="/profile" className={on('/profile') ? 'on' : ''} role="menuitem"><NavIcon name="profile" /><span>Profile</span></Link>
        <button type="button" onClick={signOut} role="menuitem"><NavIcon name="logout" /><span>Sign out</span></button>
      </div>}
      <nav className="bottom glass-surface" aria-label="Primary navigation">
        {(compact ? items : items.slice(0, 4)).map(item => <Link key={item.href} href={item.href} className={on(item.href) ? 'on' : ''} aria-current={on(item.href) ? 'page' : undefined} title={item.label}>
          <NavIcon name={item.icon} />
          <span>{item.label === 'Products & Pricing' ? 'Products' : item.label}</span>
        </Link>)}
        {compact ? <>
          <Link href="/notifications" className={on('/notifications') ? 'on' : ''} aria-current={on('/notifications') ? 'page' : undefined}><NavIcon name="notifications" /><span>Alerts{unread ? ` (${unread})` : ''}</span></Link>
          <Link href="/profile" className={on('/profile') ? 'on' : ''} aria-current={on('/profile') ? 'page' : undefined}><NavIcon name="profile" /><span>Profile</span></Link>
        </> : <button type="button" className={more || items.slice(4).some(i => on(i.href)) || on('/profile') ? 'on' : ''} aria-expanded={more} onClick={() => setMore(m => !m)}>
          <NavIcon name="more" /><span>More</span>
        </button>}
      </nav>
    </div>
  );
}
