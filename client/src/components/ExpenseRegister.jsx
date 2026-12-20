import { useState } from 'react';
import { Paperclip, Pencil, Plus, Undo2 } from 'lucide-react';
import { api, fdate, inr, monthLabel, openFile } from '../api.js';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, ConfirmReason, Empty, ErrorBox, Spinner, TableWrap, Td, Th, useToast } from './ui.jsx';
import ExpenseModal from './ExpenseModal.jsx';

export default function ExpenseRegister({ month, onChanged }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch(`/expenses?month=${month}`);
  const [modal, setModal] = useState(null); // {expense?}
  const [rev, setRev] = useState(null);
  const changed = () => { reload(); onChanged?.(); };
  const total = (data || []).filter((e) => e.status === 'ACTIVE').reduce((s, e) => s + e.amount, 0);
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div><h2 className="font-semibold text-navy-900">Expense register</h2><p className="text-xs text-slate-500">{monthLabel(month)} | money spent</p></div>
        <Button onClick={() => setModal({})}><Plus size={16} />Add expense</Button>
      </div>
      {loading && !data ? <Spinner /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : !data.length ? <Empty text="No expenses recorded for this month" /> : (
        <TableWrap>
          <thead><tr><Th>Expense ID</Th><Th>Date</Th><Th>Category</Th><Th>Description</Th><Th>Paid to</Th><Th>Method</Th><Th right>Amount</Th><Th>Status</Th><Th> </Th></tr></thead>
          <tbody>
            {data.map((e) => (
              <tr key={e._id} className={e.status === 'REVERSED' ? 'bg-slate-50 text-slate-400' : ''}>
                <Td className="font-mono text-xs">{e.expenseId}</Td><Td>{fdate(e.date)}</Td><Td>{e.categoryName}</Td>
                <Td>{e.description}{e.remarks && <span className="block text-xs text-slate-400">{e.remarks}</span>}</Td><Td>{e.vendor || '-'}</Td><Td className="text-xs">{e.method.replace('_', ' ')}</Td>
                <Td right className="font-semibold">{inr(e.amount)}</Td>
                <Td><Badge status={e.status} />{e.reversalReason && <p className="mt-0.5 max-w-[140px] truncate text-[11px]" title={e.reversalReason}>{e.reversalReason}</p>}</Td>
                <Td><div className="flex gap-1">
                  {e.receiptFile && <Button size="sm" variant="ghost" title="Open receipt" onClick={() => openFile(e.receiptFile).catch((x) => toast.error(x.message))}><Paperclip size={14} /></Button>}
                  {e.status === 'ACTIVE' && <><Button size="sm" variant="ghost" title="Edit" onClick={() => setModal({ expense: e })}><Pencil size={14} /></Button><Button size="sm" variant="ghost" title="Reverse" onClick={() => setRev(e)}><Undo2 size={14} /></Button></>}
                </div></Td>
              </tr>
            ))}
            <tr><Td className="font-semibold" colSpan={6}>Total expenses</Td><Td right className="font-bold text-rose-700">{inr(total)}</Td><Td /><Td /></tr>
          </tbody>
        </TableWrap>
      )}
      <ExpenseModal open={Boolean(modal)} expense={modal?.expense} onClose={() => setModal(null)} onSaved={changed} />
      <ConfirmReason open={Boolean(rev)} onClose={() => setRev(null)} title={`Reverse ${rev?.expenseId}`} message="The expense stays in the records marked as reversed and is excluded from totals." confirmLabel="Reverse expense"
        onConfirm={async (reason) => { await api(`/expenses/${rev._id}/reverse`, { method: 'POST', body: { reason } }); toast.success('Expense reversed'); changed(); }} />
    </Card>
  );
}
