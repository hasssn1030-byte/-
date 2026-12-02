import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { AuthUser, FeatureFlag, Language } from '../types/nexora';
import { apiFetch, setAuthToken } from '../lib/api';

interface AppContextValue {
  user: AuthUser | null;
  loadingAuth: boolean;
  lang: Language;
  setLang: (l: Language) => void;
  route: string;
  navigate: (to: string) => void;
  refreshUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  featureFlags: FeatureFlag[];
  appCms: Record<string, unknown> | null;
  isFlagEnabled: (key: string) => boolean;
  getFlagMaintenanceMsg: (key: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [lang, setLangState] = useState<Language>('ar');
  const [route, setRoute] = useState<string>(() => window.location.pathname || '/');
  const [featureFlags, setFeatureFlags] = useState<FeatureFlag[]>([]);
  const [appCms, setAppCms] = useState<Record<string, unknown> | null>(null);

  const setLang = useCallback((l: Language) => {
    setLangState(l);
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
  }, []);

  useEffect(() => {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
  }, []);

  const navigate = useCallback((to: string) => {
    if (to !== window.location.pathname) {
      window.history.pushState({}, '', to);
    }
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const data = await apiFetch<{ user: AuthUser | null; appCms: Record<string, unknown> | null; featureFlags: FeatureFlag[] }>(
        '/api/auth/me'
      );
      setUser(data.user ?? null);
      setAppCms(data.appCms ?? null);
      setFeatureFlags(data.featureFlags ?? []);
      if (data.user && (data.user.preferredLang === 'ar' || data.user.preferredLang === 'en')) {
        setLang(data.user.preferredLang);
      }
      return data.user ?? null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoadingAuth(false);
    }
  }, [setLang]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    navigate('/');
  }, [navigate]);

  const isFlagEnabled = useCallback(
    (key: string) => {
      const f = featureFlags.find((x) => x.key === key);
      return f ? f.enabled : true;
    },
    [featureFlags]
  );

  const getFlagMaintenanceMsg = useCallback(
    (key: string) => {
      const f = featureFlags.find((x) => x.key === key);
      if (!f) return '';
      return lang === 'ar' ? f.maintenanceMsgAr : f.maintenanceMsgEn;
    },
    [featureFlags, lang]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        loadingAuth,
        lang,
        setLang,
        route,
        navigate,
        refreshUser,
        logout,
        featureFlags,
        appCms,
        isFlagEnabled,
        getFlagMaintenanceMsg,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
