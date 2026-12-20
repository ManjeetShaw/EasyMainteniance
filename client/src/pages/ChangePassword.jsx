import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Button, Card, Field, inputCls, useToast } from '../components/ui.jsx';

export default function ChangePassword({ forced }) {
  const { refresh, logout } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (f.newPassword !== f.confirm) return toast.error('New passwords do not match');
    setBusy(true);
    try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: f.currentPassword, newPassword: f.newPassword } }); toast.success('Password updated'); setF({ currentPassword: '', newPassword: '', confirm: '' }); await refresh(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const form = (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Current password"><input className={inputCls} type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} required /></Field>
      <Field label="New password" hint="At least 8 characters"><input className={inputCls} type="password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} minLength={8} required /></Field>
      <Field label="Confirm new password"><input className={inputCls} type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></Field>
      <div className="flex gap-2"><Button loading={busy} type="submit">Update password</Button>{forced && <Button type="button" variant="outline" onClick={logout}>Logout</Button>}</div>
    </form>
  );
  if (!forced) return form;
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-sm p-6"><h1 className="mb-1 text-lg font-bold text-navy-900">Set a new password</h1><p className="mb-4 text-sm text-slate-500">For security, please change your temporary password before continuing.</p>{form}</Card>
    </div>
  );
}
