import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Download, Pencil, KeyRound, Repeat, IndianRupee, HandCoins } from 'lucide-react';
import { api, download, fdate, inr, monthLabel, thisMonth } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, Stat, TableWrap, Td, Th, YearSelect, inputCls, useToast } from '../components/ui.jsx';
import PaymentModal from '../components/PaymentModal.jsx';

const OCC = { OWNER_OCCUPIED: 'Owner occupied', TENANT: 'Tenant', VACANT: 'Vacant' };

function FormModal({ open, onClose, title, fields, initial, onSubmit, submitLabel = 'Save' }) {
  const toast = useToast();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setF(initial); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (e) => { e.preventDefault(); setBusy(true); try { await onSubmit(f); onClose(); } catch (err) { toast.error(err.message); } finally { setBusy(false); } };
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={go} className="space-y-4">
        {fields.map(([k, label, type, opts, hint]) => (
          <Field key={k} label={label} hint={hint}>
            {type === 'select' ? <select className={inputCls} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              : <input className={inputCls} type={type} step={type === 'number' ? '0.01' : undefined} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}
          </Field>
        ))}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{submitLabel}</Button></div>
      </form>
    </Modal>
  );
}

export default function FlatProfile({ flatId: propFlat }) {
  const params = useParams();
  const flatId = propFlat || params.flatId;
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [year, setYear] = useState(Number(thisMonth().slice(0, 4)));
  const { data: d, loading, error, reload } = useFetch(`/flats/${flatId}/profile?year=${year}`);
  const [modal, setModal] = useState('');
  const close = () => setModal('');
  if (loading && !d) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const s = d.summary;
  const act = (label, fn) => async (f) => { await fn(f); toast.success(label); reload(); };
  return (
    <>
      {isAdmin && <Link to="/residents" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} />Residents</Link>}
      <PageHeader title={d.resident?.name || `Flat ${d.flat.flatNumber}`} sub={`Flat ${d.flat.flatNumber} | ${OCC[d.flat.occupancyStatus]}${d.resident?.phone ? ` | ${d.resident.phone}` : ''}${d.resident?.email ? ` | ${d.resident.email}` : ''}`}>
        <YearSelect years={d.years} value={year} onChange={setYear} />
        <Button variant="outline" onClick={() => download(`/flats/${flatId}/statement?year=${year}`, `statement-${d.flat.flatNumber}-${year}.pdf`).catch((e) => toast.error(e.message))}><Download size={16} />Statement PDF</Button>
        {isAdmin && <Button onClick={() => setModal('pay')}><HandCoins size={16} />Record payment</Button>}
      </PageHeader>
      {isAdmin && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setModal('edit')}><Pencil size={14} />Edit details</Button>
          <Button size="sm" variant="outline" onClick={() => setModal('rate')}><IndianRupee size={14} />Change maintenance amount</Button>
          <Button size="sm" variant="outline" onClick={() => setModal('login')}><KeyRound size={14} />{d.resident?.hasLogin ? 'Reset login password' : 'Create resident login'}</Button>
          <Button size="sm" variant="outline" onClick={() => setModal('holder')}><Repeat size={14} />New flat holder</Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Monthly maintenance" value={inr(d.flat.currentAmount)} />
        <Stat label={`Paid towards ${year}`} value={inr(s.paid)} tone="green" />
        <Stat label="Total outstanding now" value={inr(s.totalOutstanding)} tone={s.totalOutstanding > 0 ? 'red' : 'green'} sub={s.carriedForward > 0 ? `${inr(s.carriedForward)} carried from earlier years` : undefined} />
        <Stat label="Advance paid" value={inr(s.advancePaid)} sub="for upcoming months" />
      </div>
      <Card className="mt-5">
        <div className="border-b border-slate-100 p-4"><h2 className="font-semibold text-navy-900">Monthly status | {year}</h2></div>
        <TableWrap>
          <thead><tr><Th>Month</Th><Th right>Maintenance</Th><Th right>Amount paid</Th><Th right>Remaining due</Th><Th>Status</Th></tr></thead>
          <tbody>{d.months.map((m) => (
            <tr key={m.month} className={m.status === 'NOT_APPLICABLE' ? 'text-slate-400' : ''}>
              <Td>{monthLabel(m.month)}</Td><Td right>{m.status === 'NOT_APPLICABLE' ? '-' : inr(m.maintenance)}</Td><Td right>{inr(m.paid)}</Td>
              <Td right className={m.due > 0 ? 'font-semibold text-rose-700' : ''}>{inr(m.due)}</Td><Td><Badge status={m.status} /></Td>
            </tr>))}</tbody>
        </TableWrap>
      </Card>
      <Card className="mt-5">
        <div className="border-b border-slate-100 p-4"><h2 className="font-semibold text-navy-900">Payments in {year}</h2></div>
        {!d.payments.length ? <Empty text={`No payments in ${year}`} /> : (
          <TableWrap>
            <thead><tr><Th>Txn ID</Th><Th>Date</Th><Th>Method</Th><Th>Reference</Th><Th>Applied to</Th><Th right>Amount</Th><Th>Status</Th></tr></thead>
            <tbody>{d.payments.map((p) => (
              <tr key={p.id} className={p.status === 'REVERSED' ? 'bg-slate-50 text-slate-400' : ''}>
                <Td className="font-mono text-xs">{p.txnId}</Td><Td>{fdate(p.paidOn)}</Td><Td>{p.method.replace('_', ' ')}</Td><Td>{p.reference || '-'}</Td>
                <Td className="text-xs">{p.allocations.map((a) => `${monthLabel(a.month)}: ${inr(a.amount)}`).join(', ') || '-'}</Td><Td right className="font-semibold">{inr(p.amount)}</Td><Td><Badge status={p.status} /></Td>
              </tr>))}</tbody>
          </TableWrap>
        )}
      </Card>
      {isAdmin && d.resident && (
        <>
          <PaymentModal open={modal === 'pay'} onClose={close} onSaved={reload} defaultFlatId={flatId} />
          <FormModal open={modal === 'edit'} onClose={close} title="Edit resident details" initial={{ name: d.resident.name, phone: d.resident.phone, email: d.resident.email || '', occupancyStatus: d.flat.occupancyStatus, accountStatus: d.resident.accountStatus }}
            fields={[['name', 'Name', 'text'], ['phone', 'Contact number', 'text'], ['email', 'Email', 'email'], ['occupancyStatus', 'Occupancy', 'select', Object.entries(OCC)], ['accountStatus', 'Account status', 'select', [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']]]]}
            onSubmit={act('Details updated', (f) => api(`/residents/${d.resident.id}`, { method: 'PUT', body: f }))} />
          <FormModal open={modal === 'rate'} onClose={close} title="Change maintenance amount" initial={{ amount: d.flat.currentAmount ?? '', effectiveFrom: thisMonth() }}
            fields={[['amount', 'New monthly amount (₹)', 'number'], ['effectiveFrom', 'Effective from month', 'month', null, 'Earlier months keep their original amount. Months that already have payments cannot be changed.']]}
            onSubmit={act('Maintenance amount updated', (f) => api(`/flats/${flatId}/rate`, { method: 'POST', body: { amount: Number(f.amount), effectiveFrom: f.effectiveFrom } }))} />
          <FormModal open={modal === 'login'} onClose={close} title={d.resident.hasLogin ? 'Reset login password' : 'Create resident login'} initial={{ email: d.resident.email || '', password: '' }} submitLabel="Save login"
            fields={[['email', 'Login email', 'email'], ['password', 'Temporary password', 'text', null, 'At least 8 characters. The resident must change it on first sign-in.']]}
            onSubmit={act('Login saved', (f) => api(`/residents/${d.resident.id}/account`, { method: 'POST', body: f }))} />
          <FormModal open={modal === 'holder'} onClose={close} title="Record a new flat holder" initial={{ name: '', phone: '', email: '', occupancyStatus: d.flat.occupancyStatus }} submitLabel="Replace holder"
            fields={[['name', 'New holder name', 'text'], ['phone', 'Contact number', 'text'], ['email', 'Email (optional)', 'email'], ['occupancyStatus', 'Occupancy', 'select', Object.entries(OCC)]]}
            onSubmit={act('Flat holder changed. Old payment history is kept.', (f) => api(`/flats/${flatId}/change-holder`, { method: 'POST', body: f }))} />
        </>
      )}
    </>
  );
}
