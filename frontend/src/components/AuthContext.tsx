"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError, api, setStoredAdminCompanyId } from "@/lib/api";
import type { AuthUser, Company } from "@/types/agro";

interface AuthContextValue {
  user: AuthUser | null;
  activeCompany: Company | null;
  availableCompanies: Company[];
  loading: boolean;
  refreshAuth: () => Promise<void>;
  switchCompany: (companyId: number) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  activeCompany: null,
  availableCompanies: [],
  loading: true,
  refreshAuth: async () => {},
  switchCompany: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeCompany, setActiveCompany] = useState<Company | null>(null);
  const [availableCompanies, setAvailableCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const hasUserRef = useRef(false);

  const refreshAuth = useCallback(async () => {
    if (!hasUserRef.current) {
      setLoading(true);
    }
    try {
      const me = await api.authMe();
      hasUserRef.current = true;
      setUser(me.user);
      setActiveCompany(me.active_company);
      setAvailableCompanies(me.available_companies || []);
    } catch (err) {
      const isAuthFailure =
        err instanceof ApiError && (err.status === 401 || err.status === 403);
      if (isAuthFailure || !hasUserRef.current) {
        hasUserRef.current = false;
        setUser(null);
        setActiveCompany(null);
        setAvailableCompanies([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Validar sesión una sola vez al arrancar (no en cada cambio de pestaña)
  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  // Redirigir a /login únicamente cuando la verificación haya terminado sin usuario
  useEffect(() => {
    if (!loading && !user && pathname !== "/login") {
      router.replace("/login");
    }
  }, [loading, user, pathname, router]);

  // Escuchar cierres reales de sesión (HTTP 401) desde cualquier llamada API
  useEffect(() => {
    function handleUnauthorized() {
      hasUserRef.current = false;
      setUser(null);
      setActiveCompany(null);
      setAvailableCompanies([]);
      if (pathname !== "/login") {
        router.replace("/login");
      }
    }
    window.addEventListener("agro:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("agro:unauthorized", handleUnauthorized);
  }, [pathname, router]);

  function switchCompany(companyId: number) {
    setStoredAdminCompanyId(companyId);
    window.location.reload();
  }

  async function logout() {
    try {
      await api.authLogout();
    } catch {
      // ignorar
    }
    hasUserRef.current = false;
    setStoredAdminCompanyId(null);
    setUser(null);
    setActiveCompany(null);
    setAvailableCompanies([]);
    router.replace("/login");
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        activeCompany,
        availableCompanies,
        loading,
        refreshAuth,
        switchCompany,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
