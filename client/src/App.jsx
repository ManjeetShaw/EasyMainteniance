import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import { Spinner } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ResidentHome from './pages/ResidentHome.jsx';
import Residents from './pages/Residents.jsx';
import FlatProfile from './pages/FlatProfile.jsx';
import Registers from './pages/Registers.jsx';
import MonthRegister from './pages/MonthRegister.jsx';
import Collections from './pages/Collections.jsx';
import Expenses from './pages/Expenses.jsx';
import Dues from './pages/Dues.jsx';
import Reports from './pages/Reports.jsx';
import Notices from './pages/Notices.jsx';
import NoticeView from './pages/NoticeView.jsx';
import Notifications from './pages/Notifications.jsx';
import Settings from './pages/Settings.jsx';

function MyProfile() {
  const { user } = useAuth();
  return user.flat ? <FlatProfile flatId={user.flat} /> : <p className="text-sm text-slate-500">No flat is linked to your account. Please contact the admin.</p>;
}

export default function App() {
  const { user, ready, isAdmin } = useAuth();
  if (!ready) return <Spinner />;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (user.mustChangePassword) return <ChangePassword forced />;
  const admin = (el) => (isAdmin ? el : <Navigate to="/" replace />);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={isAdmin ? <Dashboard /> : <ResidentHome />} />
        <Route path="residents" element={admin(<Residents />)} />
        <Route path="flats/:flatId" element={admin(<FlatProfile />)} />
        <Route path="my" element={<MyProfile />} />
        <Route path="registers" element={<Registers />} />
        <Route path="registers/:month" element={admin(<MonthRegister />)} />
        <Route path="collections" element={admin(<Collections />)} />
        <Route path="expenses" element={admin(<Expenses />)} />
        <Route path="dues" element={admin(<Dues />)} />
        <Route path="reports" element={<Reports />} />
        <Route path="notices" element={<Notices />} />
        <Route path="notices/:month" element={<NoticeView />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
