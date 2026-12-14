'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { AuthSession, PublicUser } from '@inteflow/shared';
import * as authApi from '@/services/auth.api';
import {
  refreshSession,
  setAccessToken,
  setSessionExpiredHandler,
} from '@/services/api-client';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  user: PublicUser | null;
  /** True after the user clicked "Sign out" (not after a session expiry). */
  signedOutByUser: boolean;
  login: (input: {
    email: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<PublicUser>;
  logout: () => Promise<void>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<void>;
  /** Replace the cached user after a profile update. */
  setUser: (user: PublicUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUserState] = useState<PublicUser | null>(null);
  /** When to renew the access token (ms since epoch). */
  const [renewAt, setRenewAt] = useState<number | null>(null);
  const [signedOutByUser, setSignedOutByUser] = useState(false);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUserState(null);
    setRenewAt(null);
    setStatus('unauthenticated');
  }, []);

  const applySession = useCallback((session: AuthSession) => {
    setAccessToken(session.accessToken);
    setUserState(session.user);
    setSignedOutByUser(false);
    setStatus('authenticated');
    // Renew one minute before the access token expires.
    setRenewAt(Date.now() + Math.max(session.expiresIn - 60, 30) * 1000);
  }, []);

  // Keep the access token fresh while the app is open.
  useEffect(() => {
    if (renewAt === null) return;
    const timer = setTimeout(
      async () => {
        const next = await refreshSession();
        if (next) applySession(next);
        else clearSession();
      },
      Math.max(renewAt - Date.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [renewAt, applySession, clearSession]);

  // On first load, restore the session from the refresh cookie.
  useEffect(() => {
    let cancelled = false;
    refreshSession().then((session) => {
      if (cancelled) return;
      if (session) applySession(session);
      else clearSession();
    });
    setSessionExpiredHandler(clearSession);
    return () => {
      cancelled = true;
      setSessionExpiredHandler(null);
    };
  }, [applySession, clearSession]);

  const login = useCallback<AuthContextValue['login']>(
    async (input) => {
      const session = await authApi.login(input);
      applySession(session);
      return session.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    setSignedOutByUser(true);
    try {
      await authApi.logout();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const changePassword = useCallback<AuthContextValue['changePassword']>(
    async (input) => {
      applySession(await authApi.changePassword(input));
    },
    [applySession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signedOutByUser,
      login,
      logout,
      changePassword,
      setUser: setUserState,
    }),
    [status, user, signedOutByUser, login, logout, changePassword],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return context;
}
