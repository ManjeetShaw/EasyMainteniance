import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Upload } from 'lucide-react';
import { api, inr } from '../api.js';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, TableWrap, Td, Th, inputCls, useToast } from '../components/ui.jsx';

const OCC = { OWNER_OCCUPIED: 'Owner occupied', TENANT: 'Tenant', VACANT: 'Vacant' };

function AddModal({ open, onClose, onSaved }) {
  const toast = useToast();
  const blank = { flatNumber: '', name: '', phone: '', email: '', monthlyAmount: '', occupancyStatus: 'OWNER_OCCUPIED', openingDue: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api('/residents', { method: 'POST', body: { ...f, monthlyAmount: Number(f.monthlyAmount), openingDue: Number(f.openingDue) || 0 } }); toast.success('Resident added'); setF(blank); onSaved(); onClose(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add resident / flat" wide>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Flat number"><input className={inputCls} value={f.flatNumber} onChange={set('flatNumber')} required /></Field>
        <Field label="Resident name"><input className={inputCls} value={f.name} onChange={set('name')} required /></Field>
        <Field label="Contact number"><input className={inputCls} value={f.phone} onChange={set('phone')} required /></Field>
        <Field label="Email (optional)"><input className={inputCls} type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Monthly maintenance (₹)"><input className={inputCls} type="number" min="0" step="0.01" value={f.monthlyAmount} onChange={set('monthlyAmount')} required /></Field>
        <Field label="Occupancy"><select className={inputCls} value={f.occupancyStatus} onChange={set('occupancyStatus')}>{Object.entries(OCC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Old dues carried over (₹, optional)" hint="Unpaid amount from before the tracking start month"><input className={inputCls} type="number" min="0" step="0.01" value={f.openingDue} onChange={set('openingDue')} /></Field>
        <div className="flex items-end justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Add resident</Button></div>
      </form>
    </Modal>
  );
}

const HEADERS = ['flatNumber', 'name', 'phone', 'email', 'monthlyAmount', 'occupancyStatus', 'openingDue'];
function parseCsv(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = lines[0].includes('\t') ? '\t' : ',';
  const first = lines[0].split(delim).map((x) => x.trim());
  const hasHeader = first.some((x) => HEADERS.map((h) => h.toLowerCase()).includes(x.toLowerCase()));
  const cols = hasHeader ? first.map((c) => HEADERS.find((h) => h.toLowerCase() === c.toLowerCase()) || c) : HEADERS;
  return (hasHeader ? lines.slice(1) : lines).map((l) => { const v = l.split(delim).map((x) => x.trim()); const o = {}; cols.forEach((c, i) => { o[c] = v[i] ?? ''; }); if (o.occupancyStatus) { const s = o.occupancyStatus.toUpperCase().replace(/[\s-]+/g, '_'); o.occupancyStatus = ['OWNER_OCCUPIED', 'TENANT', 'VACANT'].includes(s) ? s : s.startsWith('OWNER') ? 'OWNER_OCCUPIED' : s.startsWith('TEN') ? 'TENANT' : s.startsWith('VAC') ? 'VACANT' : 'OWNER_OCCUPIED'; } else delete o.occupancyStatus; o.monthlyAmount = Number(o.monthlyAmount); o.openingDue = Number(o.openingDue) || 0; return o; });
}

function ImportModal({ open, onClose, onSaved }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const rows = parseCsv(text);
  const go = async () => {
    setBusy(true);
    try { const r = await api('/residents/import', { method: 'POST', body: { rows } }); setResult(r); if (r.created.length) { toast.success(`${r.created.length} flats imported`); onSaved(); } }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => { setResult(null); onClose(); }} title="Import flats from a sheet" wide>
      <p className="mb-2 text-sm text-slate-600">Paste rows copied from Excel or Google Sheets (or CSV). Columns in this order: <code className="rounded bg-slate-100 px-1 text-xs">{HEADERS.join(', ')}</code>. A header row is optional; email, occupancy and openingDue may be blank.</p>
      <textarea className={`${inputCls} font-mono text-xs`} rows={9} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} placeholder={'101, Anil Das, 9000000001, anil@example.com, 1000, owner, 0\n102, Bina Roy, 9000000002, , 1500, tenant, 500'} />
      <p className="mt-2 text-sm text-slate-500">{rows.length} row(s) detected</p>
      {result && <div className="mt-2 rounded-lg bg-slate-50 p-3 text-sm"><p className="font-medium text-emerald-700">{result.created.length} imported</p>{result.errors.map((e) => <p key={e.row} className="text-rose-700">Row {e.row} (flat {e.flat}): {e.message}</p>)}</div>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => { setResult(null); onClose(); }}>Close</Button><Button loading={busy} disabled={!rows.length} onClick={go}>Import {rows.length} flats</Button></div>
    </Modal>
  );
}

export default function Residents() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [add, setAdd] = useState(false);
  const [imp, setImp] = useState(false);
  const { data, loading, error, reload } = useFetch(`/residents?search=${encodeURIComponent(search)}&status=${status}`);
  return (
    <>
      <PageHeader title="Residents / Flats" sub="Flat holders, maintenance amounts and payment status">
        <Button variant="outline" onClick={() => setImp(true)}><Upload size={16} />Import</Button><Button onClick={() => setAdd(true)}><Plus size={16} />Add resident</Button>
      </PageHeader>
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
          <div className="relative min-w-[200px] flex-1"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className={`${inputCls} pl-9`} placeholder="Search by name or flat number" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select className={`${inputCls} w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All payment status</option><option value="PAID">Paid (this month)</option><option value="PARTIAL">Partial</option><option value="UNPAID">Unpaid</option></select>
        </div>
        {loading && !data ? <Spinner /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : !data.length ? <Empty text="No residents found">{!search && !status && <Button onClick={() => setAdd(true)}>Add the first resident</Button>}</Empty> : (
          <TableWrap>
            <thead><tr><Th>Flat</Th><Th>Resident</Th><Th>Contact</Th><Th>Occupancy</Th><Th right>Monthly</Th><Th right>Outstanding</Th><Th>This month</Th><Th>Login</Th></tr></thead>
            <tbody>{data.map((r) => (
              <tr key={r.flatId} className="hover:bg-slate-50">
                <Td className="font-semibold"><Link className="text-navy-700 hover:underline" to={`/flats/${r.flatId}`}>{r.flatNumber}</Link></Td>
                <Td><Link className="hover:underline" to={`/flats/${r.flatId}`}>{r.name}</Link></Td><Td>{r.phone}</Td><Td>{OCC[r.occupancyStatus]}</Td>
                <Td right>{inr(r.monthlyAmount)}</Td><Td right className={r.outstanding > 0 ? 'font-semibold text-rose-700' : 'text-emerald-700'}>{inr(r.outstanding)}</Td>
                <Td><Badge status={r.currentStatus} /></Td><Td>{r.hasLogin ? <Badge status="ACTIVE">Active</Badge> : <span className="text-xs text-slate-400">Not created</span>}</Td>
              </tr>))}</tbody>
          </TableWrap>
        )}
      </Card>
      <AddModal open={add} onClose={() => setAdd(false)} onSaved={reload} />
      <ImportModal open={imp} onClose={() => setImp(false)} onSaved={reload} />
    </>
  );
}
