import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  Building2,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface PortalLayoutProps {
  children: React.ReactNode;
  portalType: 'admin' | 'business';
  selectedBusinessId?: string;
  onSelectBusinessId?: (id: string) => void;
}

export function PortalLayout({
  children,
  portalType,
  selectedBusinessId,
  onSelectBusinessId,
}: PortalLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const adminNav = [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/businesses', label: 'Businesses', icon: Building2 },
    { to: '/admin/users', label: 'Users & Roles', icon: Users },
    { to: '/admin/ai-config', label: 'AI & Prompts', icon: Bot },
    { to: '/admin/qr-nfc', label: 'QR & NFC Tags', icon: QrCode },
  ];

  const businessNav = [
    { to: '/business', label: 'Analytics Overview', icon: LayoutDashboard, end: true },
    { to: '/business/profile', label: 'Business Profile', icon: Building2 },
    { to: '/business/ai-prompt', label: 'AI Prompt Settings', icon: Bot },
    { to: '/business/qr-nfc', label: 'QR & NFC Codes', icon: QrCode },
    { to: '/business/history', label: 'Review History', icon: History },
  ];

  const navItems = portalType === 'admin' ? adminNav : businessNav;

  const activeBiz =
    portalType === 'business' && user?.assigned_businesses?.length
      ? user.assigned_businesses.find((b) => b.business_id === selectedBusinessId) ||
        user.assigned_businesses[0]
      : null;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-5">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/30">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-base font-bold tracking-tight text-white">ReviewPulse AI</div>
            <div className="text-[11px] font-medium text-indigo-300">
              {portalType === 'admin' ? 'Super Admin Portal' : 'Business Portal'}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {portalType === 'business' && user?.assigned_businesses && user.assigned_businesses.length > 0 && (
        <div className="border-b border-slate-800 px-4 py-3">
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Active Business
          </label>
          {user.assigned_businesses.length > 1 && onSelectBusinessId ? (
            <select
              value={activeBiz?.business_id || ''}
              onChange={(e) => onSelectBusinessId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            >
              {user.assigned_businesses.map((b) => (
                <option key={b.business_id} value={b.business_id}>
                  {b.business_name}
                </option>
              ))}
            </select>
          ) : (
            <div className="rounded-lg bg-slate-800/80 px-3 py-2 text-sm font-medium text-white">
              {activeBiz?.business_name}
            </div>
          )}
          {activeBiz && (
            <a
              href={`/${activeBiz.business_slug}`}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 hover:text-indigo-200"
            >
              Open Public Review Page <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`
              }
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-800/70 p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-indigo-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{user?.full_name}</div>
            <div className="truncate text-xs text-slate-400">{user?.role.replace('_', ' ')}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            <Menu className="h-4 w-4" /> Menu
          </button>
          <span className="font-display text-sm font-bold text-slate-900">ReviewPulse AI</span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
