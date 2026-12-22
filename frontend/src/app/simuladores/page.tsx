"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Droplets,
  FileText,
  Loader2,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Tractor,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type {
  BaseSimulationResult,
  DecisionParseResponse,
  FarmOverviewResponse,
  SimulationExplainResponse,
} from "@/types/agro";
import { formatEuro } from "@/lib/format";
import { AdvisorVerdictBox } from "@/components/AdvisorVerdictBox";
import { DecisionSummarySheet } from "@/components/DecisionSummarySheet";

type TabId = "mechanize" | "machinery" | "irrigation" | "crop";
type ViewMode = "answer" | "options" | "accounts";

function SliderField({
  label,
  value,
  min,
  max,
  step,
  suffix = "",
  allowDontKnow,
  onDontKnow,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  allowDontKnow?: boolean;
  onDontKnow?: () => void;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-sm font-extrabold text-stone-900">{label}</label>
        <div className="flex items-center gap-1.5">
          {allowDontKnow && onDontKnow && (
            <button
              type="button"
              onClick={onDontKnow}
              className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#F3EFEA] hover:bg-[#FEF9E7] text-[#4A1942] border border-[#DFD6CC] cursor-pointer"
            >
              No lo sé
            </button>
          )}
          <input
            type="number"
            value={value}
            step={step}
            min={min}
            max={max * 4}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) onChange(v);
            }}
            className="w-28 text-right px-2.5 py-1.5 rounded-lg border-2 border-[#DFD6CC] font-black text-stone-950 text-base focus:border-[#4A1942] focus:outline-none"
          />
          {suffix && <span className="text-sm font-extrabold text-stone-700">{suffix}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

function badgeColors(status: "si" | "justo" | "puede" | "no") {
  if (status === "si") return "bg-emerald-100 text-[#1E6B43] border-emerald-300";
  if (status === "no") return "bg-red-100 text-[#B91C1C] border-red-300";
  return "bg-[#FEF9E7] text-amber-950 border-[#E5C158]";
}

function SimuladoresContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";
  const initialTab = (searchParams.get("tab") as TabId | null) || "mechanize";
  const initialDropParam = Number(searchParams.get("drop") || "0");

  const [tab, setTab] = useState<TabId>(
    ["mechanize", "machinery", "irrigation", "crop"].includes(initialTab)
      ? initialTab
      : "mechanize"
  );
  const [viewMode, setViewMode] = useState<ViewMode>("answer");
  const [overview, setOverview] = useState<FarmOverviewResponse | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Entrada conversacional "Tu nueva decisión"
  const [freeQuestion, setFreeQuestion] = useState(initialQuery);
  const [parsing, setParsing] = useState(false);
  const [parsedDecision, setParsedDecision] = useState<DecisionParseResponse | null>(null);

  // Inputs 1: Mecanizar vendimia / recolección
  const [mechInputs, setMechInputs] = useState({
    nombre_parcela: "Mi parcela",
    hectareas: 4,
    coste_obra_inversion: 36000,
    ahorros_que_pone: 12000,
    anos_financiacion: 10,
    interes_anual_pct: 4.5,
    coste_actual_recoleccion_anual: 4480,
    coste_maquina_anual: 1600,
    coste_cuadrilla_completa_anual: 5880,
    horas_mes_punta_actual: 90,
    horas_mes_punta_cuadrilla: 40,
    horas_mes_punta_maquina: 30,
    horas_libres_mes: 60,
    mes_punta: "Septiembre",
    horizonte_anos: 10,
    caida_mal_ano_pct:
      initialDropParam >= 10 && initialDropParam <= 60 ? initialDropParam : 30,
    ingreso_parcela_anual: 11200,
  });

  // Inputs 2: Maquinaria vs Alquiler
  const [machInputs, setMachInputs] = useState({
    precio_maquina: 65000,
    entrada: 12000,
    anos_financiacion: 6,
    interes_anual_pct: 4.5,
    hectareas_actuales: 12,
    coste_alquiler_por_ha: 110,
    mantenimiento_seguro_anual: 1400,
    gasoil_propio_por_ha: 18,
    horas_por_hectarea: 2.0,
    vida_util_anos: 10,
  });

  // Inputs 3: Riego / Mejora
  const [irrInputs, setIrrInputs] = useState({
    coste_instalacion: 36000,
    subvencion_pct: 40,
    ahorro_anual_agua_luz: 1900,
    aumento_cosecha_anual_eur: 4200,
    coste_mantenimiento_anual: 450,
    horizonte_anos: 15,
    hectareas_afectadas: 12,
  });

  // Inputs 4: Cambio de cultivo / Ampliación
  const [cropInputs, setCropInputs] = useState({
    modo: "cambio_cultivo" as "cambio_cultivo" | "ampliacion",
    nombre_cultivo_actual: "Cultivo actual",
    hectareas_actuales: 12,
    ingreso_actual_por_ha: 2500,
    coste_actual_por_ha: 1400,
    nombre_cultivo_nuevo: "Almendro en goteo",
    hectareas_objetivo: 4,
    ingreso_nuevo_por_ha: 3100,
    coste_nuevo_por_ha: 1250,
    coste_implantacion_por_ha: 4200,
    anos_sin_produccion: 3,
    horizonte_anos: 12,
  });

  const [activeResult, setActiveResult] = useState<BaseSimulationResult | null>(null);
  const [calcLoading, setCalcLoading] = useState(false);

  // Explicación Gemini 2.5 Pro
  const [explaining, setExplaining] = useState(false);
  const [explanation, setExplanation] = useState<SimulationExplainResponse | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);

  // Cargar perfil + parcelas reales
  useEffect(() => {
    api
      .getOverview()
      .then((ov) => {
        setOverview(ov);
        const firstParcel = ov.by_parcel?.[0];
        setMechInputs((prev) => ({
          ...prev,
          nombre_parcela: firstParcel ? firstParcel.name : "Mi parcela",
          hectareas: firstParcel ? firstParcel.hectares : prev.hectareas,
          horas_libres_mes: ov.profile.free_hours_per_month,
          mes_punta: ov.profile.peak_month,
        }));
        if (ov.summary.superficie_total_ha > 0) {
          setMachInputs((prev) => ({
            ...prev,
            hectareas_actuales: Math.round(ov.summary.superficie_total_ha),
          }));
        }
        if (ov.by_parcel.length > 0) {
          const first = ov.by_parcel[0];
          setCropInputs((prev) => ({
            ...prev,
            nombre_cultivo_actual: first.crop_type || first.name,
            hectareas_actuales: first.hectares,
            ingreso_actual_por_ha: Math.round(first.ingreso_por_ha),
            coste_actual_por_ha: Math.round(first.coste_por_ha),
            hectareas_objetivo: Math.min(first.hectares, 4),
          }));
        }
      })
      .catch(() => {});
  }, []);

  // Si venimos de Inicio con ?q=..., analizar la frase automáticamente
  useEffect(() => {
    if (initialQuery.trim().length >= 4) {
      runParseDecision(initialQuery.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  async function runParseDecision(q: string) {
    setParsing(true);
    setExplanation(null);
    try {
      const parsed = await api.parseDecision(q);
      setParsedDecision(parsed);

      if (parsed.simulator_type === "mechanize_harvest") {
        setTab("mechanize");
        setMechInputs((prev) => ({
          ...prev,
          nombre_parcela: parsed.matched_parcel_name || prev.nombre_parcela,
          hectareas: parsed.matched_hectares || prev.hectareas,
          coste_obra_inversion: parsed.budget_eur || prev.coste_obra_inversion,
          ahorros_que_pone: parsed.savings_to_use_eur || prev.ahorros_que_pone,
        }));
      } else if (parsed.simulator_type === "machinery_vs_rent") {
        setTab("machinery");
        setMachInputs((prev) => ({
          ...prev,
          precio_maquina: parsed.budget_eur || prev.precio_maquina,
          entrada: parsed.savings_to_use_eur || prev.entrada,
        }));
      } else if (parsed.simulator_type === "irrigation_investment") {
        setTab("irrigation");
        setIrrInputs((prev) => ({
          ...prev,
          coste_instalacion: parsed.budget_eur || prev.coste_instalacion,
          hectareas_afectadas: parsed.matched_hectares || prev.hectareas_afectadas,
        }));
      } else {
        setTab("crop");
      }
    } finally {
      setParsing(false);
    }
  }

  // Recalcular en el motor determinista Python al cambiar de pestaña o parámetros
  useEffect(() => {
    const id = setTimeout(async () => {
      setCalcLoading(true);
      try {
        let res: BaseSimulationResult;
        if (tab === "mechanize") {
          res = await api.simulateMechanize(mechInputs);
        } else if (tab === "machinery") {
          res = await api.simulateMachinery(machInputs);
        } else if (tab === "irrigation") {
          res = await api.simulateIrrigation(irrInputs);
        } else {
          res = await api.simulateCropChange(cropInputs);
        }
        setActiveResult(res);
      } catch {
        // mantener último resultado válido
      } finally {
        setCalcLoading(false);
      }
    }, 180);
    return () => clearTimeout(id);
  }, [tab, mechInputs, machInputs, irrInputs, cropInputs]);

  function switchTab(next: TabId) {
    setTab(next);
    setViewMode("answer");
    setExplanation(null);
    setExplainError(null);
  }

  async function handleExplain() {
    if (!activeResult) return;
    setExplaining(true);
    setExplainError(null);
    setExplanation(null);
    try {
      const inputs =
        tab === "mechanize"
          ? mechInputs
          : tab === "machinery"
          ? machInputs
          : tab === "irrigation"
          ? irrInputs
          : cropInputs;
      const res = await api.explainSimulation({
        simulator_type: activeResult.simulator,
        inputs,
        results: activeResult,
      });
      setExplanation(res);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : "No se pudo generar la explicación."
      );
    } finally {
      setExplaining(false);
    }
  }

  const knownCount = parsedDecision?.known_count ?? 8;
  const farmerName =
    user?.full_name?.trim().split(/\s+/)[0] || overview?.profile?.farmer_name || "Usuario";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Cabecera */}
      <div className="space-y-1 no-print">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm font-extrabold text-[#4A1942] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Inicio
        </Link>
        <h2 className="text-3xl font-black text-stone-950">Tus decisiones</h2>
        <p className="text-base text-stone-700 font-semibold">
          Pregunta con tus palabras o elige una decisión. Siempre respondemos las mismas 5 preguntas claras (dinero, riesgo y horas).
        </p>
      </div>

      {/* ENTRADA CONVERSACIONAL: "Tu nueva decisión" + indicador "X de 9" */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-4 sm:p-5 space-y-4 shadow-sm no-print">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (freeQuestion.trim().length >= 4) runParseDecision(freeQuestion.trim());
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={freeQuestion}
            onChange={(e) => setFreeQuestion(e.target.value)}
            placeholder="Ej: Quiero mecanizar la recolección en mi cultivo. ¿Me compensa?"
            className="flex-1 min-h-[52px] px-4 rounded-2xl border-2 border-[#DFD6CC] text-base font-bold text-stone-950 focus:border-[#4A1942] focus:outline-none"
          />
          <button
            type="submit"
            disabled={parsing || freeQuestion.trim().length < 4}
            className="min-h-[52px] px-5 rounded-2xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-base inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {parsing ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            Analizar duda
          </button>
        </form>

        {parsedDecision && (
          <div className="bg-[#F3EFEA] rounded-2xl p-4 space-y-3">
            <p className="text-base font-bold text-stone-900">{parsedDecision.reply_intro}</p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-extrabold text-stone-800">
                <span>Lo que sé para contestarte</span>
                <span>{knownCount} de 9</span>
              </div>
              <div className="grid grid-cols-9 gap-1">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className={`h-2 rounded-full ${
                      idx < knownCount ? "bg-[#4A1942]" : "bg-[#DFD6CC]"
                    }`}
                  />
                ))}
              </div>
              <p className="text-xs font-semibold text-stone-600">
                {parsedDecision.missing_summary}
              </p>
            </div>
          </div>
        )}

        {/* Selector de los 4 escenarios */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => switchTab("mechanize")}
            className={`min-h-[54px] px-3 py-2.5 rounded-2xl border-2 font-extrabold text-sm flex items-center gap-2 cursor-pointer ${
              tab === "mechanize"
                ? "bg-[#4A1942] text-white border-[#4A1942]"
                : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC] hover:bg-[#F3EFEA]"
            }`}
          >
            <Wrench className="w-5 h-5 shrink-0" />
            <span className="text-left">Mecanizar recolección</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("machinery")}
            className={`min-h-[54px] px-3 py-2.5 rounded-2xl border-2 font-extrabold text-sm flex items-center gap-2 cursor-pointer ${
              tab === "machinery"
                ? "bg-[#4A1942] text-white border-[#4A1942]"
                : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC] hover:bg-[#F3EFEA]"
            }`}
          >
            <Tractor className="w-5 h-5 shrink-0" />
            <span className="text-left">Comprar vs. Alquilar</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("irrigation")}
            className={`min-h-[54px] px-3 py-2.5 rounded-2xl border-2 font-extrabold text-sm flex items-center gap-2 cursor-pointer ${
              tab === "irrigation"
                ? "bg-[#4A1942] text-white border-[#4A1942]"
                : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC] hover:bg-[#F3EFEA]"
            }`}
          >
            <Droplets className="w-5 h-5 shrink-0" />
            <span className="text-left">Riego / Mejora</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("crop")}
            className={`min-h-[54px] px-3 py-2.5 rounded-2xl border-2 font-extrabold text-sm flex items-center gap-2 cursor-pointer ${
              tab === "crop"
                ? "bg-[#4A1942] text-white border-[#4A1942]"
                : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC] hover:bg-[#F3EFEA]"
            }`}
          >
            <Sprout className="w-5 h-5 shrink-0" />
            <span className="text-left">Cambio cultivo / Ampliar</span>
          </button>
        </div>
      </section>

      {/* Selector de subvista: Una idea clara por pantalla */}
      <div className="flex flex-wrap gap-2 no-print">
        <button
          type="button"
          onClick={() => setViewMode("answer")}
          className={`min-h-[46px] px-4 rounded-full font-extrabold text-sm border-2 cursor-pointer ${
            viewMode === "answer"
              ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
              : "bg-white text-stone-800 border-[#DFD6CC]"
          }`}
        >
          1. La respuesta (5 preguntas)
        </button>
        <button
          type="button"
          onClick={() => setViewMode("options")}
          className={`min-h-[46px] px-4 rounded-full font-extrabold text-sm border-2 cursor-pointer ${
            viewMode === "options"
              ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
              : "bg-white text-stone-800 border-[#DFD6CC]"
          }`}
        >
          2. Tus tres opciones (Dinero y Horas)
        </button>
        <button
          type="button"
          onClick={() => setViewMode("accounts")}
          className={`min-h-[46px] px-4 rounded-full font-extrabold text-sm border-2 inline-flex items-center gap-1.5 cursor-pointer ${
            viewMode === "accounts"
              ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
              : "bg-white text-stone-800 border-[#DFD6CC]"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          3. Cambiar cifras / Ver las cuentas
        </button>
      </div>

      {/* ==================================================================== */}
      {/* VISTA 1: LA RESPUESTA FIJA DE LAS 5 PREGUNTAS */}
      {/* ==================================================================== */}
      {activeResult && viewMode === "answer" && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-7 space-y-5 shadow-sm no-print">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-bold text-stone-600">{activeResult.subtitle}</p>
              {calcLoading && <Loader2 className="w-4 h-4 animate-spin text-[#4A1942]" />}
            </div>
            <h3 className="text-2xl sm:text-3xl font-black text-stone-950 leading-tight">
              {activeResult.headline}
            </h3>
          </div>

          {/* LAS 5 PREGUNTAS FIJAS */}
          <div className="divide-y divide-[#EFEAE3] border-t border-b border-[#EFEAE3]">
            {activeResult.five_questions.map((item) => (
              <div key={item.key} className="py-4 space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-lg font-black text-stone-950">{item.question}</span>
                  <span
                    className={`px-3 py-1 rounded-full text-sm font-black border shrink-0 ${badgeColors(
                      item.status
                    )}`}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="text-base font-semibold text-stone-700">{item.detail}</p>
              </div>
            ))}
          </div>

          {/* Lo que más cambia la respuesta */}
          <div className="bg-[#F3EFEA] border border-[#DFD6CC] rounded-2xl p-4 space-y-1">
            <p className="text-base font-black text-stone-950">Lo que más cambia la respuesta</p>
            <p className="text-sm sm:text-base font-semibold text-stone-800">
              {activeResult.sensitivity_note}
            </p>
          </div>

          {/* Botones de avance */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => setViewMode("options")}
              className="w-full min-h-[58px] rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-lg cursor-pointer shadow-sm"
            >
              Comparar opciones (Dinero y Horas)
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setViewMode("accounts")}
                className="text-sm font-extrabold text-[#4A1942] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Es una estimación. Ver las cuentas y ajustar cifras
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="text-sm font-extrabold text-stone-800 hover:text-[#4A1942] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Guardar resumen para enseñarlo
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* VISTA 2: TUS TRES OPCIONES (DINERO + HORAS LADO A LADO) */}
      {/* ==================================================================== */}
      {activeResult && viewMode === "options" && (
        <section className="space-y-4 no-print">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-2xl font-black text-stone-950">Tus tres opciones</h3>
              <p className="text-sm sm:text-base font-semibold text-stone-600">
                Dinero y horas comparados juntos. El agricultor decide; aquí ves las consecuencias.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {activeResult.three_options.map((opt) => {
              const maxMoney = Math.max(
                1,
                ...activeResult.three_options.map((o) => Math.abs(o.money_value))
              );
              const moneyPct = Math.max(
                8,
                Math.round((Math.abs(opt.money_value) / maxMoney) * 100)
              );
              const maxHrs = Math.max(
                1,
                opt.hours_limit * 1.4,
                ...activeResult.three_options.map((o) => o.hours_value)
              );
              const hrsPct = Math.max(10, Math.round((opt.hours_value / maxHrs) * 100));
              const isTryable = opt.badge === "Se puede probar";

              return (
                <div
                  key={opt.id}
                  className={`bg-white rounded-3xl p-5 flex flex-col justify-between gap-4 shadow-sm ${
                    isTryable
                      ? "border-[3px] border-[#4A1942]"
                      : "border-2 border-[#DFD6CC]"
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xl font-black text-stone-950">{opt.title}</h4>
                      {opt.badge && (
                        <span
                          className={`text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                            isTryable
                              ? "bg-emerald-100 text-[#1E6B43]"
                              : "bg-[#F3EFEA] text-[#4A1942]"
                          }`}
                        >
                          {opt.badge}
                        </span>
                      )}
                    </div>

                    {/* Barra de dinero */}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-semibold text-stone-600">{opt.money_label}</span>
                        <span className="font-black text-stone-950 text-base">
                          {formatEuro(opt.money_value)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#F3EFEA] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#4A1942] rounded-full"
                          style={{ width: `${moneyPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Barra de horas */}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="font-semibold text-stone-600 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {opt.hours_label}
                        </span>
                        <span
                          className={`font-black text-base ${
                            opt.hours_over ? "text-[#B91C1C]" : "text-[#1E6B43]"
                          }`}
                        >
                          {Math.round(opt.hours_value)}{" "}
                          {opt.hours_label.toLowerCase().includes("superficie") ||
                          opt.hours_label.toLowerCase().includes("hect")
                            ? "ha"
                            : "h"}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#F3EFEA] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            opt.hours_over ? "bg-[#B91C1C]" : "bg-[#1E6B43]"
                          }`}
                          style={{ width: `${hrsPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-sm font-semibold text-stone-700 pt-2 border-t border-[#EFEAE3]">
                    {opt.note}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="flex-1 min-h-[58px] px-6 rounded-2xl bg-white hover:bg-[#F3EFEA] text-[#4A1942] border-2 border-[#4A1942] font-black text-lg inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <FileText className="w-6 h-6" />
              Guardar resumen para enseñarlo (Hoja A4)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("accounts")}
              className="min-h-[58px] px-5 rounded-2xl bg-[#FAF8F5] hover:bg-[#F3EFEA] text-stone-800 border-2 border-[#DFD6CC] font-extrabold text-base cursor-pointer"
            >
              Ajustar cifras
            </button>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* VISTA 3: AJUSTAR CIFRAS / VER LAS CUENTAS (SLIDERS + "NO LO SÉ") */}
      {/* ==================================================================== */}
      {viewMode === "accounts" && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm no-print">
          <div className="flex items-center justify-between gap-2 border-b border-[#EFEAE3] pb-3">
            <div>
              <h3 className="text-xl font-black text-stone-950">Ajusta las cifras de tu caso</h3>
              <p className="text-sm font-semibold text-stone-600">
                Si no sabes un dato exacto, pulsa «No lo sé» para usar un valor orientativo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewMode("answer")}
              className="min-h-[44px] px-4 rounded-xl bg-[#F2C94C] text-[#381132] font-black text-sm cursor-pointer shrink-0"
            >
              Ver la respuesta
            </button>
          </div>

          {tab === "mechanize" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <SliderField
                label="Coste de la obra / preparación"
                value={mechInputs.coste_obra_inversion}
                min={5000}
                max={120000}
                step={1000}
                suffix="€"
                allowDontKnow
                onDontKnow={() => setMechInputs({ ...mechInputs, coste_obra_inversion: 36000 })}
                onChange={(v) => setMechInputs({ ...mechInputs, coste_obra_inversion: v })}
              />
              <SliderField
                label="Ahorros que pones de entrada"
                value={mechInputs.ahorros_que_pone}
                min={0}
                max={mechInputs.coste_obra_inversion}
                step={1000}
                suffix="€"
                allowDontKnow
                onDontKnow={() =>
                  setMechInputs({
                    ...mechInputs,
                    ahorros_que_pone: Math.round(mechInputs.coste_obra_inversion / 3),
                  })
                }
                onChange={(v) => setMechInputs({ ...mechInputs, ahorros_que_pone: v })}
              />
              <SliderField
                label="Años del préstamo"
                value={mechInputs.anos_financiacion}
                min={1}
                max={15}
                step={1}
                suffix="años"
                onChange={(v) => setMechInputs({ ...mechInputs, anos_financiacion: v })}
              />
              <SliderField
                label="Interés del préstamo"
                value={mechInputs.interes_anual_pct}
                min={0}
                max={10}
                step={0.25}
                suffix="%"
                onChange={(v) => setMechInputs({ ...mechInputs, interes_anual_pct: v })}
              />
              <SliderField
                label="Lo que te cuesta hoy recolectar al año"
                value={mechInputs.coste_actual_recoleccion_anual}
                min={500}
                max={25000}
                step={100}
                suffix="€/año"
                onChange={(v) => setMechInputs({ ...mechInputs, coste_actual_recoleccion_anual: v })}
              />
              <SliderField
                label="Lo que te costaría la máquina al año"
                value={mechInputs.coste_maquina_anual}
                min={200}
                max={15000}
                step={100}
                suffix="€/año"
                onChange={(v) => setMechInputs({ ...mechInputs, coste_maquina_anual: v })}
              />
              <SliderField
                label="Coste opción cuadrilla completa (sin obra)"
                value={mechInputs.coste_cuadrilla_completa_anual}
                min={500}
                max={30000}
                step={100}
                suffix="€/año"
                onChange={(v) => setMechInputs({ ...mechInputs, coste_cuadrilla_completa_anual: v })}
              />
              <SliderField
                label={`Tus horas hoy en ${mechInputs.mes_punta}`}
                value={mechInputs.horas_mes_punta_actual}
                min={10}
                max={200}
                step={5}
                suffix="h"
                onChange={(v) => setMechInputs({ ...mechInputs, horas_mes_punta_actual: v })}
              />
              <SliderField
                label={`Tus horas con máquina en ${mechInputs.mes_punta}`}
                value={mechInputs.horas_mes_punta_maquina}
                min={5}
                max={150}
                step={5}
                suffix="h"
                onChange={(v) => setMechInputs({ ...mechInputs, horas_mes_punta_maquina: v })}
              />
              <SliderField
                label="Caída de cosecha/precio en un mal año"
                value={mechInputs.caida_mal_ano_pct}
                min={10}
                max={60}
                step={5}
                suffix="%"
                onChange={(v) => setMechInputs({ ...mechInputs, caida_mal_ano_pct: v })}
              />
            </div>
          )}

          {tab === "machinery" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <SliderField
                label="Precio de la máquina"
                value={machInputs.precio_maquina}
                min={5000}
                max={200000}
                step={1000}
                suffix="€"
                onChange={(v) => setMachInputs({ ...machInputs, precio_maquina: v })}
              />
              <SliderField
                label="Entrada que pagas al contado"
                value={machInputs.entrada}
                min={0}
                max={machInputs.precio_maquina}
                step={500}
                suffix="€"
                onChange={(v) => setMachInputs({ ...machInputs, entrada: v })}
              />
              <SliderField
                label="Años financiación"
                value={machInputs.anos_financiacion}
                min={1}
                max={12}
                step={1}
                suffix="años"
                onChange={(v) => setMachInputs({ ...machInputs, anos_financiacion: v })}
              />
              <SliderField
                label="Interés anual"
                value={machInputs.interes_anual_pct}
                min={0}
                max={12}
                step={0.25}
                suffix="%"
                onChange={(v) => setMachInputs({ ...machInputs, interes_anual_pct: v })}
              />
              <SliderField
                label="Hectáreas trabajadas al año"
                value={machInputs.hectareas_actuales}
                min={1}
                max={300}
                step={1}
                suffix="ha"
                onChange={(v) => setMachInputs({ ...machInputs, hectareas_actuales: v })}
              />
              <SliderField
                label="Coste alquiler externo por ha"
                value={machInputs.coste_alquiler_por_ha}
                min={20}
                max={400}
                step={5}
                suffix="€/ha"
                onChange={(v) => setMachInputs({ ...machInputs, coste_alquiler_por_ha: v })}
              />
              <SliderField
                label="Seguro y mantenimiento anual"
                value={machInputs.mantenimiento_seguro_anual}
                min={0}
                max={8000}
                step={100}
                suffix="€/año"
                onChange={(v) => setMachInputs({ ...machInputs, mantenimiento_seguro_anual: v })}
              />
              <SliderField
                label="Tu gasoil por ha"
                value={machInputs.gasoil_propio_por_ha}
                min={0}
                max={100}
                step={2}
                suffix="€/ha"
                onChange={(v) => setMachInputs({ ...machInputs, gasoil_propio_por_ha: v })}
              />
            </div>
          )}

          {tab === "irrigation" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <SliderField
                label="Coste total de la instalación"
                value={irrInputs.coste_instalacion}
                min={3000}
                max={200000}
                step={1000}
                suffix="€"
                onChange={(v) => setIrrInputs({ ...irrInputs, coste_instalacion: v })}
              />
              <SliderField
                label="Subvención esperada"
                value={irrInputs.subvencion_pct}
                min={0}
                max={80}
                step={5}
                suffix="%"
                allowDontKnow
                onDontKnow={() => setIrrInputs({ ...irrInputs, subvencion_pct: 0 })}
                onChange={(v) => setIrrInputs({ ...irrInputs, subvencion_pct: v })}
              />
              <SliderField
                label="Ahorro anual en agua y luz"
                value={irrInputs.ahorro_anual_agua_luz}
                min={0}
                max={20000}
                step={100}
                suffix="€/año"
                onChange={(v) => setIrrInputs({ ...irrInputs, ahorro_anual_agua_luz: v })}
              />
              <SliderField
                label="Aumento esperado de cosecha"
                value={irrInputs.aumento_cosecha_anual_eur}
                min={0}
                max={40000}
                step={200}
                suffix="€/año"
                onChange={(v) => setIrrInputs({ ...irrInputs, aumento_cosecha_anual_eur: v })}
              />
              <SliderField
                label="Mantenimiento extra anual"
                value={irrInputs.coste_mantenimiento_anual}
                min={0}
                max={5000}
                step={50}
                suffix="€/año"
                onChange={(v) => setIrrInputs({ ...irrInputs, coste_mantenimiento_anual: v })}
              />
              <SliderField
                label="Hectáreas beneficiadas"
                value={irrInputs.hectareas_afectadas}
                min={1}
                max={150}
                step={1}
                suffix="ha"
                onChange={(v) => setIrrInputs({ ...irrInputs, hectareas_afectadas: v })}
              />
            </div>
          )}

          {tab === "crop" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCropInputs({ ...cropInputs, modo: "cambio_cultivo" })}
                  className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
                    cropInputs.modo === "cambio_cultivo"
                      ? "bg-[#4A1942] text-white border-[#4A1942]"
                      : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                  }`}
                >
                  Cambiar cultivo
                </button>
                <button
                  type="button"
                  onClick={() => setCropInputs({ ...cropInputs, modo: "ampliacion" })}
                  className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
                    cropInputs.modo === "ampliacion"
                      ? "bg-[#4A1942] text-white border-[#4A1942]"
                      : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                  }`}
                >
                  Ampliar hectáreas
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <SliderField
                  label="Hectáreas a cambiar / ampliar"
                  value={cropInputs.hectareas_objetivo}
                  min={1}
                  max={100}
                  step={1}
                  suffix="ha"
                  onChange={(v) => setCropInputs({ ...cropInputs, hectareas_objetivo: v })}
                />
                <SliderField
                  label="Inversión inicial por hectárea"
                  value={cropInputs.coste_implantacion_por_ha}
                  min={0}
                  max={15000}
                  step={200}
                  suffix="€/ha"
                  onChange={(v) => setCropInputs({ ...cropInputs, coste_implantacion_por_ha: v })}
                />
                <SliderField
                  label="Ingreso esperado nuevo cultivo"
                  value={cropInputs.ingreso_nuevo_por_ha}
                  min={300}
                  max={10000}
                  step={100}
                  suffix="€/ha"
                  onChange={(v) => setCropInputs({ ...cropInputs, ingreso_nuevo_por_ha: v })}
                />
                <SliderField
                  label="Coste anual nuevo cultivo"
                  value={cropInputs.coste_nuevo_por_ha}
                  min={100}
                  max={7000}
                  step={100}
                  suffix="€/ha"
                  onChange={(v) => setCropInputs({ ...cropInputs, coste_nuevo_por_ha: v })}
                />
                <SliderField
                  label="Años de espera sin cosecha plena"
                  value={cropInputs.anos_sin_produccion}
                  min={0}
                  max={6}
                  step={1}
                  suffix="años"
                  onChange={(v) => setCropInputs({ ...cropInputs, anos_sin_produccion: v })}
                />
              </div>
            </div>
          )}

          {/* Tabla transparente de cuentas exactas */}
          {activeResult && (
            <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4 space-y-2">
              <p className="text-sm font-black text-[#4A1942]">
                Cuentas exactas calculadas (fórmulas fijas, sin IA)
              </p>
              <div className="divide-y divide-[#EFEAE3]">
                {activeResult.summary_sheet.money_rows.map((r) => (
                  <div
                    key={r.label}
                    className="py-2 flex items-center justify-between text-sm sm:text-base"
                  >
                    <span className="font-semibold text-stone-700">{r.label}</span>
                    <span
                      className={`font-black ${
                        r.negative ? "text-[#B91C1C]" : "text-stone-950"
                      }`}
                    >
                      {r.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* BOTÓN "EXPLÍCAMELO CLARO" CON GEMINI 2.5 PRO */}
      <section className="space-y-4 no-print">
        <button
          type="button"
          onClick={handleExplain}
          disabled={explaining || !activeResult}
          className="w-full min-h-[58px] px-6 rounded-2xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-lg flex items-center justify-center gap-3 shadow-md cursor-pointer disabled:opacity-60"
        >
          {explaining ? (
            <>
              <Loader2 className="w-6 h-6 animate-spin text-[#F2C94C]" />
              Redactando explicación clara con tus cifras exactas...
            </>
          ) : (
            <>
              <Sparkles className="w-6 h-6 text-[#F2C94C]" />
              Explícamelo claro (Lo bueno, Riesgos y Consejo)
            </>
          )}
        </button>

        {explainError && (
          <div className="bg-red-50 border-2 border-red-400 rounded-xl p-4 text-red-900 font-bold">
            {explainError}
          </div>
        )}

        {explanation && <AdvisorVerdictBox data={explanation} />}
      </section>

      {/* MODAL HOJA DE RESUMEN A4 IMPRIMIBLE */}
      {activeResult && (
        <DecisionSummarySheet
          open={sheetOpen}
          farmerName={farmerName}
          sheet={activeResult.summary_sheet}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}

export default function SimuladoresPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 flex items-center justify-center gap-3 text-stone-700 font-bold">
          <Loader2 className="w-7 h-7 animate-spin text-[#4A1942]" />
          Preparando tus decisiones...
        </div>
      }
    >
      <SimuladoresContent />
    </Suspense>
  );
}
