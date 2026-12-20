import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2, CheckCircle2, CircleDollarSign, Clock, HandCoins, Receipt, TriangleAlert, Wallet, XCircle } from 'lucide-react';
import { fdate, inr, monthLabel } from '../api.js';
import { useFetch } from '../hooks.js';
import { Card, Empty, ErrorBox, PageHeader, Spinner, Stat } from '../components/ui.jsx';

const COLORS = ['#0B2545', '#10b981', '#f59e0b', '#6366f1', '#ef4444', '#06b6d4', '#84cc16', '#a855f7', '#64748b'];

export default function Dashboard() {
  const { data: d, loading, error, reload } = useFetch('/dashboard');
  if (loading && !d) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const s = d.summary;
  return (
    <>
      <PageHeader title="Dashboard" sub={`Financial overview for ${monthLabel(d.month)}`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Registered flats" value={d.totalFlats} icon={Building2} />
        <Stat label="Expected this month" value={inr(s.expected)} icon={CircleDollarSign} />
        <Stat label="Collected this month" value={inr(s.collected)} icon={HandCoins} tone="green" />
        <Stat label="Expenses this month" value={inr(s.expenses)} icon={Receipt} tone="red" />
        <Stat label="Total outstanding" value={inr(s.outstanding)} icon={TriangleAlert} tone="amber" sub={`Previous month: ${inr(s.previousOutstanding)}`} />
        <Stat label="Paid / Partial / Unpaid" value={`${s.paidCount} / ${s.partialCount} / ${s.unpaidCount}`} icon={CheckCircle2} tone="green" sub="flats this month" />
        <Stat label="Opening balance" value={inr(s.opening)} icon={Clock} />
        <Stat label="Community balance" value={inr(d.balance)} icon={Wallet} tone="green" sub="all-time, available now" />
      </div>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 font-semibold text-navy-900">Collection vs expense (last 6 months)</h2>
          <div className="h-64"><ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.chart}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 12 }} /><YAxis tick={{ fontSize: 12 }} width={55} /><Tooltip formatter={(v) => inr(v)} /><Legend />
              <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[4, 4, 0, 0]} /><Bar dataKey="expenses" name="Expenses" fill="#0B2545" radius={[4, 4, 0, 0]} /></BarChart>
          </ResponsiveContainer></div>
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 font-semibold text-navy-900">Expenses by category</h2>
          {d.categories.length ? (
            <div className="h-64"><ResponsiveContainer width="100%" height="100%">
              <PieChart><Pie data={d.categories} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>{d.categories.map((c, i) => <Cell key={c.name} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v) => inr(v)} /><Legend wrapperStyle={{ fontSize: 12 }} /></PieChart>
            </ResponsiveContainer></div>
          ) : <Empty text="No expenses this month" />}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="p-4"><h2 className="mb-3 font-semibold text-navy-900">Recent payments</h2>
          {d.recentPayments.length ? <ul className="divide-y divide-slate-100 text-sm">{d.recentPayments.map((p) => <li key={p.id} className="flex items-center justify-between py-2"><span><b>Flat {p.flatNumber}</b> <span className="text-slate-500">{p.residentName}</span><span className="block text-xs text-slate-400">{fdate(p.paidOn)} | {p.txnId}</span></span><b className="text-emerald-700">{inr(p.amount)}</b></li>)}</ul> : <Empty text="No payments yet" />}</Card>
        <Card className="p-4"><h2 className="mb-3 font-semibold text-navy-900">Recent expenses</h2>
          {d.recentExpenses.length ? <ul className="divide-y divide-slate-100 text-sm">{d.recentExpenses.map((e) => <li key={e.id} className="flex items-center justify-between py-2"><span><b>{e.category}</b><span className="block max-w-[180px] truncate text-xs text-slate-400">{fdate(e.date)} | {e.description}</span></span><b className="text-rose-700">{inr(e.amount)}</b></li>)}</ul> : <Empty text="No expenses yet" />}</Card>
        <Card className="p-4"><div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-navy-900">Pending payments</h2><Link to="/dues" className="text-xs font-medium text-emerald-700 hover:underline">View all</Link></div>
          {d.pending.length ? <ul className="divide-y divide-slate-100 text-sm">{d.pending.map((p) => <li key={p.flatId} className="flex items-center justify-between py-2"><Link to={`/flats/${p.flatId}`} className="hover:underline"><b>Flat {p.flatNumber}</b> <span className="text-slate-500">{p.resident}</span><span className="block text-xs text-slate-400">{p.pendingMonths} month(s) pending</span></Link><b className="text-rose-700">{inr(p.total)}</b></li>)}</ul> : <Empty text="No pending dues" />}</Card>
      </div>
      {!s.expected && <p className="mt-4 flex items-center gap-2 text-sm text-amber-700"><XCircle size={16} />No maintenance obligations yet. Set the tracking start month in Settings and add residents.</p>}
    </>
  );
}
