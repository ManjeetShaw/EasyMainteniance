import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { inr, monthLabel, shortMonth, thisMonth } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Badge, Card, ErrorBox, PageHeader, Spinner, TableWrap, Td, Th, YearSelect } from '../components/ui.jsx';

export default function Registers() {
  const { isAdmin } = useAuth();
  const nav = useNavigate();
  const [year, setYear] = useState(Number(thisMonth().slice(0, 4)));
  const { data: d, loading, error, reload } = useFetch(`/ledger/year/${year}`);
  if (loading && !d) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const open = (m) => (isAdmin ? nav(`/registers/${m.month}`) : m.noticeStatus === 'PUBLISHED' && nav(`/notices/${m.month}`));
  return (
    <>
      <PageHeader title="Monthly Registers" sub={isAdmin ? 'Open a month to see its collection and expense registers' : 'Community collection and expense summary'}><YearSelect years={d.years} value={year} onChange={setYear} /></PageHeader>
      <Card>
        <TableWrap>
          <thead><tr><Th>Month</Th><Th right>Opening</Th><Th right>Expected</Th><Th right>Collected</Th><Th right>Expenses</Th><Th right>Closing</Th><Th right>Outstanding</Th><Th>Notice</Th></tr></thead>
          <tbody>
            {d.months.map((m) => {
              const clickable = isAdmin || m.noticeStatus === 'PUBLISHED';
              return (
                <tr key={m.month} onClick={() => open(m)} className={clickable ? 'cursor-pointer hover:bg-emerald-50/50' : 'opacity-60'}>
                  <Td className="font-medium text-navy-800">{monthLabel(m.month)}</Td><Td right>{inr(m.opening)}</Td><Td right>{m.tracked ? inr(m.expected) : '-'}</Td><Td right className="text-emerald-700">{inr(m.collected)}</Td>
                  <Td right className="text-rose-700">{inr(m.expenses)}</Td><Td right className="font-semibold">{inr(m.closing)}</Td><Td right>{m.tracked ? inr(m.outstanding) : '-'}</Td><Td><Badge status={m.noticeStatus === 'NONE' ? 'NONE' : m.noticeStatus}>{m.noticeStatus === 'NONE' ? 'Not issued' : m.noticeStatus === 'PUBLISHED' ? 'Published' : 'Draft'}</Badge></Td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 font-bold"><Td>Year total</Td><Td /><Td right>{inr(d.totals.expected)}</Td><Td right className="text-emerald-700">{inr(d.totals.collected)}</Td><Td right className="text-rose-700">{inr(d.totals.expenses)}</Td><Td right>{inr(d.months[11].closing)}</Td><Td /><Td /></tr>
          </tbody>
        </TableWrap>
      </Card>
      <Card className="mt-5 p-4">
        <h2 className="mb-3 font-semibold text-navy-900">Collection vs expense | {year}</h2>
        <div className="h-64"><ResponsiveContainer width="100%" height="100%">
          <BarChart data={d.months.map((m) => ({ label: shortMonth(m.month), Collected: m.collected, Expenses: m.expenses }))}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="label" tick={{ fontSize: 12 }} /><YAxis tick={{ fontSize: 12 }} width={55} /><Tooltip formatter={(v) => inr(v)} /><Legend />
            <Bar dataKey="Collected" fill="#10b981" radius={[4, 4, 0, 0]} /><Bar dataKey="Expenses" fill="#0B2545" radius={[4, 4, 0, 0]} /></BarChart>
        </ResponsiveContainer></div>
      </Card>
    </>
  );
}
