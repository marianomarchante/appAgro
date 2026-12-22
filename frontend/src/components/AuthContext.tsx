"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, setStoredAdminCompanyId } from "@/lib/api";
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

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const me = await api.authMe();
      setUser(me.user);
      setActiveCompany(me.active_company);
      setAvailableCompanies(me.available_companies || []);
    } catch {
      setUser(null);
      setActiveCompany(null);
      setAvailableCompanies([]);
      if (pathname !== "/login") {
        router.replace("/login");
      }
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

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
