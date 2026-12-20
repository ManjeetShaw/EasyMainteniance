import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Download } from 'lucide-react';
import { api, download, inr, monthLabel } from '../api.js';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Stat, TableWrap, Td, Th, cx, useToast } from '../components/ui.jsx';

const TABS = [['all', 'All outstanding'], ['one', 'One month pending'], ['multiple', 'Multiple months'], ['partial', 'Partially paid'], ['paid', 'Fully paid']];

export default function Dues() {
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const { data, loading, error, reload } = useFetch(`/dues?filter=${tab}`);
  return (
    <>
      <PageHeader title="Outstanding Dues" sub="Calculated from monthly obligations and payment allocations">
        <Button variant="outline" onClick={() => download('/reports/outstanding?format=xlsx', 'outstanding-dues.xlsx').catch((e) => toast.error(e.message))}><Download size={16} />Excel</Button>
        <Button variant="outline" onClick={() => download('/reports/outstanding?format=pdf', 'outstanding-dues.pdf').catch((e) => toast.error(e.message))}><Download size={16} />PDF</Button>
        <Button variant="navy" onClick={async () => { try { const r = await api('/dues/notify', { method: 'POST' }); toast.success(`Reminders created for ${r.notified} flats`); } catch (e) { toast.error(e.message); } }}><BellRing size={16} />Send reminders</Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">{TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx('rounded-full border px-3.5 py-1.5 text-sm font-medium transition', tab === k ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')}>{l}</button>)}</div>
      {data && <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3"><Stat label="Flats listed" value={data.rows.length} /><Stat label="Total outstanding" value={inr(data.totalOutstanding)} tone="red" /></div>}
      <Card>
        {loading && !data ? <Spinner /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : !data.rows.length ? <Empty text="No flats match this filter" /> : (
          <TableWrap>
            <thead><tr><Th>Flat</Th><Th>Resident</Th><Th>Pending months (amount due)</Th><Th right>Total outstanding</Th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.flatId}>
                <Td className="font-semibold"><Link className="text-navy-700 hover:underline" to={`/flats/${r.flatId}`}>{r.flatNumber}</Link></Td>
                <Td>{r.resident}<span className="block text-xs text-slate-400">{r.phone}</span></Td>
                <Td>{r.pending.length ? <div className="flex flex-wrap gap-1.5">{r.pending.map((p) => <span key={p.month} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs">{monthLabel(p.month)}: <b>{inr(p.due)}</b>{p.status === 'PARTIAL' && <Badge status="PARTIAL">Partial</Badge>}</span>)}</div> : <Badge status="PAID" />}</Td>
                <Td right className={r.total > 0 ? 'font-bold text-rose-700' : 'text-emerald-700'}>{inr(r.total)}</Td>
              </tr>))}</tbody>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
