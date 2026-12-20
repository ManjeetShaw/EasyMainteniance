import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, X, Loader2, Inbox } from 'lucide-react';

export const cx = (...a) => a.filter(Boolean).join(' ');
export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100';

export const Card = ({ className, children, ...p }) => <div className={cx('rounded-xl border border-slate-200 bg-white shadow-sm', className)} {...p}>{children}</div>;

export function Stat({ label, value, icon: Icon, tone = 'navy', sub }) {
  const tones = { navy: 'bg-navy-50 text-navy-800', green: 'bg-emerald-50 text-emerald-700', red: 'bg-rose-50 text-rose-700', amber: 'bg-amber-50 text-amber-700' };
  return (
    <Card className="animate-fadeIn p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-1 truncate text-xl font-bold text-slate-900 sm:text-2xl">{value}</p>
          {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
        </div>
        {Icon && <span className={cx('rounded-lg p-2', tones[tone])}><Icon size={18} /></span>}
      </div>
    </Card>
  );
}

export function Button({ variant = 'primary', size = 'md', loading, className, children, ...p }) {
  const v = {
    primary: 'bg-emerald-600 text-white hover:bg-emerald-700',
    navy: 'bg-navy-900 text-white hover:bg-navy-800',
    outline: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    ghost: 'text-slate-600 hover:bg-slate-100',
  }[variant];
  const s = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm';
  return (
    <button className={cx('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed disabled:opacity-60', v, s, className)} disabled={loading || p.disabled} {...p}>
      {loading && <Loader2 size={14} className="animate-spin" />}{children}
    </button>
  );
}

const BADGES = { PAID: 'bg-emerald-100 text-emerald-800', PARTIAL: 'bg-amber-100 text-amber-800', UNPAID: 'bg-rose-100 text-rose-800', ADVANCE: 'bg-sky-100 text-sky-800', UPCOMING: 'bg-slate-100 text-slate-600', NA: 'bg-slate-100 text-slate-500', NOT_APPLICABLE: 'bg-slate-100 text-slate-400', ACTIVE: 'bg-emerald-100 text-emerald-800', REVERSED: 'bg-rose-100 text-rose-800 line-through', PUBLISHED: 'bg-emerald-100 text-emerald-800', DRAFT: 'bg-amber-100 text-amber-800', NONE: 'bg-slate-100 text-slate-500' };
export const Badge = ({ status, children }) => <span className={cx('inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', BADGES[status] || 'bg-slate-100 text-slate-700')}>{children || String(status).replace('_', ' ')}</span>;

export const Spinner = ({ label = 'Loading...' }) => <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} />{label}</div>;
export const Empty = ({ text = 'Nothing here yet', children }) => <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-slate-500"><Inbox size={28} className="text-slate-300" />{text}{children}</div>;
export const ErrorBox = ({ message, onRetry }) => (
  <div className="flex items-center gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle size={18} /><span className="flex-1">{message}</span>{onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Retry</Button>}</div>
);
export const Field = ({ label, hint, children }) => <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}</label>;
export const PageHeader = ({ title, sub, children }) => (
  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <div><h1 className="text-xl font-bold text-navy-900 sm:text-2xl">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>
);
export const TableWrap = ({ children }) => <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">{children}</table></div>;
export const Th = ({ children, right, ...p }) => <th className={cx('whitespace-nowrap bg-slate-50 px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500', right && 'text-right')} {...p}>{children}</th>;
export const Td = ({ children, right, className, ...p }) => <td className={cx('border-t border-slate-100 px-3 py-2.5', right && 'text-right tabular-nums', className)} {...p}>{children}</td>;

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('animate-fadeIn max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}>
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-3"><h3 className="font-semibold text-navy-900">{title}</h3><button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button></div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmReason({ open, onClose, title, message, confirmLabel = 'Confirm', needReason = true, onConfirm }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => { if (open) setReason(''); }, [open]);
  const go = async () => {
    setBusy(true);
    try { await onConfirm(reason); onClose(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="mb-3 text-sm text-slate-600">{message}</p>
      {needReason && <Field label="Reason (saved in the audit trail)"><textarea className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>}
      <div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" loading={busy} disabled={needReason && !reason.trim()} onClick={go}>{confirmLabel}</Button></div>
    </Modal>
  );
}

const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((type, text) => {
    const id = Math.random();
    setItems((x) => [...x, { id, type, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200);
  }, []);
  const api = { success: (t) => push('ok', t), error: (t) => push('err', t) };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="fixed right-4 top-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((i) => (
          <div key={i.id} className={cx('animate-fadeIn flex items-start gap-2 rounded-lg border bg-white p-3 text-sm shadow-lg', i.type === 'ok' ? 'border-emerald-200' : 'border-rose-200')}>
            {i.type === 'ok' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /> : <AlertCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />}
            <span>{i.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function MonthInput({ value, onChange, className }) {
  return <input type="month" className={cx(inputCls, 'w-auto', className)} value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />;
}
export function YearSelect({ years, value, onChange }) {
  return <select className={cx(inputCls, 'w-auto font-semibold')} value={value} onChange={(e) => onChange(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>;
}
