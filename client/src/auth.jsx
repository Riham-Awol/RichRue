import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api/client.js';

const AuthCtx = createContext(null);

/** Holds the signed-in account (or null) plus profile/verification status from /auth/me. */
export function AuthProvider({ children }) {
  const [me, setMe] = useState(undefined);
  const [config, setConfig] = useState(null);
  const reload = useCallback(() => api('/auth/me').then((d) => { setMe(d); return d; }).catch(() => { setMe(null); return null; }), []);
  useEffect(() => {
    reload();
    api('/auth/config').then(setConfig).catch(() => setConfig({}));
    const h = () => setMe(null);
    window.addEventListener('applymate:unauthorized', h);
    return () => window.removeEventListener('applymate:unauthorized', h);
  }, [reload]);
  const logout = useCallback(async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setMe(null); }, []);
  return <AuthCtx.Provider value={{ me, user: me?.user || null, config, reload, logout, setMe }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
