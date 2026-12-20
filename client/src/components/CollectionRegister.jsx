import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Undo2, Shuffle } from 'lucide-react';
import { api, fdate, inr, monthLabel } from '../api.js';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, ConfirmReason, Empty, ErrorBox, Field, Modal, Spinner, TableWrap, Td, Th, inputCls, useToast } from './ui.jsx';
import PaymentModal, { ManualRows, cleanRows } from './PaymentModal.jsx';

function ReallocateModal({ payment, onClose, onSaved }) {
  const toast = useToast();
  const [rows, setRows] = useState([{ month: '', amount: '' }]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api(`/payments/${payment.id}/reallocate`, { method: 'POST', body: { allocations: cleanRows(rows), reason } }); toast.success('Allocation changed'); onSaved(); onClose(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={Boolean(payment)} onClose={onClose} title={`Change allocation: ${payment?.txnId}`}>
      <form onSubmit={save} className="space-y-4">
        <p className="text-sm text-slate-600">Amount {inr(payment?.amount)}. Currently applied to: {payment?.allocations.map((a) => `${monthLabel(a.month)} (${inr(a.amount)})`).join(', ') || 'nothing'}.</p>
        <ManualRows rows={rows} setRows={setRows} />
        <Field label="Reason (saved in audit trail)"><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save allocation</Button></div>
      </form>
    </Modal>
  );
}

export default function CollectionRegister({ month, onChanged }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useFetch(`/payments?month=${month}`);
  const [add, setAdd] = useState(false);
  const [rev, setRev] = useState(null);
  const [realloc, setRealloc] = useState(null);
  const changed = () => { reload(); onChanged?.(); };
  const rows = (data || []).filter((p) => !q || `${p.flatNumber} ${p.residentName} ${p.txnId} ${p.reference || ''}`.toLowerCase().includes(q.toLowerCase()));
  const total = rows.filter((p) => p.status === 'ACTIVE').reduce((s, p) => s + p.amount, 0);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div><h2 className="font-semibold text-navy-900">Collection register</h2><p className="text-xs text-slate-500">{monthLabel(month)} | payments received</p></div>
        <div className="flex items-center gap-2"><input className={`${inputCls} w-44`} placeholder="Search flat, name, txn" value={q} onChange={(e) => setQ(e.target.value)} /><Button onClick={() => setAdd(true)}><Plus size={16} />Record payment</Button></div>
      </div>
      {loading && !data ? <Spinner /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : !rows.length ? <Empty text="No payments recorded for this month" /> : (
        <TableWrap>
          <thead><tr><Th>Txn ID</Th><Th>Date</Th><Th>Flat</Th><Th>Resident</Th><Th>Applied to</Th><Th>Method / Ref</Th><Th right>Amount</Th><Th>Status</Th><Th> </Th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.status === 'REVERSED' ? 'bg-slate-50 text-slate-400' : ''}>
                <Td className="font-mono text-xs">{p.txnId}</Td><Td>{fdate(p.paidOn)}</Td>
                <Td><Link className="font-semibold text-navy-700 hover:underline" to={`/flats/${p.flatId}`}>{p.flatNumber}</Link></Td>
                <Td><Link className="hover:underline" to={`/flats/${p.flatId}`}>{p.residentName}</Link></Td>
                <Td className="text-xs">{p.allocations.map((a) => `${monthLabel(a.month).slice(0, 3)} ${a.month.slice(2, 4)}: ${inr(a.amount)}`).join(', ') || '-'}</Td>
                <Td className="text-xs">{p.method.replace('_', ' ')}{p.reference ? ` / ${p.reference}` : ''}</Td>
                <Td right className="font-semibold">{inr(p.amount)}</Td>
                <Td><Badge status={p.status} />{p.reversalReason && <p className="mt-0.5 max-w-[140px] truncate text-[11px]" title={p.reversalReason}>{p.reversalReason}</p>}</Td>
                <Td>{p.status === 'ACTIVE' && <div className="flex gap-1"><Button size="sm" variant="ghost" title="Change allocation" onClick={() => setRealloc(p)}><Shuffle size={14} /></Button><Button size="sm" variant="ghost" title="Reverse payment" onClick={() => setRev(p)}><Undo2 size={14} /></Button></div>}</Td>
              </tr>
            ))}
            <tr><Td className="font-semibold" colSpan={6}>Total collected</Td><Td right className="font-bold text-emerald-700">{inr(total)}</Td><Td /><Td /></tr>
          </tbody>
        </TableWrap>
      )}
      <PaymentModal open={add} onClose={() => setAdd(false)} onSaved={changed} />
      {realloc && <ReallocateModal payment={realloc} onClose={() => setRealloc(null)} onSaved={changed} />}
      <ConfirmReason open={Boolean(rev)} onClose={() => setRev(null)} title={`Reverse ${rev?.txnId}`} message="The payment stays in the records marked as reversed and the dues are recalculated. This cannot be undone; record a new payment if needed." confirmLabel="Reverse payment"
        onConfirm={async (reason) => { await api(`/payments/${rev.id}/reverse`, { method: 'POST', body: { reason } }); toast.success('Payment reversed'); changed(); }} />
    </Card>
  );
}
