import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Megaphone } from 'lucide-react';
import { download, inr, monthLabel } from '../api.js';
import { useFetch } from '../hooks.js';
import { Badge, Button, Card, ErrorBox, PageHeader, Spinner, Stat, TableWrap, Td, Th, useToast } from '../components/ui.jsx';
import CollectionRegister from '../components/CollectionRegister.jsx';
import ExpenseRegister from '../components/ExpenseRegister.jsx';

const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); const t = y * 12 + mo - 1 + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };

export default function MonthRegister() {
  const { month } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data: d, loading, error, reload } = useFetch(`/registers/${month}`);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  const s = d?.summary;
  return (
    <>
      <PageHeader title={monthLabel(month)} sub="Monthly financial register">
        <Button variant="outline" size="sm" onClick={() => nav(`/registers/${shift(month, -1)}`)}><ChevronLeft size={16} /></Button>
        <Button variant="outline" size="sm" onClick={() => nav(`/registers/${shift(month, 1)}`)}><ChevronRight size={16} /></Button>
        <Button variant="outline" onClick={() => download(`/reports/monthly?month=${month}&format=pdf`, `statement-${month}.pdf`).catch((e) => toast.error(e.message))}><Download size={16} />PDF</Button>
        <Link to={`/notices/${month}`}><Button variant="navy"><Megaphone size={16} />Notice</Button></Link>
      </PageHeader>
      {loading && !d ? <Spinner /> : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
            <Stat label="Opening balance" value={inr(s.opening)} /><Stat label="Expected" value={inr(s.expected)} /><Stat label="Collected" value={inr(s.collected)} tone="green" />
            <Stat label="Expenses" value={inr(s.expenses)} tone="red" /><Stat label="Closing balance" value={inr(s.closing)} tone="green" /><Stat label="Outstanding" value={inr(s.outstanding)} tone="amber" />
          </div>
          <div className="space-y-5">
            <CollectionRegister month={month} onChanged={reload} />
            <ExpenseRegister month={month} onChanged={reload} />
            <Card>
              <div className="border-b border-slate-100 p-4"><h2 className="font-semibold text-navy-900">Flat-wise status for {monthLabel(month)}</h2></div>
              <TableWrap>
                <thead><tr><Th>Flat</Th><Th>Resident</Th><Th right>Maintenance</Th><Th right>Paid</Th><Th right>Total outstanding</Th><Th>Status</Th></tr></thead>
                <tbody>{d.flatStatus.map((f) => (
                  <tr key={f.flatId}><Td className="font-semibold"><Link className="text-navy-700 hover:underline" to={`/flats/${f.flatId}`}>{f.flatNumber}</Link></Td><Td>{f.resident}</Td><Td right>{inr(f.maintenance)}</Td><Td right>{inr(f.paid)}</Td>
                    <Td right className={f.outstanding > 0 ? 'font-semibold text-rose-700' : ''}>{inr(f.outstanding)}</Td><Td><Badge status={f.status} /></Td></tr>))}</tbody>
              </TableWrap>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
