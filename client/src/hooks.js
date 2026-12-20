import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export function useFetch(path) {
  const [state, set] = useState({ data: null, loading: Boolean(path), error: null });
  const load = useCallback(() => {
    if (!path) return;
    set((s) => ({ ...s, loading: true, error: null }));
    api(path).then((data) => set({ data, loading: false, error: null })).catch((e) => set({ data: null, loading: false, error: e.message }));
  }, [path]);
  useEffect(load, [load]);
  return { ...state, reload: load };
}
