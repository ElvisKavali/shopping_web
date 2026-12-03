import { useEffect, useState, type FormEvent } from 'react';
import { Download, Plus, Trash2, Database, FileArchive } from 'lucide-react';
import { apiFetch, getAuthToken } from '../api.ts';
import type { Category, User, UserSettings } from '../types.ts';

interface SettingsPageProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onDataChanged: () => void;
}

export default function SettingsPage({ user, onUserUpdated, onDataChanged }: SettingsPageProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email);
  const [settings, setSettings] = useState<UserSettings>({
    default_currency: 'KES',
    price_alert_threshold_pct: 5,
    monthly_spend_alert_pct: 20,
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [newCategory, setNewCategory] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<{ settings: UserSettings }>('/api/settings'),
      apiFetch<{ categories: Category[] }>('/api/categories'),
    ]).then(([sRes, cRes]) => {
      if (sRes.settings) setSettings(sRes.settings);
      setCategories(cRes.categories);
    });
  }, []);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, email }),
      });
      onUserUpdated(res.user);
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  }

  async function saveSettings(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ settings: UserSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      setMessage('Alert thresholds & currency preferences saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences.');
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password changed successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password update failed.');
    }
  }

  async function addCategory(e: FormEvent) {
    e.preventDefault();
    if (!newCategory.trim()) return;
    setError(null);
    try {
      const cat = await apiFetch<Category>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCategory.trim() }),
      });
      setCategories((prev) => [...prev, cat]);
      setNewCategory('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add category.');
    }
  }

  async function deleteCategory(id: number) {
    await apiFetch(`/api/categories/${id}`, { method: 'DELETE' });
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }

  async function downloadWithAuth(url: string, filename: string) {
    const token = getAuthToken();
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError('Download failed.');
      return;
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(objUrl);
  }

  async function loadSampleData() {
    setSeeding(true);
    setMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ receipts_added: number; alerts_created: number }>(
        '/api/seed-sample-data',
        { method: 'POST' }
      );
      setMessage(`Loaded ${res.receipts_added} sample receipts and generated ${res.alerts_created} alerts.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample data load failed.');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Profile */}
        <form onSubmit={saveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">User Profile</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
          >
            Save Profile
          </button>
        </form>

        {/* Alert Thresholds & Currency */}
        <form onSubmit={saveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Currency & Smart Alert Thresholds
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Default Currency (ISO)</label>
            <input
              type="text"
              maxLength={5}
              value={settings.default_currency}
              onChange={(e) =>
                setSettings({ ...settings, default_currency: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Product Price Change Alert (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="100"
                value={settings.price_alert_threshold_pct}
                onChange={(e) =>
                  setSettings({ ...settings, price_alert_threshold_pct: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Monthly Spend Spike Alert (%)
              </label>
              <input
                type="number"
                step="1"
                min="1"
                max="200"
                value={settings.monthly_spend_alert_pct}
                onChange={(e) =>
                  setSettings({ ...settings, monthly_spend_alert_pct: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
          >
            Save Preferences
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Custom Product Categories */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">Product Categories</h2>
          <form onSubmit={addCategory} className="flex gap-2">
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Add custom category (e.g. Baby Care)"
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-60 overflow-y-auto">
            {categories.map((c) => (
              <div key={c.id} className="px-3.5 py-2 flex items-center justify-between text-sm">
                <span className="text-slate-800">{c.name}</span>
                {c.is_default ? (
                  <span className="text-xs text-slate-400">Default</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => deleteCategory(c.id)}
                    className="text-slate-400 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Security & Data Backups */}
        <div className="space-y-6">
          <form onSubmit={changePassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900">Change Password</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">New Password (8+ chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              Update Password
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Backups, Test Data & XAMPP PHP Package
            </h2>
            <p className="text-xs text-slate-600">
              Export your complete shopping database backup, load sample test receipts, or download the standalone PHP 8+ / MySQL / Bootstrap 5 XAMPP package.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadWithAuth(
                    '/api/backup',
                    `ledgerlens-backup-${new Date().toISOString().slice(0, 10)}.json`
                  )
                }
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON Backup</span>
              </button>

              <button
                type="button"
                onClick={loadSampleData}
                disabled={seeding}
                className="px-3.5 py-2 border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{seeding ? 'Loading...' : 'Add Sample Test Receipts'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadWithAuth('/api/export-xampp-bundle', 'ledgerlens-xampp-php-mysql.zip')
                }
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <FileArchive className="w-3.5 h-3.5" />
                <span>Download XAMPP PHP/MySQL (.zip)</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
