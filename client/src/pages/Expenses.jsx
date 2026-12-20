import { useState } from 'react';
import { thisMonth } from '../api.js';
import { MonthInput, PageHeader } from '../components/ui.jsx';
import ExpenseRegister from '../components/ExpenseRegister.jsx';

export default function Expenses() {
  const [month, setMonth] = useState(thisMonth());
  return (<><PageHeader title="Expenses" sub="Community spending by category"><MonthInput value={month} onChange={setMonth} /></PageHeader><ExpenseRegister month={month} /></>);
}
