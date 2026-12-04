import {
  CheckSquare,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import React from 'react';
import { useAuth } from '../context/AuthContext';
import { formatEAT, formatKes, WHATSAPP_HELP_URL } from '../types';

export type AppRoute =
  | '/'
  | '/tasks'
  | '/wallet'
  | '/referrals'
  | '/packages'
  | '/contact'
  | '/admin'
  | '/auth';

interface AppShellProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

export function AppShell({ currentRoute, onNavigate, children }: AppShellProps) {
  const { firebaseUser, profile, isAdmin, logout } = useAuth();

  const primaryNav: Array<{ label: string; route: AppRoute; icon: typeof LayoutDashboard }> = [
    { label: 'Dashboard', route: '/', icon: LayoutDashboard },
    { label: 'Tasks', route: '/tasks', icon: CheckSquare },
    { label: 'Wallet', route: '/wallet', icon: Wallet },
    { label: 'Referrals', route: '/referrals', icon: Users },
  ];

  const secondaryNav: Array<{ label: string; route: AppRoute; icon: typeof Layers }> = [
    { label: 'Packages', route: '/packages', icon: Layers },
    { label: 'Support', route: '/contact', icon: HelpCircle },
    ...(isAdmin ? [{ label: 'Admin', route: '/admin' as AppRoute, icon: ShieldCheck }] : []),
  ];

  const lastActiveText = profile?.updatedAt
    ? formatEAT(profile.updatedAt)
    : formatEAT(new Date());

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#0A2540] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#E5E7EB] z-30">
        <div className="px-5 py-4 border-b border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="text-left cursor-pointer"
          >
            <span className="font-display text-[20px] font-bold tracking-tight text-[#0A2540] block leading-none">
              CampusEarn
            </span>
            <span className="mt-1 block text-[12px] text-gray-500 font-mono">
              KES Student Ledger
            </span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            Account
          </p>
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`w-full h-11 px-3 rounded flex items-center gap-3 text-[14px] font-medium transition-colors cursor-pointer text-left ${
                  active
                    ? 'bg-[#0A2540] text-white'
                    : 'text-gray-700 hover:bg-gray-100 hover:text-[#0A2540]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-[#E5E7EB]">
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Operations
            </p>
            {secondaryNav.map((item) => {
              const Icon = item.icon;
              const active = currentRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={`w-full h-11 px-3 rounded flex items-center gap-3 text-[14px] font-medium transition-colors cursor-pointer text-left ${
                    active
                      ? 'bg-[#0A2540] text-white'
                      : 'text-gray-700 hover:bg-gray-100 hover:text-[#0A2540]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Bottom Account & Paystack Badge */}
        <div className="p-4 border-t border-[#E5E7EB] space-y-3 bg-white">
          <div className="px-2.5 py-2 border border-[#E5E7EB] rounded bg-[#F9FAFB] flex items-center gap-2 text-[12px] text-gray-700">
            <Lock className="w-3.5 h-3.5 text-[#1BB954] shrink-0" />
            <span className="font-medium">Secured by Paystack</span>
          </div>

          {firebaseUser ? (
            <div className="space-y-2">
              <div className="text-[12px] leading-snug">
                <p className="font-semibold text-[#0A2540] truncate">
                  {profile?.name || firebaseUser.email}
                </p>
                <p className="text-gray-500 font-mono text-[11px] truncate">
                  Last active: {lastActiveText}
                </p>
              </div>
              <button
                type="button"
                onClick={() => logout().then(() => onNavigate('/'))}
                className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-[13px] font-medium text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/auth')}
              className="w-full h-12 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
            >
              Ingia / Register
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Top Header (360px first) */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-white border-b border-[#E5E7EB] px-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="font-display text-[18px] font-bold tracking-tight text-[#0A2540] whitespace-nowrap"
        >
          CampusEarn
        </button>

        <div className="flex items-center gap-2">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => onNavigate('/wallet')}
              className="h-10 px-3 border border-[#E5E7EB] rounded bg-[#F9FAFB] font-mono text-[12px] font-semibold text-[#0A2540] tabular-nums whitespace-nowrap"
            >
              {formatKes(profile?.balance || 0)}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/auth')}
              className="h-10 px-3.5 bg-[#0A2540] text-white text-[13px] font-semibold rounded whitespace-nowrap"
            >
              Ingia
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-60 pb-24 md:pb-10 min-w-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7">
          {children}

          <footer className="mt-10 pt-5 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12px] text-gray-500">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
              <span>Secured by Paystack · M-Pesa & KES Rails</span>
            </div>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('/packages')}
                className="hover:text-[#0A2540] underline cursor-pointer"
              >
                Packages
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/contact')}
                className="hover:text-[#0A2540] underline cursor-pointer"
              >
                Support
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('/admin')}
                  className="hover:text-[#0A2540] underline cursor-pointer"
                >
                  Admin
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* WhatsApp Help Floating Button (Bottom Right) */}
      <a
        href={WHATSAPP_HELP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="WhatsApp Help"
        className="fixed bottom-20 right-3 md:bottom-6 md:right-6 z-40 h-12 px-4 bg-[#1BB954] text-white rounded border border-[#169E47] flex items-center gap-2 text-[13px] font-semibold hover:bg-[#17A34A] transition-colors"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">WhatsApp Help</span>
        <span className="sm:hidden">Help</span>
      </a>

      {/* Mobile Bottom Tab Bar (360px thumb ergonomics) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white border-t border-[#E5E7EB] grid grid-cols-4"
      >
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#0A2540] font-semibold bg-gray-50' : 'text-gray-500'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-[#0A2540]' : 'text-gray-500'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
