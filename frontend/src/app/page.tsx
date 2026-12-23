"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type { FarmOverviewResponse } from "@/types/agro";
import { formatEuro, formatNumber } from "@/lib/format";

export default function InicioPage() {
  const router = useRouter();
  const { user, activeCompany } = useAuth();
  const [overview, setOverview] = useState<FarmOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [updatingApp, setUpdatingApp] = useState(false);

  // Limpiar parámetro temporal de recarga forzada en la URL tras actualizar
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("_refresh")) {
      params.delete("_refresh");
      const cleanSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, []);

  async function handleHardRefreshApp() {
    if (updatingApp || typeof window === "undefined") return;
    setUpdatingApp(true);
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
    } catch {
      // Continuar con recarga forzada aunque algún navegador restrinja caches
    }
    const url = new URL(window.location.href);
    url.searchParams.set("_refresh", String(Date.now()));
    window.location.replace(url.toString());
  }

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api
      .getOverview()
      .then(setOverview)
      .catch(() => setOverview(null))
      .finally(() => setLoading(false));
  }, [user, activeCompany?.id]);

  function handleAskSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) {
      router.push("/simuladores");
      return;
    }
    router.push(`/simuladores?q=${encodeURIComponent(q)}`);
  }

  const userFirstName = user?.full_name?.trim().split(/\s+/)[0];
  const farmerName = userFirstName || overview?.profile?.farmer_name || "Virginia";
  const ganado = overview ? overview.summary.dinero_limpio_sin_ayudas : 0;
  const totalHa = overview ? overview.summary.superficie_total_ha : 0;
  const firstParcelName = overview?.by_parcel?.[0]?.name;
  const workloadAlert = overview?.workload_alert;
  const topGap = overview?.missing_gaps?.[0];
  const pendingCount = overview?.pending_inbox_count || 0;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Tarjeta principal estilo Besana: saludo + paisaje viñedo + cifra limpia */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-sm">
        <div className="px-5 pt-5 pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-extrabold text-[#4A1942]">AgroCopiloto</p>
            <h2 className="text-3xl sm:text-4xl font-black text-stone-950 tracking-tight">
              Buenos días, {farmerName}
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {pendingCount > 0 && (
              <Link
                href="/buzon"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FEF9E7] border-2 border-[#E5C158] text-[#4A1942] font-extrabold text-sm hover:bg-[#F2C94C]/30"
              >
                <Inbox className="w-4 h-4" />
                {pendingCount} sin confirmar
              </Link>
            )}
            <button
              type="button"
              onClick={handleHardRefreshApp}
              disabled={updatingApp}
              aria-label="Actualizar aplicación a la última versión"
              title="Recargar la última versión de AgroCopiloto"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAF8F5] hover:bg-[#4A1942] hover:text-white border-2 border-[#4A1942]/40 text-[#4A1942] font-extrabold text-xs sm:text-sm cursor-pointer transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${updatingApp ? "animate-spin" : ""}`} />
              <span>{updatingApp ? "Actualizando..." : "Actualizar app"}</span>
            </button>
          </div>
        </div>

        {/* Ilustración limpia de viñedo / tierra / sol */}
        <div className="w-full h-36 sm:h-44 overflow-hidden">
          <svg
            viewBox="0 0 800 220"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
            aria-hidden="true"
          >
            <rect width="800" height="220" fill="#F4DF8D" />
            <circle cx="715" cy="48" r="28" fill="#FFF7D6" />
            <path d="M0 110 Q220 55 440 95 T800 75 L800 220 L0 220 Z" fill="#9A89B8" />
            <path d="M0 120 Q280 95 520 112 T800 105 L800 220 L0 220 Z" fill="#9E6240" />
            {/* Hileras de cepas */}
            <g fill="#4E8A4F">
              {[45, 130, 215, 300, 385, 470, 555, 640, 725].map((cx) => (
                <circle key={`r1-${cx}`} cx={cx} cy={135} r={16} />
              ))}
              {[70, 165, 260, 355, 450, 545, 640, 735].map((cx) => (
                <circle key={`r2-${cx}`} cx={cx} cy={178} r={22} />
              ))}
              {[35, 145, 255, 365, 475, 585, 695].map((cx) => (
                <circle key={`r3-${cx}`} cx={cx} cy={222} r={26} />
              ))}
            </g>
          </svg>
        </div>

        {/* Cifra grande en palabras de la calle */}
        <div className="p-5 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-6 flex items-center gap-3 text-stone-700 font-bold">
              <Loader2 className="w-6 h-6 animate-spin text-[#4A1942]" />
              Cargando tus cuentas...
            </div>
          ) : (
            <>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-base font-bold text-stone-600">
                    Esta campaña llevas ganado
                  </p>
                  <p className="text-4xl sm:text-5xl font-black text-stone-950 mt-1 tracking-tight">
                    {formatEuro(ganado)}
                  </p>
                  <p className="text-sm font-semibold text-stone-600 mt-1">
                    Sin contar ayudas ni impuestos
                    {overview && overview.summary.total_ayudas > 0
                      ? ` (+${formatEuro(overview.summary.total_ayudas)} en ayudas PAC)`
                      : ""}
                  </p>
                </div>
                <span className="text-lg font-extrabold text-stone-700 shrink-0">
                  {formatNumber(totalHa)} ha
                </span>
              </div>

              {/* UN SOLO AVISO PRIORITARIO (Empresa vacía, horas en mes punta o dato que falta) */}
              {overview && overview.by_parcel.length === 0 ? (
                <Link
                  href="/radiografia"
                  className="block bg-[#FEF9E7] hover:bg-[#FDF2C8] border-2 border-[#E5C158] rounded-2xl p-4 sm:p-5 transition-colors"
                >
                  <p className="text-lg font-black text-stone-950">
                    Tu explotación está lista para empezar desde cero
                  </p>
                  <p className="text-base font-semibold text-stone-800 mt-1">
                    Añade tu primera parcela en «Tu explotación» o manda una factura en «Contar». Tus datos están completamente aislados para {activeCompany?.name || "tu empresa"}.
                  </p>
                  <p className="text-base font-black text-[#4A1942] pt-2 inline-flex items-center gap-1">
                    Añadir mi primera parcela <ChevronRight className="w-5 h-5" />
                  </p>
                </Link>
              ) : workloadAlert ? (
                <Link
                  href="/simuladores?tab=mechanize"
                  className="block bg-[#FEF9E7] hover:bg-[#FDF2C8] border-2 border-[#E5C158] rounded-2xl p-4 sm:p-5 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <Clock className="w-6 h-6 text-[#4A1942] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-lg font-black text-stone-950">
                        {workloadAlert.title}
                      </p>
                      <p className="text-base font-semibold text-stone-800 leading-snug">
                        {workloadAlert.message}
                      </p>
                      <p className="text-base font-black text-[#4A1942] pt-1 inline-flex items-center gap-1">
                        Ver opciones <ChevronRight className="w-5 h-5" />
                      </p>
                    </div>
                  </div>
                </Link>
              ) : topGap ? (
                <Link
                  href="/radiografia"
                  className="block bg-[#FEF9E7] hover:bg-[#FDF2C8] border-2 border-[#E5C158] rounded-2xl p-4 sm:p-5 transition-colors"
                >
                  <p className="text-lg font-black text-stone-950">{topGap.title}</p>
                  <p className="text-base font-semibold text-stone-800 mt-1">
                    {topGap.question}
                  </p>
                  <p className="text-base font-black text-[#4A1942] pt-2 inline-flex items-center gap-1">
                    Completar dato <ChevronRight className="w-5 h-5" />
                  </p>
                </Link>
              ) : null}

              {/* Enlaces limpios: Tu explotación | Cuaderno CUE | Estudio cultivos | Tus decisiones | Contar | Precios */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                <Link
                  href="/radiografia"
                  className="min-h-[56px] px-4 rounded-2xl bg-[#FAF8F5] hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] font-extrabold text-sm sm:text-base text-[#4A1942] flex items-center justify-between"
                >
                  <span>Tu explotación</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
                <Link
                  href="/cuaderno"
                  className="min-h-[56px] px-4 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-300 font-extrabold text-sm sm:text-base text-[#1E6B43] flex items-center justify-between"
                >
                  <span>Cuaderno Digital (CUE)</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
                <Link
                  href="/estudios"
                  className="min-h-[56px] px-4 rounded-2xl bg-[#FEF9E7] hover:bg-[#FDF2C8] border-2 border-[#E5C158] font-extrabold text-sm sm:text-base text-[#381132] flex items-center justify-between"
                >
                  <span>Estudio cultivos</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
                <Link
                  href="/simuladores"
                  className="min-h-[56px] px-4 rounded-2xl bg-[#FAF8F5] hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] font-extrabold text-sm sm:text-base text-[#4A1942] flex items-center justify-between"
                >
                  <span>Tus decisiones</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
                <Link
                  href="/buzon"
                  className="min-h-[56px] px-4 rounded-2xl bg-[#FAF8F5] hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] font-extrabold text-sm sm:text-base text-[#4A1942] flex items-center justify-between"
                >
                  <span>Contar gasto / foto</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
                <Link
                  href="/precios"
                  className="min-h-[56px] px-4 rounded-2xl bg-[#FAF8F5] hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] font-extrabold text-sm sm:text-base text-[#4A1942] flex items-center justify-between"
                >
                  <span>Precios agrarios</span>
                  <ChevronRight className="w-5 h-5 shrink-0" />
                </Link>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Barra siempre accesible de pregunta en lenguaje natural */}
      <section className="space-y-2.5">
        <form
          onSubmit={handleAskSubmit}
          className="bg-[#4A1942] rounded-full p-2 pl-5 flex items-center gap-2 shadow-lg border-2 border-[#381132]"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="¿Qué estás pensando hacer?"
            className="flex-1 bg-transparent text-white placeholder:text-purple-200 text-base sm:text-lg font-semibold focus:outline-none min-w-0"
          />
          {question.trim() ? (
            <button
              type="submit"
              className="w-12 h-12 rounded-full bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Preguntar decisión"
            >
              <Send className="w-5 h-5" />
            </button>
          ) : (
            <Link
              href="/buzon"
              className="w-12 h-12 rounded-full bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] flex items-center justify-center shrink-0"
              aria-label="Hablar o subir foto"
              title="Hablar, escribir o mandar foto"
            >
              <Mic className="w-6 h-6" />
            </Link>
          )}
        </form>

        <div className="flex flex-wrap gap-2 justify-center">
          {[
            firstParcelName
              ? `Quiero preparar ${firstParcelName} para recolectarla a máquina. ¿Me compensa?`
              : "Quiero mecanizar la recolección en 4 hectáreas. ¿Me compensa?",
            "¿Me compensa comprar tractor de 65.000 € o seguir alquilando?",
            "¿Merece la pena modernizar el riego con subvención del 40%?",
          ].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => router.push(`/simuladores?q=${encodeURIComponent(prompt)}`)}
              className="text-xs sm:text-sm font-bold px-3.5 py-2 rounded-full bg-white hover:bg-[#FEF9E7] text-stone-800 border border-[#DFD6CC] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#4A1942] shrink-0" />
              {prompt}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
