// App-wide context: the API client and the tanks of the signed-in user.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { createApi, type Api, type Me } from './api';
import { useAuth } from './auth';

export const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ children, api }: { children: ReactNode; api?: Api }) {
  const { getToken } = useAuth();
  const value = useMemo(() => api ?? createApi(getToken), [api, getToken]);
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): Api {
  const v = useContext(ApiContext);
  if (!v) throw new Error('ApiContext missing');
  return v;
}

export interface TankState {
  me: Me | null;
  error: string | null;
  loading: boolean;
  tankId: string | null;
  tankName: string;
  role: Me['tanks'][number]['role'] | null;
  reload: () => void;
}

const TankContext = createContext<TankState | null>(null);

export function TankProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [params] = useSearchParams();
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api
      .me()
      .then((m) => live && (setMe(m), setError(null)))
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [api, nonce]);

  const wanted = params.get('tank');
  const tank = me?.tanks.find((t) => t.tank_id === wanted) ?? me?.tanks[0] ?? null;
  const value: TankState = {
    me,
    error,
    loading,
    tankId: tank?.tank_id ?? null,
    tankName: tank?.name ?? '',
    role: tank?.role ?? null,
    reload,
  };
  return <TankContext.Provider value={value}>{children}</TankContext.Provider>;
}

export function useTank(): TankState {
  const v = useContext(TankContext);
  if (!v) throw new Error('TankContext missing');
  return v;
}

/** Run `fn` now and then every `ms`, skipping while the tab is hidden. */
export function usePolling(fn: () => void, ms: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const h = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') fn();
    }, ms);
    const onVisible = () => document.visibilityState === 'visible' && fn();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(h);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}
