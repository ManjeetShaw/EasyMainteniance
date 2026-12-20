import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { Button, Field, inputCls } from '../components/ui.jsx';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-emerald-900 p-4">
      <div className="animate-fadeIn w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500 text-white"><Building2 /></span>
          <h1 className="text-xl font-bold text-navy-900">UTTARAYAN</h1>
          <p className="text-sm text-slate-500">Community Management Portal</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email"><input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus /></Field>
          <Field label="Password"><input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
          {error && <p className="rounded-lg bg-rose-50 p-2.5 text-sm text-rose-700">{error}</p>}
          <Button className="w-full" loading={busy} type="submit">Sign in</Button>
        </form>
        <p className="mt-5 text-center text-xs text-slate-400">Residents: use the login created for you by the admin.</p>
      </div>
    </div>
  );
}
