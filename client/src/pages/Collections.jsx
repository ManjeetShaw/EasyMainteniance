import { useState } from 'react';
import { thisMonth } from '../api.js';
import { MonthInput, PageHeader } from '../components/ui.jsx';
import CollectionRegister from '../components/CollectionRegister.jsx';

export default function Collections() {
  const [month, setMonth] = useState(thisMonth());
  return (<><PageHeader title="Collections" sub="Maintenance payments received from flats"><MonthInput value={month} onChange={setMonth} /></PageHeader><CollectionRegister month={month} /></>);
}
