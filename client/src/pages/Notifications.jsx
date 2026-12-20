import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { api, fdate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, cx } from '../components/ui.jsx';

export default function Notifications() {
  const { isAdmin } = useAuth();
  const nav = useNavigate();
  const { data, loading, error, reload } = useFetch('/notifications');
  const go = async (n) => {
    if (!n.read) await api('/notifications/read', { method: 'POST', body: { ids: [n.id] } }).catch(() => {});
    let link = n.link;
    if (link && !isAdmin) { if (link.startsWith('/registers/')) link = link.replace('/registers/', '/notices/'); if (link.startsWith('/flats/')) link = '/my'; }
    if (link) nav(link); else reload();
  };
  return (
    <>
      <PageHeader title="Notifications" sub="Payments, expenses, dues, corrections and statements">
        <Button variant="outline" onClick={async () => { await api('/notifications/read', { method: 'POST', body: { all: true } }); reload(); }}><CheckCheck size={16} />Mark all read</Button>
      </PageHeader>
      {loading && !data ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data.items.length ? <Empty text="No notifications yet" /> : (
        <Card className="divide-y divide-slate-100">
          {data.items.map((n) => (
            <button key={n.id} onClick={() => go(n)} className={cx('flex w-full items-start gap-3 p-4 text-left transition hover:bg-slate-50', !n.read && 'bg-emerald-50/40')}>
              <span className={cx('mt-0.5 rounded-lg p-2', n.read ? 'bg-slate-100 text-slate-400' : 'bg-emerald-100 text-emerald-700')}><Bell size={16} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{n.title}</span>{n.message && <span className="block text-sm text-slate-600">{n.message}</span>}<span className="block text-xs text-slate-400">{fdate(n.createdAt)}</span></span>
              {!n.read && <span className="mt-2 h-2 w-2 rounded-full bg-emerald-500" />}
            </button>
          ))}
        </Card>
      )}
    </>
  );
}
