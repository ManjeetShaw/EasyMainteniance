import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, FileText, Megaphone, Paperclip, Plus } from 'lucide-react';
import { api, fdate, openFile, thisMonth, uploadFile } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, MonthInput, PageHeader, Spinner, inputCls, useToast } from '../components/ui.jsx';

function NewNotice({ open, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', message: '', attachment: '', publish: true });
  const [busy, setBusy] = useState(false);
  const pick = async (e) => { const file = e.target.files?.[0]; if (!file) return; try { setF({ ...f, attachment: await uploadFile(file) }); toast.success('File attached'); } catch (x) { toast.error(x.message); } };
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api('/notices', { method: 'POST', body: f }); toast.success(f.publish ? 'Notice published' : 'Draft saved'); setF({ title: '', message: '', attachment: '', publish: true }); onSaved(); onClose(); }
    catch (x) { toast.error(x.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New announcement" wide>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title"><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></Field>
        <Field label="Message"><textarea className={inputCls} rows={5} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} required /></Field>
        <Field label="Attachment (optional, PDF/JPG/PNG)"><input type="file" className="text-sm" accept=".pdf,.jpg,.jpeg,.png" onChange={pick} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.publish} onChange={(e) => setF({ ...f, publish: e.target.checked })} />Publish now and notify residents</label>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>{f.publish ? 'Publish' : 'Save draft'}</Button></div>
      </form>
    </Modal>
  );
}

export default function Notices() {
  const { isAdmin } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useFetch('/notices');
  const [add, setAdd] = useState(false);
  const [month, setMonth] = useState(thisMonth());
  const patch = async (id, body, msg) => { try { await api(`/notices/${id}`, { method: 'PATCH', body }); toast.success(msg); reload(); } catch (e) { toast.error(e.message); } };
  return (
    <>
      <PageHeader title="Notice Board" sub="Monthly statements and community announcements">{isAdmin && <Button onClick={() => setAdd(true)}><Plus size={16} />New announcement</Button>}</PageHeader>
      {isAdmin && (
        <Card className="mb-5 flex flex-wrap items-end gap-3 p-4">
          <div><p className="font-semibold text-navy-900">Monthly statement notice</p><p className="text-xs text-slate-500">Auto-built from collection and expense records. Review, then publish.</p></div>
          <div className="ml-auto flex items-center gap-2"><MonthInput value={month} onChange={setMonth} /><Button variant="navy" onClick={() => nav(`/notices/${month}`)}>Open</Button></div>
        </Card>
      )}
      {loading && !data ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data.length ? <Empty text="No notices yet" /> : (
        <div className="space-y-3">
          {data.map((n) => (
            <Card key={n.id} className="animate-fadeIn p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className={`rounded-lg p-2 ${n.type === 'MONTHLY' ? 'bg-navy-50 text-navy-800' : 'bg-emerald-50 text-emerald-700'}`}>{n.type === 'MONTHLY' ? <FileText size={18} /> : <Megaphone size={18} />}</span>
                  <div>
                    {n.type === 'MONTHLY' ? <Link to={`/notices/${n.month}`} className="font-semibold text-navy-800 hover:underline">{n.title}</Link> : <p className="font-semibold text-navy-900">{n.title}</p>}
                    <p className="text-xs text-slate-500">{n.publishedAt ? `Published ${fdate(n.publishedAt)}` : 'Not published'}{n.revision > 0 && ` | Revision ${n.revision}`}</p>
                    {n.revisionNote && n.revision > 0 && <p className="mt-0.5 text-xs text-amber-700">Updated: {n.revisionNote}</p>}
                  </div>
                </div>
                {isAdmin && <div className="flex items-center gap-2"><Badge status={n.status} />{n.type === 'GENERAL' && <>{n.status !== 'PUBLISHED' && <Button size="sm" variant="outline" onClick={() => patch(n.id, { status: 'PUBLISHED' }, 'Notice published')}>Publish</Button>}<Button size="sm" variant="ghost" title="Archive" onClick={() => patch(n.id, { status: 'ARCHIVED' }, 'Notice archived')}><Archive size={14} /></Button></>}</div>}
              </div>
              {n.message && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{n.message}</p>}
              {n.attachment && <button className="mt-2 inline-flex items-center gap-1 text-sm text-emerald-700 hover:underline" onClick={() => openFile(n.attachment).catch((e) => toast.error(e.message))}><Paperclip size={14} />View attachment</button>}
            </Card>
          ))}
        </div>
      )}
      <NewNotice open={add} onClose={() => setAdd(false)} onSaved={reload} />
    </>
  );
}
