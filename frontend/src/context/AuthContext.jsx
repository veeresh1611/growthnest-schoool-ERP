import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearTokens, getAccessToken, getRefreshToken, setTokens } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [selectedYearId, setSelectedYearId] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    if (!getAccessToken()) {
      setSession(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await api.get('/auth/me');
      setSession(me);
      if (me.academic_years?.length) {
        const curr = me.academic_years.find((y) => y.is_current) || me.academic_years[0];
        setSelectedYearId((prev) => prev || curr.id);
      } else {
        setSelectedYearId('');
      }
      return me;
    } catch {
      clearTokens();
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const login = async (identifier, password, schoolCode = '') => {
    const res = await api.post('/auth/login', {
      identifier,
      password,
      school_code: schoolCode || undefined,
    });
    if (res.mfa_required) {
      return res;
    }
    setTokens(res.access_token, res.refresh_token);
    setSelectedYearId('');
    const me = await loadMe();
    return {
      mfa_required: false,
      must_change_password: Boolean(res.must_change_password || me?.user?.must_change_password),
      me,
    };
  };

  const verifyMfa = async (challengeToken, code) => {
    const res = await api.post('/auth/mfa/verify', {
      challenge_token: challengeToken,
      code,
    });
    setTokens(res.access_token, res.refresh_token);
    setSelectedYearId('');
    const me = await loadMe();
    return { mfa_required: false, me };
  };

  const switchSchool = async (schoolId) => {
    const res = await api.post('/auth/switch-school', { school_id: schoolId });
    setTokens(res.access_token, res.refresh_token);
    setSelectedYearId('');
    await loadMe();
  };

  const logout = async () => {
    try {
      const rt = getRefreshToken();
      await api.post('/auth/logout', rt ? { refresh_token: rt } : {});
    } catch {
      // ignore
    } finally {
      clearTokens();
      setSession(null);
      setSelectedYearId('');
    }
  };

  const hasPermission = (perm) => {
    if (!session?.permissions) return false;
    return session.permissions.includes('*') || session.permissions.includes(perm);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        activeSchool: session?.active_school || null,
        schoolSettings: session?.school_settings || null,
        academicYears: session?.academic_years || [],
        selectedYearId,
        setSelectedYearId,
        memberships: session?.memberships || [],
        permissions: session?.permissions || [],
        demoMode: session?.demo_mode || false,
        loading,
        login,
        verifyMfa,
        switchSchool,
        logout,
        refreshMe: loadMe,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
