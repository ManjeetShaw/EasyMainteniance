import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem('token')) { setReady(true); return; }
    api('/auth/me').then((r) => setUser(r.user)).catch(() => localStorage.removeItem('token')).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    const h = () => { localStorage.removeItem('token'); setUser(null); };
    window.addEventListener('auth:expired', h);
    return () => window.removeEventListener('auth:expired', h);
  }, []);
  const login = async (email, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    localStorage.setItem('token', r.token); setUser(r.user); return r.user;
  };
  const logout = () => { localStorage.removeItem('token'); setUser(null); };
  const refresh = async () => setUser((await api('/auth/me')).user);
  return <Ctx.Provider value={{ user, ready, login, logout, refresh, isAdmin: user?.role === 'ADMIN' }}>{children}</Ctx.Provider>;
}
