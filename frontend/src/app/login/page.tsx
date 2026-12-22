"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Lock, ShieldCheck, UserCheck } from "lucide-react";
import { api, setStoredAdminCompanyId } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";

export default function LoginPage() {
  const router = useRouter();
  const { user, refreshAuth } = useAuth();

  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  // Login form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // First admin setup form
  const [fullName, setFullName] = useState("Virginia");
  const [companyName, setCompanyName] = useState("Explotación Familiar Principal");
  const [companyNif, setCompanyNif] = useState("B00000000");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      router.replace("/");
      return;
    }
    api
      .authStatus()
      .then((res) => setNeedsSetup(res.needs_setup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setCheckingSetup(false));
  }, [user, router]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setStoredAdminCompanyId(null);
      await api.authLogin({ email: email.trim(), password });
      await refreshAuth();
      router.replace("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      setStoredAdminCompanyId(null);
      await api.authSetup({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        company_name: companyName.trim(),
        company_nif: companyNif.trim(),
      });
      await refreshAuth();
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el administrador.");
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingSetup) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF8F5]">
        <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-xl">
        {/* Cabecera viñedo */}
        <div className="bg-[#4A1942] text-white p-6 border-b-4 border-[#F2C94C] space-y-2">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#F2C94C] text-[#381132] font-black text-2xl flex items-center justify-center">
              A
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight">AgroCopiloto</h1>
              <p className="text-xs text-purple-100 font-semibold">
                Acceso privado multi-empresa
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-3.5 text-sm text-stone-900 font-bold flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#4A1942] shrink-0 mt-0.5" />
                <p>
                  Primera puesta en marcha: crea tu cuenta de <strong>Administrador</strong>. Después, solo tú podrás dar de alta empresas y usuarios.
                </p>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Tu nombre completo
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Correo electrónico (usuario)
                </label>
                <input
                  type="email"
                  required
                  placeholder="admin@villartero.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Contraseña (mínimo 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[#EFEAE3]">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Empresa inicial
                  </label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    NIF / CIF inicial
                  </label>
                  <input
                    type="text"
                    required
                    value={companyNif}
                    onChange={(e) => setCompanyNif(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm uppercase"
                  />
                </div>
              </div>

              {error && (
                <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[54px] rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <UserCheck className="w-5 h-5" />
                )}
                Crear administrador y entrar
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-2xl font-black text-stone-950 flex items-center gap-2">
                  <Lock className="w-6 h-6 text-[#4A1942]" />
                  Iniciar sesión
                </h2>
                <p className="text-sm font-semibold text-stone-600">
                  Acceso exclusivo para usuarios registrados. Cada empresa ve únicamente sus propios datos.
                </p>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  placeholder="usuario@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] text-base font-bold focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] text-base font-bold focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              {error && (
                <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[54px] rounded-2xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
              >
                {submitting ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#F2C94C]" />
                ) : (
                  <KeyRound className="w-5 h-5 text-[#F2C94C]" />
                )}
                Entrar en mi explotación
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
