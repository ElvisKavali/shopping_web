import { useState, type FormEvent } from 'react';
import { Receipt, TrendingDown, ShieldCheck, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api.ts';
import type { User } from '../types.ts';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [issuedResetToken, setIssuedResetToken] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await apiFetch<{ user: User; token: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'register') {
        const res = await apiFetch<{ user: User; token: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        });
        setAuthToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ ok: boolean; message: string; resetToken?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setInfo(res.message);
        if (res.resetToken) {
          setIssuedResetToken(res.resetToken);
          setResetToken(res.resetToken);
        }
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, resetToken, newPassword: password }),
        });
        setInfo(res.message);
        setPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left Navy Narrative Panel */}
      <aside className="lg:col-span-5 bg-slate-900 text-slate-100 p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white text-slate-900 flex items-center justify-center font-display font-bold text-lg">
              L
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-white">
              LedgerLens
            </span>
          </div>

          <div className="mt-14 max-w-md">
            <h1 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Track every receipt. Spot every price shift.
            </h1>
            <p className="mt-4 text-slate-300 text-base leading-relaxed">
              Scan supermarket, pharmacy, and retail receipts with AI vision, match identical products automatically, and measure personal inflation across your actual shopping history.
            </p>
          </div>

          <div className="mt-10 space-y-6 max-w-md border-t border-slate-800 pt-8">
            <div className="flex items-start gap-3.5">
              <Receipt className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">AI Receipt Extraction & Review</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Extract stores, quantities, unit prices, discounts, and taxes from photos or PDFs with human confirmation before saving.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <TrendingDown className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">Automated Price Comparison Engine</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Compare identical package sizes across Naivas, Carrefour, Quickmart, and other stores with dated historical records.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-white">Private Personal Ledger</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Each account maintains isolated receipt archives, custom product categories, and real-data AI shopping analysis.
                </p>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-12 text-xs text-slate-400">
          LedgerLens Personal Price Intelligence · Secure Session Storage
        </p>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {mode === 'login' && 'Sign in to your account'}
                {mode === 'register' && 'Create your account'}
                {mode === 'forgot' && 'Reset your password'}
                {mode === 'reset' && 'Enter reset verification'}
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {mode === 'login' && 'Access your personal receipt ledger and price tracker.'}
                {mode === 'register' && 'Start tracking receipts and product price changes.'}
                {mode === 'forgot' && 'Enter your email address to issue a password reset code.'}
                {mode === 'reset' && 'Provide your reset code and choose a new password.'}
              </p>
            </div>
          </div>

          {/* Mode switcher */}
          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className={`py-2 px-4 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setInfo(null);
                }}
                className={`py-2 px-4 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {info && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              <p>{info}</p>
              {issuedResetToken && (
                <p className="mt-2 font-mono-num text-xs bg-white border border-emerald-200 rounded px-2 py-1 select-all">
                  Verification code: {issuedResetToken}
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jane Mwangi"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
              />
            </div>

            {mode === 'reset' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Reset Verification Code
                </label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset code"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">
                    {mode === 'reset' ? 'New Password (min 8 chars)' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'login' ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : mode === 'forgot'
                        ? 'Send Reset Code'
                        : 'Update Password'}
              </span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>

            {(mode === 'forgot' || mode === 'reset') && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className="w-full py-2 text-sm text-slate-600 hover:text-slate-900"
              >
                Back to Sign In
              </button>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}
