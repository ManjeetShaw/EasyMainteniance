import { Link } from 'react-router-dom';
import { CheckCircle2, TriangleAlert, Wallet } from 'lucide-react';
import { fdate, inr, monthLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Badge, Card, Empty, ErrorBox, PageHeader, Spinner, Stat } from '../components/ui.jsx';

export default function ResidentHome() {
  const { user } = useAuth();
  const { data: d, loading, error, reload } = useFetch('/me/summary');
  if (loading && !d) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  return (
    <>
      <PageHeader title={`Welcome, ${user.name}`} sub={`Flat ${d.flatNumber}`}><Link to="/my" className="text-sm font-medium text-emerald-700 hover:underline">Full payment history</Link></PageHeader>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Monthly maintenance" value={inr(d.currentAmount)} icon={Wallet} />
        <Stat label="This month" value={<Badge status={d.currentMonth} />} icon={CheckCircle2} tone="green" />
        <Stat label="Outstanding dues" value={inr(d.outstanding)} icon={TriangleAlert} tone={d.outstanding > 0 ? 'red' : 'green'} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-4"><h2 className="mb-2 font-semibold text-navy-900">Pending months</h2>{d.pending.length ? <ul className="divide-y divide-slate-100 text-sm">{d.pending.map((p) => <li key={p.month} className="flex items-center justify-between py-2"><span>{monthLabel(p.month)} <Badge status={p.status} /></span><b className="text-rose-700">{inr(p.due)}</b></li>)}</ul> : <Empty text="You have no pending dues. Thank you!" />}</Card>
        <Card className="p-4"><h2 className="mb-2 font-semibold text-navy-900">Recent payments</h2>{d.recent.length ? <ul className="divide-y divide-slate-100 text-sm">{d.recent.map((p) => <li key={p.txnId} className="flex items-center justify-between py-2"><span>{fdate(p.paidOn)}<span className="block text-xs text-slate-400">{p.txnId}</span></span><b className="text-emerald-700">{inr(p.amount)}</b></li>)}</ul> : <Empty text="No payments recorded yet" />}</Card>
      </div>
    </>
  );
}
