"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  Compass,
  Home,
  Loader2,
  LogOut,
  MessageSquarePlus,
  Shield,
  Sprout,
  TrendingUp,
  Volume2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import {
  SectionAudioHelpBar,
  type SectionAudioHelpHandle,
  getHelpSectionForPath,
} from "@/components/SectionAudioHelp";
import type { HealthResponse } from "@/types/agro";

const NAV_ITEMS = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/buzon", label: "Contar", icon: MessageSquarePlus },
  { href: "/radiografia", label: "Explotación", icon: BarChart3 },
  { href: "/planing", label: "Planing", icon: CalendarDays },
  { href: "/cuaderno", label: "Cuaderno", icon: BookOpen },
  { href: "/estudios", label: "Cultivos", icon: Sprout },
  { href: "/simuladores", label: "Decisiones", icon: Compass },
  { href: "/precios", label: "Precios", icon: TrendingUp },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, activeCompany, availableCompanies, loading, switchCompany, logout } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpPlaying, setHelpPlaying] = useState(false);
  const helpAudioRef = useRef<SectionAudioHelpHandle | null>(null);

  useEffect(() => {
    helpAudioRef.current?.stop();
    setHelpOpen(false);
    setHelpPlaying(false);
  }, [pathname]);

  function handleToggleHelp() {
    if (helpOpen) {
      helpAudioRef.current?.stop();
      setHelpOpen(false);
    } else {
      setHelpOpen(true);
      helpAudioRef.current?.playNow();
    }
  }

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  // Pantalla de login sin cabecera ni barra inferior
  if (pathname === "/login") {
    return <>{children}</>;
  }

  // Protección estricta: nunca renderizar contenido privado si no hay sesión validada
  if (loading || !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#FAF8F5] text-stone-800">
        <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
        <p className="font-extrabold text-base">Comprobando tu acceso...</p>
      </div>
    );
  }

  const currentHelp = getHelpSectionForPath(pathname);
  const canSeeCropStudies = Boolean(activeCompany?.enable_crop_studies);
  const canSeeDecisions = Boolean(activeCompany?.enable_decisions);
  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.href === "/estudios") return canSeeCropStudies;
    if (item.href === "/simuladores") return canSeeDecisions;
    return true;
  });
  const isRouteDisabled =
    (pathname === "/estudios" && !canSeeCropStudies) ||
    (pathname === "/simuladores" && !canSeeDecisions);
  const disabledSectionLabel = pathname === "/estudios" ? "Cultivos" : "Decisiones";

  return (
    <div className="min-h-screen flex flex-col pb-24 md:pb-10">
      {/* Cabecera Viñedo/Uva de alto contraste */}
      <header className="sticky top-0 z-30 bg-[#4A1942] text-white border-b-4 border-[#F2C94C] shadow-md no-print">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 focus:outline-none">
            <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#4A1942] flex items-center justify-center font-black text-xl shadow-sm shrink-0">
              A
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-tight">
                AgroCopiloto
              </h1>
              <p className="text-[11px] text-purple-100 font-semibold flex items-center gap-1">
                <Building2 className="w-3 h-3 text-[#F2C94C]" />
                {activeCompany ? `${activeCompany.name} (${activeCompany.nif})` : "Sin empresa"}
              </p>
            </div>
          </Link>

          {/* Navegación escritorio */}
          <nav className="hidden lg:flex items-center gap-1.5" aria-label="Principal">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-extrabold text-sm transition-colors border-2 ${
                    active
                      ? "bg-[#F2C94C] text-[#381132] border-[#F2C94C]"
                      : "bg-[#381132] text-white border-[#672B5E] hover:bg-[#5E2355]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            {user.role === "admin" && (
              <Link
                href="/admin"
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-extrabold text-sm transition-colors border-2 ${
                  pathname === "/admin"
                    ? "bg-[#F2C94C] text-[#381132] border-[#F2C94C]"
                    : "bg-[#381132] text-[#F2C94C] border-[#F2C94C]/50 hover:bg-[#5E2355]"
                }`}
              >
                <Shield className="w-4 h-4" />
                <span>Admin</span>
              </Link>
            )}
          </nav>

          {/* Selector de empresa (solo admin) + Usuario + Salir */}
          <div className="flex items-center gap-2">
            {user.role === "admin" && availableCompanies.length > 1 && (
              <select
                aria-label="Cambiar empresa activa"
                value={activeCompany?.id || ""}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val) switchCompany(val);
                }}
                className="hidden sm:block max-w-[190px] bg-[#381132] text-white border border-[#F2C94C]/60 rounded-xl px-2.5 py-1.5 text-xs font-bold focus:outline-none"
              >
                {availableCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.nif})
                  </option>
                ))}
              </select>
            )}

            {user.role === "admin" && (
              <Link
                href="/admin"
                className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F2C94C] text-[#381132] text-xs font-black"
              >
                <Shield className="w-3.5 h-3.5" />
                Admin
              </Link>
            )}

            <span
              className="hidden xl:inline text-xs font-bold text-purple-100"
              title={health?.gemini_configured ? "Gemini activo" : ""}
            >
              {user.full_name}
            </span>

            <button
              type="button"
              onClick={handleToggleHelp}
              aria-label={`Escuchar ayuda de ${currentHelp.title}`}
              title={`Ayuda por audio: ${currentHelp.title}`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 text-xs font-black cursor-pointer transition-colors ${
                helpOpen
                  ? "bg-[#F2C94C] text-[#381132] border-[#F2C94C]"
                  : "bg-[#381132] hover:bg-[#5E2355] text-[#F2C94C] border-[#F2C94C]/60"
              }`}
            >
              <Volume2 className={`w-4 h-4 ${helpPlaying ? "animate-pulse" : ""}`} />
              <span>{helpPlaying ? "Escuchando" : "Ayuda"}</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#381132] hover:bg-red-900 border border-purple-400/30 text-white text-xs font-extrabold cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="w-3.5 h-3.5" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <SectionAudioHelpBar
        ref={helpAudioRef}
        pathname={pathname}
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        onPlayingChange={setHelpPlaying}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        {isRouteDisabled ? (
          <div className="max-w-xl mx-auto mt-8 bg-white border-2 border-[#DFD6CC] rounded-3xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <h2 className="text-2xl font-black text-stone-950">
              Sección «{disabledSectionLabel}» no habilitada
            </h2>
            <p className="text-sm sm:text-base font-semibold text-stone-700">
              Esta opción avanzada está oculta por defecto para mantener la aplicación sencilla.
              Únicamente un administrador puede habilitarla en la configuración de la empresa.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Link
                href="/"
                className="min-h-[46px] px-5 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center gap-2"
              >
                <Home className="w-4 h-4 text-[#F2C94C]" />
                Volver a Inicio
              </Link>
              {user.role === "admin" && (
                <Link
                  href="/admin"
                  className="min-h-[46px] px-5 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-sm inline-flex items-center gap-2"
                >
                  <Shield className="w-4 h-4" />
                  Habilitar en Administración
                </Link>
              )}
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Navegación móvil inferior */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t-2 border-[#DFD6CC] shadow-[0_-4px_12px_rgba(0,0,0,0.08)] no-print"
      >
        <div className="flex overflow-x-auto gap-1 p-1.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex-1 min-w-[60px] flex flex-col items-center justify-center py-2 px-1 rounded-xl font-extrabold text-[11px] transition-colors ${
                  active
                    ? "bg-[#4A1942] text-white shadow-sm"
                    : "text-stone-800 hover:bg-[#F3EFEA]"
                }`}
              >
                <Icon className="w-5 h-5 mb-1" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
