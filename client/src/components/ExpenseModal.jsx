import { useEffect, useState } from 'react';
import { api, uploadFile, todayStr } from '../api.js';
import { Button, Field, Modal, inputCls, useToast } from './ui.jsx';
import { METHODS } from './PaymentModal.jsx';

export default function ExpenseModal({ open, onClose, onSaved, expense }) {
  const toast = useToast();
  const blank = { categoryId: '', description: '', amount: '', date: todayStr(), vendor: '', method: 'CASH', remarks: '', receiptFile: '', reason: '' };
  const [f, setF] = useState(blank);
  const [cats, setCats] = useState([]);
  const [newCat, setNewCat] = useState('');
  const [busy, setBusy] = useState(false);
  const loadCats = () => api('/categories').then(setCats).catch((e) => toast.error(e.message));
  useEffect(() => {
    if (!open) return;
    loadCats();
    setNewCat('');
    setF(expense ? { categoryId: expense.category, description: expense.description, amount: expense.amount, date: new Date(expense.date).toISOString().slice(0, 10), vendor: expense.vendor || '', method: expense.method, remarks: expense.remarks || '', receiptFile: expense.receiptFile || '', reason: '' } : blank);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const addCat = async () => {
    if (!newCat.trim()) return;
    try { const c = await api('/categories', { method: 'POST', body: { name: newCat } }); await loadCats(); setF((x) => ({ ...x, categoryId: c._id })); setNewCat(''); toast.success('Category added'); } catch (e) { toast.error(e.message); }
  };
  const pick = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    try { setF({ ...f, receiptFile: await uploadFile(file) }); toast.success('Receipt attached'); } catch (err) { toast.error(err.message); }
  };
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { ...f, amount: Number(f.amount) };
      if (expense) await api(`/expenses/${expense._id}`, { method: 'PUT', body }); else await api('/expenses', { method: 'POST', body });
      toast.success(expense ? 'Expense updated' : 'Expense recorded'); onSaved?.(); onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={expense ? `Edit ${expense.expenseId}` : 'Add expense'} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><select className={inputCls} value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} required><option value="">Select category</option>{cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></Field>
          <Field label="Or create a custom category"><div className="flex gap-2"><input className={inputCls} value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="e.g. Lift AMC" /><Button type="button" variant="outline" onClick={addCat}>Add</Button></div></Field>
          <Field label="Amount (₹)"><input className={inputCls} type="number" min="0.01" step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
          <Field label="Expense date"><input className={inputCls} type="date" max={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></Field>
          <Field label="Paid to / vendor (optional)"><input className={inputCls} value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
          <Field label="Payment method"><select className={inputCls} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}</select></Field>
        </div>
        <Field label="Description / reason"><input className={inputCls} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Remarks (optional)"><input className={inputCls} value={f.remarks} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field>
          <Field label="Receipt / invoice (PDF, JPG, PNG up to 5 MB)" hint={f.receiptFile ? 'File attached' : ''}><input className="text-sm" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={pick} /></Field>
        </div>
        {expense && <Field label="Reason for editing (saved in audit trail)"><input className={inputCls} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} required /></Field>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{expense ? 'Save changes' : 'Save expense'}</Button></div>
      </form>
    </Modal>
  );
}
