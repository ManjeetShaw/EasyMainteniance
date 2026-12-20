import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, CalendarDays, HandCoins, Receipt, AlertTriangle, FileBarChart, Settings as Cog, LogOut, Menu, X, Bell, Megaphone, Building2, UserCircle } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import { cx } from './ui.jsx';

const ADMIN_NAV = [
  ['/', 'Dashboard', LayoutDashboard], ['/residents', 'Residents / Flats', Users], ['/registers', 'Monthly Registers', CalendarDays], ['/collections', 'Collections', HandCoins],
  ['/expenses', 'Expenses', Receipt], ['/dues', 'Outstanding Dues', AlertTriangle], ['/reports', 'Financial Reports', FileBarChart], ['/notices', 'Notice Board', Megaphone], ['/settings', 'Settings', Cog],
];
const RESIDENT_NAV = [
  ['/', 'Home', LayoutDashboard], ['/my', 'My Profile & Payments', UserCircle], ['/registers', 'Community Statements', CalendarDays], ['/notices', 'Notice Board', Megaphone], ['/reports', 'Reports', FileBarChart], ['/settings', 'Settings', Cog],
];

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    let alive = true;
    const poll = () => api('/notifications').then((r) => alive && setUnread(r.unread)).catch(() => {});
    poll();
    const t = setInterval(poll, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [loc.pathname]);

  const items = isAdmin ? ADMIN_NAV : RESIDENT_NAV;
  const sidebar = (
    <div className="flex h-full flex-col bg-navy-900 text-slate-200">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <span className="rounded-lg bg-emerald-500 p-1.5 text-white"><Building2 size={20} /></span>
        <div><p className="text-sm font-bold leading-tight tracking-wide text-white">UTTARAYAN</p><p className="text-[11px] text-slate-400">Community Portal</p></div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {items.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition', isActive ? 'bg-emerald-500/15 text-emerald-300' : 'text-slate-300 hover:bg-white/5 hover:text-white')}>
            <Icon size={18} />{label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="mb-2 px-2"><p className="truncate text-sm font-semibold text-white">{user.name}</p><p className="text-xs text-slate-400">{isAdmin ? 'Administrator' : 'Resident'}</p></div>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white"><LogOut size={18} />Logout</button>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen lg:flex">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 animate-fadeIn">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
          <p className="hidden text-sm font-medium text-slate-500 lg:block">UTTARAYAN Apartment</p>
          <button onClick={() => nav('/notifications')} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Notifications">
            <Bell size={20} />
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
          </button>
        </header>
        <main className="flex-1 p-4 sm:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
