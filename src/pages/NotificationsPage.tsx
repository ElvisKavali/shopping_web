import { useEffect, useState } from 'react';
import { Bell, CheckCheck, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api.ts';
import type { NotificationRecord, PageId } from '../types.ts';

interface NotificationsPageProps {
  onNavigate: (page: PageId) => void;
  onDataChanged: () => void;
}

export default function NotificationsPage({ onNavigate, onDataChanged }: NotificationsPageProps) {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);

  async function loadNotifications() {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications');
      setNotifications(res.notifications);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  async function markRead(id: number) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
    onDataChanged();
  }

  async function markAllRead() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    onDataChanged();
  }

  const visible = notifications.filter((n) => (filter === 'unread' ? !n.is_read : true));

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              filter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            All Alerts ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              filter === 'unread' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Unread ({notifications.filter((n) => !n.is_read).length})
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
          >
            Configure Thresholds
          </button>
          <button
            type="button"
            onClick={markAllRead}
            className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading price alerts...</div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Bell className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            No price alerts to display. Alerts are automatically generated when scanned items cross your configured threshold.
          </div>
        ) : (
          visible.map((n) => {
            const isDrop = n.type === 'price_decrease';
            const isSpike = n.type === 'monthly_spend_spike' || n.type === 'highest_price';
            return (
              <div
                key={n.id}
                className={`p-5 flex items-start justify-between gap-4 ${
                  !n.is_read ? 'bg-slate-50/70' : 'bg-white'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isDrop
                        ? 'bg-emerald-50 text-emerald-700'
                        : isSpike
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {isDrop ? (
                      <TrendingDown className="w-4 h-4" />
                    ) : isSpike ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : (
                      <TrendingUp className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{n.title}</h3>
                      {!n.is_read && (
                        <span className="text-[11px] font-semibold text-slate-900">· New</span>
                      )}
                    </div>
                    <p className="text-sm text-slate-700 mt-1">{n.message}</p>
                    <p className="text-xs text-slate-400 font-mono-num mt-1.5">{n.created_at}</p>
                  </div>
                </div>

                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-white shrink-0"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
