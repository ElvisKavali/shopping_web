import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Camera,
  Receipt,
  Package,
  TrendingUp,
  Scale,
  Bot,
  Bell,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './api.ts';
import type { PageId, User } from './types.ts';
import AuthScreen from './pages/AuthScreen.tsx';
import DashboardPage from './pages/DashboardPage.tsx';
import ScanReceiptPage from './pages/ScanReceiptPage.tsx';
import ReceiptsPage from './pages/ReceiptsPage.tsx';
import ProductsPage from './pages/ProductsPage.tsx';
import PriceHistoryPage from './pages/PriceHistoryPage.tsx';
import PriceComparisonPage from './pages/PriceComparisonPage.tsx';
import AssistantPage from './pages/AssistantPage.tsx';
import NotificationsPage from './pages/NotificationsPage.tsx';
import ReportsPage from './pages/ReportsPage.tsx';
import SettingsPage from './pages/SettingsPage.tsx';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'scan', label: 'Scan Receipt', icon: Camera },
  { id: 'receipts', label: 'My Receipts', icon: Receipt },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'history', label: 'Price History', icon: TrendingUp },
  { id: 'comparison', label: 'Price Comparison', icon: Scale },
  { id: 'assistant', label: 'AI Shopping Assistant', icon: Bot },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'reports', label: 'Reports & Analytics', icon: FileBarChart2 },
  { id: 'settings', label: 'Settings & Profile', icon: Settings },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [page, setPage] = useState<PageId>('dashboard');
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const res = await apiFetch<{ unread_count: number }>('/api/notifications');
      setUnreadCount(res.unread_count || 0);
    } catch {
      // ignore if signed out
    }
  }, []);

  useEffect(() => {
    if (user) {
      refreshUnreadCount();
    }
  }, [user, refreshUnreadCount]);

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setPage('dashboard');
    setUnreadCount(0);
  }

  function navigateTo(next: PageId) {
    setPage(next);
    setMobileMenuOpen(false);
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(authedUser) => {
          setUser(authedUser);
          setPage('dashboard');
        }}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === page) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-white text-slate-900 flex items-center justify-center font-display font-bold text-base">
            L
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            LedgerLens
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      active ? 'text-red-600' : 'text-red-400'
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 shrink-0">
          <div className="text-sm font-medium text-white truncate">{user.fullName}</div>
          <div className="text-xs text-slate-400 truncate">{user.email}</div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-lg font-bold text-white">LedgerLens</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="font-mono-num text-xs font-semibold text-red-400">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <div className="text-sm font-medium text-white truncate">{user.fullName}</div>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 w-full py-2 px-3 rounded-lg bg-slate-800 text-slate-200 text-xs font-medium flex items-center justify-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
              LedgerLens / {activeNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('scan')}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Receipt</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {page === 'dashboard' && (
            <DashboardPage onNavigate={navigateTo} onDataChanged={refreshUnreadCount} />
          )}
          {page === 'scan' && (
            <ScanReceiptPage onNavigate={navigateTo} onDataChanged={refreshUnreadCount} />
          )}
          {page === 'receipts' && <ReceiptsPage onDataChanged={refreshUnreadCount} />}
          {page === 'products' && <ProductsPage onDataChanged={refreshUnreadCount} />}
          {page === 'history' && <PriceHistoryPage />}
          {page === 'comparison' && <PriceComparisonPage />}
          {page === 'assistant' && <AssistantPage />}
          {page === 'notifications' && (
            <NotificationsPage onNavigate={navigateTo} onDataChanged={refreshUnreadCount} />
          )}
          {page === 'reports' && <ReportsPage />}
          {page === 'settings' && (
            <SettingsPage
              user={user}
              onUserUpdated={setUser}
              onDataChanged={refreshUnreadCount}
            />
          )}
        </main>
      </div>
    </div>
  );
}
