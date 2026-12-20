import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, inr, monthLabel, newKey, todayStr } from '../api.js';
import { Button, Field, Modal, inputCls, useToast } from './ui.jsx';

export const METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'];

export function ManualRows({ rows, setRows, options = [] }) {
  const set = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <input type="month" className={inputCls} value={r.month} onChange={(e) => set(i, { month: e.target.value })} list="alloc-months" />
          <input type="number" min="0" step="0.01" className={inputCls} placeholder="Amount" value={r.amount} onChange={(e) => set(i, { amount: e.target.value })} />
          <button type="button" className="rounded p-2 text-slate-400 hover:bg-slate-100" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
        </div>
      ))}
      <datalist id="alloc-months">{options.map((o) => <option key={o.month} value={o.month}>{monthLabel(o.month)} (max {o.max})</option>)}</datalist>
      <Button type="button" size="sm" variant="outline" onClick={() => setRows([...rows, { month: '', amount: '' }])}><Plus size={14} />Add month</Button>
      <p className="text-xs text-slate-500">Anything you do not assign goes to the oldest dues first, then to future months.</p>
    </div>
  );
}
export const cleanRows = (rows) => rows.filter((r) => r.month && Number(r.amount) > 0).map((r) => ({ month: r.month, amount: Number(r.amount) }));

export default function PaymentModal({ open, onClose, onSaved, defaultFlatId = '' }) {
  const toast = useToast();
  const [flats, setFlats] = useState([]);
  const [f, setF] = useState({ flatId: defaultFlatId, amount: '', paidOn: todayStr(), method: 'CASH', reference: '', remarks: '' });
  const [manual, setManual] = useState(false);
  const [rows, setRows] = useState([]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());

  useEffect(() => {
    if (!open) return;
    key.current = newKey(); setManual(false); setRows([]); setPreview(null);
    setF({ flatId: defaultFlatId, amount: '', paidOn: todayStr(), method: 'CASH', reference: '', remarks: '' });
    api('/residents').then(setFlats).catch((e) => toast.error(e.message));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !f.flatId || !(Number(f.amount) > 0)) { setPreview(null); return undefined; }
    const t = setTimeout(() => {
      api('/payments/preview', { method: 'POST', body: { flatId: f.flatId, amount: Number(f.amount), allocations: manual ? cleanRows(rows) : [] } })
        .then(setPreview).catch((e) => setPreview({ error: e.message }));
    }, 300);
    return () => clearTimeout(t);
  }, [open, f.flatId, f.amount, manual, rows]);

  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await api('/payments', { method: 'POST', body: { ...f, amount: Number(f.amount), allocations: manual ? cleanRows(rows) : [], idempotencyKey: key.current } });
      toast.success(r.duplicate ? 'This payment was already recorded' : `Payment ${r.payment.txnId} recorded`);
      onSaved?.(); onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const selected = flats.find((x) => x.flatId === f.flatId);
  return (
    <Modal open={open} onClose={onClose} title="Record payment" wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Flat"><select className={inputCls} value={f.flatId} onChange={(e) => setF({ ...f, flatId: e.target.value })} required><option value="">Select flat</option>{flats.map((x) => <option key={x.flatId} value={x.flatId}>{x.flatNumber}: {x.name}</option>)}</select></Field>
          <Field label="Amount received (₹)"><input className={inputCls} type="number" min="0.01" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
          <Field label="Payment date"><input className={inputCls} type="date" max={todayStr()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} required /></Field>
          <Field label="Method"><select className={inputCls} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</select></Field>
          <Field label="Reference / transaction no. (optional)"><input className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
          <Field label="Remarks (optional)"><input className={inputCls} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
        </div>
        {selected && <p className="rounded-lg bg-slate-50 p-2.5 text-sm text-slate-600">Current outstanding for flat {selected.flatNumber}: <b>{inr(selected.outstanding)}</b></p>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />Choose which months this payment settles</label>
        {manual && <ManualRows rows={rows} setRows={setRows} options={preview?.options || []} />}
        {preview && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
            {preview.error ? <p className="text-rose-700">{preview.error}</p> : (
              <>
                <p className="mb-1 font-semibold text-emerald-900">This payment will be applied as:</p>
                <ul className="space-y-0.5">{preview.allocations.map((a) => <li key={a.month} className="flex justify-between"><span>{monthLabel(a.month)}</span><b>{inr(a.amount)}</b></li>)}</ul>
                {preview.unallocated > 0 && <p className="mt-1 text-amber-700">{inr(preview.unallocated)} cannot be allocated yet and is kept as unapplied credit.</p>}
              </>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save payment</Button></div>
      </form>
    </Modal>
  );
}
