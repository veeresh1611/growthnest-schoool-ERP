import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, getAuthToken, setAuthToken } from "@/lib/api";
import type { ModuleKey, UserContext } from "@/types/database";

interface AuthContextValue {
  session: { token: string } | null;
  userContext: UserContext | null;
  loading: boolean;
  error: string | null;
  isReadOnly: boolean;
  isSuspended: boolean;
  hasModule: (moduleKey: ModuleKey) => boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshContext: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getAuthToken());
  const [userContext, setUserContext] = useState<UserContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUserContext = useCallback(async (activeToken: string | null) => {
    if (!activeToken) {
      setUserContext(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const ctx = await api.get<UserContext>("/api/auth/me");
      setUserContext(ctx);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Session expired";
      setAuthToken(null);
      setTokenState(null);
      setUserContext(null);
      setError(msg);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadUserContext(token);
  }, [token, loadUserContext]);

  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const res = await api.post<{ token: string; context: UserContext }>("/api/auth/login", {
        email: email.trim(),
        password,
      });
      setAuthToken(res.token);
      setTokenState(res.token);
      setUserContext(res.context);
      setError(null);
      return { error: null };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Failed to sign in" };
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setTokenState(null);
    setUserContext(null);
    setError(null);
  }, []);

  const refreshContext = useCallback(async () => {
    await loadUserContext(token);
  }, [loadUserContext, token]);

  const isReadOnly = userContext?.access_state === "read_only";
  const isSuspended = userContext?.access_state === "suspended";

  const hasModule = useCallback(
    (moduleKey: ModuleKey) => {
      if (!userContext) return false;
      if (userContext.profile.role === "platform_owner") return true;
      const enabled = userContext.plan?.enabled_modules ?? [];
      return enabled.includes(moduleKey);
    },
    [userContext]
  );

  return (
    <AuthContext.Provider
      value={{
        session: token ? { token } : null,
        userContext,
        loading,
        error,
        isReadOnly,
        isSuspended,
        hasModule,
        signIn,
        signOut,
        refreshContext,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
