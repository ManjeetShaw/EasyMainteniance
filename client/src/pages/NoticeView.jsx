import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, EyeOff, Printer, Send, TriangleAlert } from 'lucide-react';
import { api, download, fdate, inr, monthLabel } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, Empty, ErrorBox, Spinner, Stat, TableWrap, Td, Th, useToast } from '../components/ui.jsx';

export default function NoticeView() {
  const { month } = useParams();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const { data: d, loading, error, reload } = useFetch(`/notices/monthly/${month}`);
  const [flatWise, setFlatWise] = useState(null);
  const [busy, setBusy] = useState(false);
  if (loading && !d) return <Spinner />;
  if (error) return <><Link to="/notices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500"><ArrowLeft size={14} />Notice Board</Link><ErrorBox message={error} onRetry={reload} /></>;
  const n = d.notice, x = d.data, s = x.summary;
  const published = n?.status === 'PUBLISHED';
  const fw = flatWise ?? d.showFlatWise;
  const publish = async () => {
    setBusy(true);
    try { await api(`/notices/monthly/${month}/publish`, { method: 'POST', body: { showFlatWise: fw } }); toast.success(published ? 'Updated notice republished' : 'Notice published'); setFlatWise(null); reload(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const unpublish = async () => { try { await api(`/notices/monthly/${month}/unpublish`, { method: 'POST' }); toast.success('Notice moved back to draft'); reload(); } catch (e) { toast.error(e.message); } };
  return (
    <>
      <Link to={isAdmin ? '/notices' : '/notices'} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} />Notice Board</Link>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold text-navy-900 sm:text-2xl">UTTARAYAN Apartment: Monthly Statement</h1><p className="text-sm text-slate-500">{monthLabel(month)} {n && <Badge status={n.status} />}{n?.revision > 0 && <span className="ml-2 text-xs text-amber-700">Revision {n.revision}</span>}</p></div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => window.print()}><Printer size={16} />Print</Button>
          <Button variant="outline" onClick={() => download(`/reports/monthly?month=${month}&format=pdf`, `statement-${month}.pdf`).catch((e) => toast.error(e.message))}><Download size={16} />PDF</Button>
        </div>
      </div>
      {isAdmin && (
        <Card className="no-print mb-5 p-4">
          {d.updatedSincePublish && <p className="mb-3 flex items-center gap-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-800"><TriangleAlert size={16} />Records for this month changed after publishing. Republish so residents see the corrected figures; it will be marked as updated.</p>}
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fw} onChange={(e) => setFlatWise(e.target.checked)} />Show flat-wise payments and dues to residents</label>
            <div className="ml-auto flex gap-2">
              {published && <Button variant="outline" onClick={unpublish}><EyeOff size={16} />Unpublish</Button>}
              <Button loading={busy} onClick={publish}><Send size={16} />{published ? 'Republish with updates' : 'Publish to residents'}</Button>
            </div>
          </div>
          {!published && <p className="mt-2 text-xs text-slate-500">Residents cannot see this notice until you publish it. Review the figures below first.</p>}
        </Card>
      )}
      {n?.revisionNote && n.revision > 0 && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Updated notice: {n.revisionNote}</p>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Opening balance" value={inr(s.opening)} /><Stat label="Collected" value={inr(s.collected)} tone="green" /><Stat label="Expenses" value={inr(s.expenses)} tone="red" /><Stat label="Closing balance" value={inr(s.closing)} tone="green" /><Stat label="Outstanding dues" value={inr(s.outstanding)} tone="amber" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <div className="border-b border-slate-100 p-4 font-semibold text-navy-900">Collections</div>
          {x.collections === null ? <p className="p-4 text-sm text-slate-500">Flat-wise payments are not shown in this notice. Total collected: <b>{inr(s.collected)}</b>. Each resident can see their own payments in their profile.</p> : !x.collections.length ? <Empty text="No collections this month" /> : (
            <TableWrap><thead><tr><Th>Flat</Th><Th>Date</Th><Th right>Amount</Th></tr></thead><tbody>{x.collections.map((c) => <tr key={c.txnId}><Td className="font-semibold">{c.flatNumber}</Td><Td>{fdate(c.paidOn)}</Td><Td right>{inr(c.amount)}</Td></tr>)}<tr className="bg-slate-50 font-bold"><Td>Total</Td><Td /><Td right>{inr(s.collected)}</Td></tr></tbody></TableWrap>
          )}
        </Card>
        <Card>
          <div className="border-b border-slate-100 p-4 font-semibold text-navy-900">Expenses</div>
          {!x.expenses.length ? <Empty text="No expenses this month" /> : (
            <TableWrap><thead><tr><Th>Date</Th><Th>Category</Th><Th>Description</Th><Th right>Amount</Th></tr></thead><tbody>{x.expenses.map((e) => <tr key={e.expenseId}><Td>{fdate(e.date)}</Td><Td>{e.category}</Td><Td>{e.description}</Td><Td right>{inr(e.amount)}</Td></tr>)}<tr className="bg-slate-50 font-bold"><Td colSpan={3}>Total</Td><Td right>{inr(s.expenses)}</Td></tr></tbody></TableWrap>
          )}
        </Card>
      </div>
      {x.dues && (
        <Card className="mt-5">
          <div className="border-b border-slate-100 p-4 font-semibold text-navy-900">Outstanding dues at month end</div>
          {!x.dues.length ? <Empty text="No outstanding dues" /> : <TableWrap><thead><tr><Th>Flat</Th><Th right>Outstanding</Th></tr></thead><tbody>{x.dues.map((r) => <tr key={r.flatNumber}><Td className="font-semibold">{r.flatNumber}</Td><Td right className="text-rose-700">{inr(r.total)}</Td></tr>)}</tbody></TableWrap>}
        </Card>
      )}
    </>
  );
}
