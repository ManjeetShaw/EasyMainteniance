import { useState } from 'react';
import { Download, Eye } from 'lucide-react';
import { api, download, inr, thisMonth, todayStr } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Button, Card, Empty, ErrorBox, Field, PageHeader, Spinner, TableWrap, Td, Th, YearSelect, inputCls, useToast } from '../components/ui.jsx';

const ALL = [
  ['monthly', 'Monthly financial statement', 'month', true], ['yearly', 'Yearly financial statement', 'year', true], ['collection', 'Total collection report', 'range', false],
  ['expense', 'Total expense report', 'range', false], ['resident-wise', 'Resident-wise payment report', 'range', false], ['outstanding', 'Outstanding dues report', 'none', false], ['category', 'Expense category report', 'range', true],
];

export default function Reports() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const types = ALL.filter((t) => isAdmin || t[3]);
  const y = Number(thisMonth().slice(0, 4));
  const [type, setType] = useState(types[0][0]);
  const [month, setMonth] = useState(thisMonth());
  const [year, setYear] = useState(y);
  const [from, setFrom] = useState(`${y}-01-01`);
  const [to, setTo] = useState(todayStr());
  const [report, setReport] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const kind = ALL.find((t) => t[0] === type)[2];
  const qs = kind === 'month' ? `month=${month}` : kind === 'year' ? `year=${year}` : kind === 'range' ? `from=${from}&to=${to}` : '';
  const url = (fmt) => `/reports/${type}?${qs}${qs ? '&' : ''}format=${fmt}`;
  const view = async () => { setBusy(true); setErr(''); try { setReport(await api(url('json'))); } catch (e) { setErr(e.message); setReport(null); } finally { setBusy(false); } };
  const dl = (fmt) => download(url(fmt), `uttarayan-${type}.${fmt}`).catch((e) => toast.error(e.message));
  const cell = (c, v) => (v == null || v === '' ? '' : c.type === 'money' ? inr(v) : v);
  return (
    <>
      <PageHeader title="Financial Reports" sub="View on screen or export to PDF / Excel" />
      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Report"><select className={`${inputCls} min-w-[240px]`} value={type} onChange={(e) => { setType(e.target.value); setReport(null); }}>{types.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          {kind === 'month' && <Field label="Month"><input type="month" className={inputCls} value={month} onChange={(e) => setMonth(e.target.value)} /></Field>}
          {kind === 'year' && <Field label="Year"><YearSelect years={Array.from({ length: 8 }, (_, i) => y + 1 - i)} value={year} onChange={setYear} /></Field>}
          {kind === 'range' && <><Field label="From"><input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To"><input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} /></Field></>}
          <div className="flex gap-2"><Button loading={busy} onClick={view}><Eye size={16} />View</Button><Button variant="outline" onClick={() => dl('pdf')}><Download size={16} />PDF</Button><Button variant="outline" onClick={() => dl('xlsx')}><Download size={16} />Excel</Button></div>
        </div>
      </Card>
      {busy ? <Spinner /> : err ? <ErrorBox message={err} /> : report ? (
        <div className="space-y-5">
          <div><h2 className="text-lg font-bold text-navy-900">{report.title}</h2><p className="text-sm text-slate-500">{report.subtitle}</p></div>
          {report.sections.map((s, i) => (
            <Card key={i}>
              {s.heading && <div className="border-b border-slate-100 p-4 font-semibold text-navy-900">{s.heading}</div>}
              {!s.rows.length ? <Empty text="No records for this selection" /> : (
                <TableWrap>
                  <thead><tr>{s.columns.map((c) => <Th key={c.key} right={c.type === 'money'}>{c.label}</Th>)}</tr></thead>
                  <tbody>{s.rows.map((r, j) => <tr key={j}>{s.columns.map((c) => <Td key={c.key} right={c.type === 'money'}>{cell(c, r[c.key])}</Td>)}</tr>)}
                    {s.total && <tr className="bg-slate-50 font-bold">{s.columns.map((c) => <Td key={c.key} right={c.type === 'money'}>{cell(c, s.total[c.key])}</Td>)}</tr>}</tbody>
                </TableWrap>
              )}
            </Card>
          ))}
        </div>
      ) : <Empty text="Choose a report and press View" />}
    </>
  );
}
