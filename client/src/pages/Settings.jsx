import { useEffect, useState } from 'react';
import { api, fdate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Button, Card, Field, PageHeader, Spinner, TableWrap, Td, Th, inputCls, useToast } from '../components/ui.jsx';
import ChangePassword from './ChangePassword.jsx';

function Community() {
  const toast = useToast();
  const { data, reload } = useFetch('/settings');
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF({ communityName: data.communityName, trackingStartMonth: data.trackingStartMonth || '', openingBalance: data.openingBalance ?? 0, noticeShowsFlatWise: data.noticeShowsFlatWise }); }, [data]);
  if (!f) return <Spinner />;
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const body = { communityName: f.communityName, openingBalance: Number(f.openingBalance), noticeShowsFlatWise: f.noticeShowsFlatWise }; if (f.trackingStartMonth && f.trackingStartMonth !== data.trackingStartMonth) body.trackingStartMonth = f.trackingStartMonth; await api('/settings', { method: 'PUT', body }); toast.success('Settings saved'); reload(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold text-navy-900">Community & accounting</h2>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Community name"><input className={inputCls} value={f.communityName} onChange={(e) => setF({ ...f, communityName: e.target.value })} /></Field>
        <Field label="Tracking start month" hint="First month maintenance is charged. Locked once payments or dues exist."><input type="month" className={inputCls} value={f.trackingStartMonth} onChange={(e) => setF({ ...f, trackingStartMonth: e.target.value })} /></Field>
        <Field label="Opening cash balance (₹)" hint="Community balance on the start date"><input type="number" step="0.01" className={inputCls} value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.noticeShowsFlatWise} onChange={(e) => setF({ ...f, noticeShowsFlatWise: e.target.checked })} />Show flat-wise payments in monthly notices by default</label>
        <div className="sm:col-span-2"><Button type="submit" loading={busy}>Save settings</Button></div>
      </form>
    </Card>
  );
}

function Categories() {
  const toast = useToast();
  const { data, reload } = useFetch('/categories');
  const [name, setName] = useState('');
  const add = async (e) => { e.preventDefault(); try { await api('/categories', { method: 'POST', body: { name } }); setName(''); toast.success('Category added'); reload(); } catch (err) { toast.error(err.message); } };
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold text-navy-900">Expense categories</h2>
      <div className="mb-4 flex flex-wrap gap-2">{(data || []).map((c) => <span key={c._id} className={`rounded-full px-3 py-1 text-sm ${c.isDefault ? 'bg-navy-50 text-navy-800' : 'bg-emerald-50 text-emerald-800'}`}>{c.name}</span>)}</div>
      <form onSubmit={add} className="flex gap-2"><input className={inputCls} placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} required /><Button type="submit">Add</Button></form>
    </Card>
  );
}

function AuditLog() {
  const { data, loading } = useFetch('/audit');
  return (
    <Card>
      <div className="border-b border-slate-100 p-4"><h2 className="font-semibold text-navy-900">Audit trail</h2><p className="text-xs text-slate-500">Every financial change, newest first. Records cannot be edited or deleted.</p></div>
      {loading ? <Spinner /> : (
        <TableWrap><thead><tr><Th>When</Th><Th>By</Th><Th>Action</Th><Th>Details</Th><Th>Reason</Th></tr></thead>
          <tbody>{(data || []).slice(0, 60).map((a) => <tr key={a._id}><Td className="whitespace-nowrap text-xs">{fdate(a.createdAt)}</Td><Td>{a.actor?.name || '-'}</Td><Td className="font-mono text-xs">{a.action}</Td><Td className="max-w-xs truncate text-xs text-slate-500" title={JSON.stringify(a.after)}>{a.after ? JSON.stringify(a.after) : ''}</Td><Td className="text-xs">{a.reason || ''}</Td></tr>)}</tbody></TableWrap>
      )}
    </Card>
  );
}

export default function Settings() {
  const { isAdmin } = useAuth();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="space-y-5">
        {isAdmin && <><Community /><Categories /></>}
        <Card className="max-w-md p-5"><h2 className="mb-4 font-semibold text-navy-900">Change password</h2><ChangePassword /></Card>
        {isAdmin && <AuditLog />}
      </div>
    </>
  );
}
