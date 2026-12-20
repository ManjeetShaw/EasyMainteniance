const NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
export const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
export const addMonths = (m, n) => {
  const [y, mo] = m.split('-').map(Number);
  const t = y * 12 + (mo - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const monthsBetween = (a, b) => { const out = []; for (let m = a; m <= b; m = addMonths(m, 1)) out.push(m); return out; };
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export const currentMonth = () => today().slice(0, 7);
export const monthStart = (m) => new Date(`${m}-01T00:00:00.000Z`);
export const monthEnd = (m) => new Date(monthStart(addMonths(m, 1)).getTime() - 1);
export const dateToMonth = (d) => new Date(d).toISOString().slice(0, 7);
export const parseDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : d;
};
export const monthLabel = (m) => `${NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
export const MONTH_NAMES = NAMES;
