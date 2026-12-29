import React, { useEffect, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { api } from '../../api/client';
import { formatDateIN } from '../../utils/format';
import { Card, EmptyState, LoadingSpinner, PageHeader } from '../../components/ui/Primitives';

export default function NotificationsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    api
      .get('/notifications/me')
      .then(setItems)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id) => {
    await api.post(`/notifications/${id}/read`);
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, is_read: true } : x)));
  };

  return (
    <div>
      <PageHeader title="Notifications" subtitle="Real-time alerts, fee reminders, absence notifications & announcements" />
      <Card>
        {loading ? (
          <LoadingSpinner />
        ) : items.length === 0 ? (
          <EmptyState title="All caught up!" description="You have no new notifications." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((n) => (
              <div key={n.id} className={`flex items-start justify-between gap-4 py-3 ${n.is_read ? 'opacity-65' : ''}`}>
                <div className="flex items-start gap-3">
                  <div className="rounded-full bg-brand-50 dark:bg-brand-950 p-2 text-brand-700 dark:text-brand-300 mt-0.5">
                    <Bell className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{formatDateIN(n.created_at)} · {n.category}</p>
                  </div>
                </div>
                {!n.is_read && (
                  <button onClick={() => markRead(n.id)} className="text-xs font-medium text-brand-700 hover:underline inline-flex items-center gap-1 shrink-0">
                    <Check className="h-3.5 w-3.5" /> Mark Read
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
