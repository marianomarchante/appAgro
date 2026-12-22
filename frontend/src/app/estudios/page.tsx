"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  CloudRain,
  Compass,
  Droplets,
  HelpCircle,
  History,
  Layers,
  Loader2,
  MapPin,
  Mountain,
  RefreshCw,
  Search,
  Sparkles,
  Sprout,
  Thermometer,
  Tractor,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import { formatEuro, formatNumber } from "@/lib/format";
import type {
  CropStudyAnalyzeResponse,
  CropStudyHistoryItem,
  EvaluatedCropStudyItem,
  Parcel,
  ParcelAgroProfileResponse,
  SimulationExplainResponse,
  StudyCropMeta,
} from "@/types/agro";

const CHART_COLORS = ["#4A1942", "#1E6B43", "#D97706", "#2563EB"];

export default function EstudiosCultivosPage() {
  const { user, activeCompany } = useAuth();

  // Datos base cargados al entrar
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [cropsCatalog, setCropsCatalog] = useState<StudyCropMeta[]>([]);
  const [soilTextures, setSoilTextures] = useState<Array<{ code: string; label: string }>>([]);
  const [history, setHistory] = useState<CropStudyHistoryItem[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  // Navegación de pasos (1: Parcela y ratificación, 2: Preguntas y medios, 3: Resultados)
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Paso 1: Selección de parcela y consulta de perfil de Internet
  const [selectedParcelId, setSelectedParcelId] = useState<number | "custom">("custom");
  const [customTown, setCustomTown] = useState("");
  const [customProvince, setCustomProvince] = useState("");
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [agroProfile, setAgroProfile] = useState<ParcelAgroProfileResponse | null>(null);

  // Parámetros ratificables (pre-rellenados desde Internet + SIGPAC)
  const [parcelName, setParcelName] = useState("Mi parcela");
  const [hectares, setHectares] = useState("5");
  const [slopePct, setSlopePct] = useState("3");
  const [elevationM, setElevationM] = useState("620");
  const [annualRainMm, setAnnualRainMm] = useState("410");
  const [meanTempC, setMeanTempC] = useState("15.2");
  const [absMinTempC, setAbsMinTempC] = useState("-6.0");
  const [frostDays, setFrostDays] = useState("25");
  const [lateFrostDays, setLateFrostDays] = useState("1.5");
  const [hotDays, setHotDays] = useState("35");
  const [chillingHours, setChillingHours] = useState("1000");
  const [annualEt0, setAnnualEt0] = useState("1280");
  const [soilPh, setSoilPh] = useState("7.6");
  const [textureCode, setTextureCode] = useState<
    "franco" | "franco_arcilloso" | "arcilloso" | "franco_arenoso" | "arenoso" | "limoso"
  >("franco");
  const [organicMatter, setOrganicMatter] = useState("1.6");
  const [drainage, setDrainage] = useState<"bueno" | "lento" | "rapido">("bueno");

  // Paso 2: Preguntas de explotación, agua, medios propios/ajenos y campo
  const [studyGoal, setStudyGoal] = useState<"ranking" | "single">("ranking");
  const [targetCropKey, setTargetCropKey] = useState<string>("pistacho");
  const [customPrice, setCustomPrice] = useState("");
  const [irrigationMode, setIrrigationMode] = useState<
    "secano" | "riego_apoyo" | "regadio_completo"
  >("secano");
  const [waterCostHa, setWaterCostHa] = useState("");
  const [farmingSystem, setFarmingSystem] = useState<"convencional" | "ecologico">("convencional");
  const [machineryMode, setMachineryMode] = useState<"propia" | "mixta" | "ajena">("propia");
  const [harvestMode, setHarvestMode] = useState<"propia" | "ajena">("ajena");
  const [laborMode, setLaborMode] = useState<"familiar" | "mixta" | "contratada">("familiar");
  const [landTenure, setLandTenure] = useState<"propia" | "arrendada">("propia");
  const [annualRentHa, setAnnualRentHa] = useState("180");
  const [horizonYears, setHorizonYears] = useState<number>(10);
  const [maxBudgetEur, setMaxBudgetEur] = useState("");
  const [saveHistory, setSaveHistory] = useState(true);

  // Respuestas a preguntas inteligentes de campo
  const [fieldAnswers, setFieldAnswers] = useState<Record<string, string>>({
    frost_pocket: "no_se",
    waterlogging: "no_se",
    shallow_stony_soil: "medio",
    mechanizable: "si",
    water_security: "segura",
  });

  // Paso 3: Resultados del estudio y explicación IA
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [studyResult, setStudyResult] = useState<CropStudyAnalyzeResponse | null>(null);
  const [activeCropKey, setActiveCropKey] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<"todos" | "lenoso" | "herbaceo">("todos");

  const [explaining, setExplaining] = useState(false);
  const [explainResult, setExplainResult] = useState<SimulationExplainResponse | null>(null);
  const [explainError, setExplainError] = useState<string | null>(null);

  function applyProfileToForm(prof: ParcelAgroProfileResponse) {
    setAgroProfile(prof);
    setParcelName(prof.parcel_name || "Mi parcela");
    setHectares(String(prof.hectares));
    setSlopePct(String(prof.slope_pct));
    setIrrigationMode(prof.irrigation_mode);
    setElevationM(String(prof.climate.elevation_m));
    setAnnualRainMm(String(prof.climate.annual_rain_mm));
    setMeanTempC(String(prof.climate.mean_temp_c));
    setAbsMinTempC(String(prof.climate.abs_min_temp_c));
    setFrostDays(String(prof.climate.frost_days_per_year));
    setLateFrostDays(String(prof.climate.late_frost_days_per_year));
    setHotDays(String(prof.climate.hot_days_per_year));
    setChillingHours(String(prof.climate.chilling_hours));
    setAnnualEt0(String(prof.climate.annual_et0_mm));
    setSoilPh(String(prof.soil.soil_ph));
    setTextureCode(prof.soil.texture_code);
    setOrganicMatter(String(prof.soil.organic_matter_pct));
    setDrainage(prof.soil.drainage);

    const defaults: Record<string, string> = {
      frost_pocket: "no_se",
      waterlogging: prof.soil.drainage === "lento" ? "si" : "no_se",
      shallow_stony_soil: "medio",
      mechanizable: prof.slope_pct >= 12 ? "parcial" : "si",
      water_security: "segura",
    };
    for (const q of prof.smart_questions) {
      defaults[q.key] = q.default;
    }
    setFieldAnswers(defaults);
  }

  async function fetchProfile(params: {
    parcel_id?: number;
    municipality?: string;
    province?: string;
  }) {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const prof = await api.cropStudyParcelProfile(params);
      applyProfileToForm(prof);
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? err.message
          : "No se pudieron obtener los datos de clima y suelo de Internet."
      );
    } finally {
      setLoadingProfile(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    async function loadInit() {
      setLoadingInit(true);
      try {
        const [pList, catalog, hist] = await Promise.all([
          api.listParcels(),
          api.cropStudyCatalog(),
          api.cropStudyHistory().catch(() => []),
        ]);
        if (!mounted) return;
        setParcels(pList);
        setCropsCatalog(catalog.crops);
        setSoilTextures(catalog.soil_textures);
        setHistory(hist);

        if (activeCompany?.municipality) setCustomTown(activeCompany.municipality);
        if (activeCompany?.province) setCustomProvince(activeCompany.province);

        if (pList.length > 0) {
          setSelectedParcelId(pList[0].id);
          await fetchProfile({ parcel_id: pList[0].id });
        } else {
          setSelectedParcelId("custom");
          await fetchProfile({
            municipality: activeCompany?.municipality || undefined,
            province: activeCompany?.province || undefined,
          });
        }
      } finally {
        if (mounted) setLoadingInit(false);
      }
    }
    loadInit();
    return () => {
      mounted = false;
    };
  }, [user, activeCompany?.id]);

  async function handleParcelSelectionChange(val: string) {
    setStudyResult(null);
    setExplainResult(null);
    if (val === "custom") {
      setSelectedParcelId("custom");
      await fetchProfile({
        municipality: customTown.trim() || undefined,
        province: customProvince.trim() || undefined,
      });
    } else {
      const pid = Number(val);
      setSelectedParcelId(pid);
      await fetchProfile({ parcel_id: pid });
    }
  }

  async function handleRunStudy() {
    setAnalyzing(true);
    setAnalyzeError(null);
    setExplainResult(null);
    setExplainError(null);
    try {
      const payload: Record<string, unknown> = {
        parcel_id: typeof selectedParcelId === "number" ? selectedParcelId : null,
        parcel_name: parcelName.trim() || "Mi parcela",
        hectares: Math.max(0.1, Number(hectares.replace(",", ".")) || 5),
        municipality: agroProfile?.municipality || customTown.trim(),
        province: agroProfile?.province || customProvince.trim(),
        current_crop: agroProfile?.current_crop || "",
        slope_pct: Math.max(0, Number(slopePct.replace(",", ".")) || 0),
        elevation_m: Math.round(Number(elevationM) || 620),
        annual_rain_mm: Math.round(Number(annualRainMm) || 410),
        mean_temp_c: Number(meanTempC.replace(",", ".")) || 15.2,
        abs_min_temp_c: Number(absMinTempC.replace(",", ".")) || -6.0,
        frost_days_per_year: Number(frostDays.replace(",", ".")) || 20,
        late_frost_days_per_year: Number(lateFrostDays.replace(",", ".")) || 1.5,
        hot_days_per_year: Number(hotDays.replace(",", ".")) || 35,
        chilling_hours: Math.round(Number(chillingHours) || 1000),
        annual_et0_mm: Math.round(Number(annualEt0) || 1280),
        soil_ph: Number(soilPh.replace(",", ".")) || 7.6,
        texture_code: textureCode,
        organic_matter_pct: Number(organicMatter.replace(",", ".")) || 1.6,
        drainage,
        irrigation_mode: irrigationMode,
        water_cost_eur_ha: waterCostHa.trim() ? Number(waterCostHa.replace(",", ".")) : null,
        farming_system: farmingSystem,
        machinery_mode: machineryMode,
        harvest_mode: harvestMode,
        labor_mode: laborMode,
        land_tenure: landTenure,
        annual_rent_eur_ha:
          landTenure === "arrendada" ? Math.max(0, Number(annualRentHa.replace(",", ".")) || 0) : 0,
        horizon_years: horizonYears,
        max_initial_budget_eur: maxBudgetEur.trim()
          ? Number(maxBudgetEur.replace(",", "."))
          : null,
        frost_pocket: fieldAnswers.frost_pocket || "no_se",
        waterlogging: fieldAnswers.waterlogging || "no_se",
        shallow_stony_soil: fieldAnswers.shallow_stony_soil || "medio",
        mechanizable: fieldAnswers.mechanizable || "si",
        water_security: fieldAnswers.water_security || "segura",
        target_crop_key: studyGoal === "single" ? targetCropKey : null,
        custom_price_eur_kg:
          studyGoal === "single" && customPrice.trim()
            ? Number(customPrice.replace(",", "."))
            : null,
        save_history: saveHistory,
      };

      const res = await api.cropStudyAnalyze(payload);
      setStudyResult(res);
      setActiveCropKey(res.focused_crop_key);
      setStep(3);
      if (saveHistory) {
        api.cropStudyHistory().then(setHistory).catch(() => {});
      }
    } catch (err) {
      setAnalyzeError(
        err instanceof Error ? err.message : "No se pudo completar el estudio de rentabilidad."
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleExplainStudy(cropToExplain: EvaluatedCropStudyItem) {
    if (!studyResult) return;
    setExplaining(true);
    setExplainError(null);
    try {
      const resp = await api.cropStudyExplain({
        parcel_summary: studyResult.parcel_summary,
        focused_crop: cropToExplain,
        top_recommendations: studyResult.top_recommendations,
      });
      setExplainResult(resp);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : "No se pudo generar la explicación ahora."
      );
    } finally {
      setExplaining(false);
    }
  }

  if (loadingInit) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-stone-800">
        <Loader2 className="w-10 h-10 animate-spin text-[#4A1942]" />
        <p className="text-lg font-extrabold">
          Cargando datos de clima, suelo y cultivos de tu explotación...
        </p>
      </div>
    );
  }

  const activeCrop: EvaluatedCropStudyItem | null = studyResult
    ? studyResult.ranking.find((c) => c.key === activeCropKey) || studyResult.focused_crop
    : null;

  const filteredRanking = studyResult
    ? studyResult.ranking.filter((c) => groupFilter === "todos" || c.group === groupFilter)
    : [];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Cabecera */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm font-extrabold text-[#4A1942] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Inicio
          </Link>
          <h2 className="text-3xl font-black text-stone-950 mt-0.5 flex items-center gap-2.5">
            <Sprout className="w-8 h-8 text-[#1E6B43]" />
            ¿Qué cultivo es más rentable en tu parcela?
          </h2>
          <p className="text-base text-stone-700 font-semibold mt-1">
            Cruzamos clima real (5 años), tipo de suelo por satélite, SIGPAC, precios oficiales y tus medios propios o ajenos.
          </p>
        </div>
      </section>

      {/* Barra de pasos */}
      <nav aria-label="Pasos del estudio" className="grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, title: "1. Parcela, clima y suelo", sub: "Datos de Internet para ratificar" },
          { num: 2 as const, title: "2. Medios y preguntas", sub: "Maquinaria, agua y horizonte" },
          { num: 3 as const, title: "3. Propuesta rentable", sub: "Ranking, caja y veredicto" },
        ].map((s) => {
          const disabled = s.num === 3 && !studyResult;
          const isCurrent = step === s.num;
          const isDone = step > s.num || (s.num === 3 && Boolean(studyResult));
          return (
            <button
              key={s.num}
              type="button"
              disabled={disabled}
              onClick={() => setStep(s.num)}
              className={`rounded-2xl p-3 text-left border-2 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isCurrent
                  ? "bg-[#4A1942] text-white border-[#4A1942] shadow-sm"
                  : isDone
                  ? "bg-emerald-50 text-[#1E6B43] border-emerald-300"
                  : "bg-white text-stone-800 border-[#DFD6CC]"
              }`}
            >
              <p className="text-xs sm:text-sm font-black">{s.title}</p>
              <p
                className={`text-[11px] font-semibold hidden sm:block ${
                  isCurrent ? "text-purple-100" : "text-stone-600"
                }`}
              >
                {s.sub}
              </p>
            </button>
          );
        })}
      </nav>

      {/* ===================================================================== */}
      {/* PASO 1: SELECCIÓN DE PARCELA Y RATIFICACIÓN DE DATOS DE INTERNET      */}
      {/* ===================================================================== */}
      {step === 1 && (
        <section className="space-y-5">
          {/* Selector de parcela o localidad */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#4A1942]" />
                Elige la parcela que quieres estudiar
              </h3>
              {agroProfile && (
                <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-[#F3EFEA] text-[#4A1942]">
                  {agroProfile.location_label} ({agroProfile.lat}, {agroProfile.lon})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Parcela de tu explotación
                </label>
                <select
                  value={String(selectedParcelId)}
                  onChange={(e) => handleParcelSelectionChange(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-stone-900"
                >
                  {parcels.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({p.crop_type} · {formatNumber(p.hectares, 2)} ha · {p.irrigation_type})
                    </option>
                  ))}
                  <option value="custom">+ Estudiar otra parcela o pueblo nuevo</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Nombre de esta parcela en el estudio
                </label>
                <input
                  type="text"
                  value={parcelName}
                  onChange={(e) => setParcelName(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>
            </div>

            {selectedParcelId === "custom" && (
              <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Pueblo / Municipio
                  </label>
                  <input
                    type="text"
                    value={customTown}
                    onChange={(e) => setCustomTown(e.target.value)}
                    placeholder="Ej: Villarta de San Juan"
                    className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Provincia (opcional)
                  </label>
                  <input
                    type="text"
                    value={customProvince}
                    onChange={(e) => setCustomProvince(e.target.value)}
                    placeholder="Ej: Ciudad Real"
                    className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                  />
                </div>
                <button
                  type="button"
                  disabled={loadingProfile}
                  onClick={() =>
                    fetchProfile({
                      municipality: customTown.trim() || undefined,
                      province: customProvince.trim() || undefined,
                    })
                  }
                  className="min-h-[44px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loadingProfile ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#F2C94C]" />
                  ) : (
                    <Search className="w-4 h-4 text-[#F2C94C]" />
                  )}
                  Obtener clima y suelo
                </button>
              </div>
            )}

            {profileError && (
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                {profileError}
              </div>
            )}
          </div>

          {loadingProfile ? (
            <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-10 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
              <p className="font-extrabold text-stone-800 text-center">
                Consultando 5 años de clima real (Open-Meteo) y mapa de suelos (ISRIC SoilGrids)...
              </p>
            </div>
          ) : (
            agroProfile && (
              <>
                <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#4A1942] shrink-0 mt-0.5" />
                  <div className="text-sm font-bold text-stone-900">
                    Hemos pre-rellenado automáticamente el clima y suelo de esta parcela desde Internet.{" "}
                    <span className="text-[#4A1942] font-black">
                      Revísalos y cambia cualquier dato si tú conoces mejor tu tierra
                    </span>{" "}
                    (por ejemplo, si ya hiciste un análisis de suelo o tienes riego instalado).
                  </div>
                </div>

                {/* Tarjetas editables de ratificación: Clima + Suelo/Parcela */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* CLIMA */}
                  <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-lg font-black text-stone-950 flex items-center gap-2">
                          <CloudRain className="w-5 h-5 text-[#4A1942]" />
                          Clima de la parcela (para ratificar)
                        </h4>
                        <p className="text-xs font-bold text-stone-600 mt-0.5">
                          Zona: <span className="text-stone-900">{agroProfile.climate.climate_zone}</span>
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-black px-2.5 py-1 rounded-full shrink-0 ${
                          agroProfile.climate.is_live
                            ? "bg-emerald-100 text-[#1E6B43]"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {agroProfile.climate.is_live ? "Open-Meteo 5 años" : "Estimado"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Lluvia media al año (mm)
                        </label>
                        <input
                          type="number"
                          value={annualRainMm}
                          onChange={(e) => setAnnualRainMm(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Horas de frío invierno (&lt;7 °C)
                        </label>
                        <input
                          type="number"
                          value={chillingHours}
                          onChange={(e) => setChillingHours(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Tª media anual (°C)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          value={meanTempC}
                          onChange={(e) => setMeanTempC(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Altitud (metros)
                        </label>
                        <input
                          type="number"
                          value={elevationM}
                          onChange={(e) => setElevationM(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Días de helada / año
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={frostDays}
                          onChange={(e) => setFrostDays(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Heladas tardías (abr-may)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          value={lateFrostDays}
                          onChange={(e) => setLateFrostDays(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] font-semibold text-stone-500 flex items-center gap-1.5">
                      <Thermometer className="w-3.5 h-3.5" />
                      Mínima 5 años: {absMinTempC} °C · Días &ge;35 °C: {hotDays}/año · Demanda agua (ET0):{" "}
                      {annualEt0} mm/año
                    </p>
                  </div>

                  {/* SUELO Y PARCELA */}
                  <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-lg font-black text-stone-950 flex items-center gap-2">
                          <Layers className="w-5 h-5 text-[#1E6B43]" />
                          Suelo y parcela (para ratificar)
                        </h4>
                        <p className="text-xs font-bold text-stone-600 mt-0.5">
                          Arcilla {agroProfile.soil.clay_pct}% · Arena {agroProfile.soil.sand_pct}% · Limo{" "}
                          {agroProfile.soil.silt_pct}%
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-black px-2.5 py-1 rounded-full shrink-0 ${
                          agroProfile.soil.is_live
                            ? "bg-emerald-100 text-[#1E6B43]"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {agroProfile.soil.is_live ? "SoilGrids 2.0" : "Estimado"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Superficie (hectáreas)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.1"
                          value={hectares}
                          onChange={(e) => setHectares(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Pendiente (%) {agroProfile.sigpac_ref ? "· SIGPAC" : ""}
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={slopePct}
                          onChange={(e) => setSlopePct(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          pH del suelo (acidez/caliza)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="4"
                          max="9.5"
                          value={soilPh}
                          onChange={(e) => setSoilPh(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Materia orgánica (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0.2"
                          value={organicMatter}
                          onChange={(e) => setOrganicMatter(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Textura del suelo
                        </label>
                        <select
                          value={textureCode}
                          onChange={(e) =>
                            setTextureCode(
                              e.target.value as
                                | "franco"
                                | "franco_arcilloso"
                                | "arcilloso"
                                | "franco_arenoso"
                                | "arenoso"
                                | "limoso"
                            )
                          }
                          className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                        >
                          {soilTextures.map((t) => (
                            <option key={t.code} value={t.code}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="block text-xs font-extrabold text-stone-700 mb-1">
                          Drenaje del suelo
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { v: "bueno" as const, l: "Bueno" },
                            { v: "lento" as const, l: "Lento / encharca" },
                            { v: "rapido" as const, l: "Muy suelto" },
                          ].map((opt) => (
                            <button
                              key={opt.v}
                              type="button"
                              onClick={() => setDrainage(opt.v)}
                              className={`min-h-[40px] rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                                drainage === opt.v
                                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                                  : "bg-white text-stone-800 border-[#DFD6CC]"
                              }`}
                            >
                              {opt.l}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      typeof selectedParcelId === "number"
                        ? fetchProfile({ parcel_id: selectedParcelId })
                        : fetchProfile({
                            municipality: customTown.trim() || undefined,
                            province: customProvince.trim() || undefined,
                          })
                    }
                    className="min-h-[48px] px-4 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-800 font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Volver a leer de Internet
                  </button>

                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="min-h-[54px] px-7 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-base inline-flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    Ratifico clima y suelo · Siguiente
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </>
            )
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* PASO 2: PREGUNTAS DE LA APP (AGUA, MEDIOS PROPIOS/AJENOS Y CAMPO)     */}
      {/* ===================================================================== */}
      {step === 2 && (
        <section className="space-y-5">
          {/* 1. Qué quieres estudiar */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
            <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#4A1942]" />
              ¿Qué quieres que estudie AgroCopiloto en {parcelName}?
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setStudyGoal("ranking")}
                className={`p-4 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                  studyGoal === "ranking"
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC]"
                }`}
              >
                <p className="font-black text-base">Proponerme los cultivos más rentables</p>
                <p
                  className={`text-xs font-semibold mt-1 ${
                    studyGoal === "ranking" ? "text-purple-100" : "text-stone-600"
                  }`}
                >
                  Compara los 12 cultivos principales (leñosos y herbáceos) y te da un ranking ordenado para tu parcela.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setStudyGoal("single")}
                className={`p-4 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                  studyGoal === "single"
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC]"
                }`}
              >
                <p className="font-black text-base">Estudiar un cultivo concreto a fondo</p>
                <p
                  className={`text-xs font-semibold mt-1 ${
                    studyGoal === "single" ? "text-purple-100" : "text-stone-600"
                  }`}
                >
                  Elige el cultivo que tienes en mente (ej. pistacho, almendro, olivar, avena...) y compáralo con alternativas.
                </p>
              </button>
            </div>

            {studyGoal === "single" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Cultivo que quieres estudiar
                  </label>
                  <select
                    value={targetCropKey}
                    onChange={(e) => setTargetCropKey(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#4A1942] bg-white font-extrabold"
                  >
                    {cropsCatalog.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name} ({c.group_label})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Precio de venta propio (€/kg) · Opcional
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    placeholder="Dejar vacío para usar media oficial de lonja/UE"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 2. Agua y sistema de cultivo */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
            <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
              <Droplets className="w-5 h-5 text-[#1E6B43]" />
              Agua disponible y tipo de cultivo
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  v: "secano" as const,
                  title: "Secano",
                  sub: "Solo con el agua de lluvia",
                },
                {
                  v: "riego_apoyo" as const,
                  title: "Riego de apoyo",
                  sub: "Dotación limitada (hasta 1.500 m³/ha)",
                },
                {
                  v: "regadio_completo" as const,
                  title: "Regadío completo",
                  sub: "Agua suficiente todo el verano",
                },
              ].map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setIrrigationMode(opt.v)}
                  className={`p-3.5 rounded-2xl border-2 text-left cursor-pointer ${
                    irrigationMode === opt.v
                      ? "bg-[#1E6B43] text-white border-[#1E6B43]"
                      : "bg-white text-stone-900 border-[#DFD6CC]"
                  }`}
                >
                  <p className="font-black text-sm">{opt.title}</p>
                  <p
                    className={`text-xs font-semibold mt-0.5 ${
                      irrigationMode === opt.v ? "text-emerald-100" : "text-stone-600"
                    }`}
                  >
                    {opt.sub}
                  </p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Sistema de producción
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: "convencional" as const, l: "Convencional" },
                    { v: "ecologico" as const, l: "Ecológico" },
                  ].map((s) => (
                    <button
                      key={s.v}
                      type="button"
                      onClick={() => setFarmingSystem(s.v)}
                      className={`min-h-[44px] rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                        farmingSystem === s.v
                          ? "bg-[#4A1942] text-white border-[#4A1942]"
                          : "bg-white text-stone-800 border-[#DFD6CC]"
                      }`}
                    >
                      {s.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  ¿A cuántos años haces cuentas?
                </label>
                <select
                  value={horizonYears}
                  onChange={(e) => setHorizonYears(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                >
                  <option value={3}>3 años (corto plazo / herbáceos)</option>
                  <option value={5}>5 años (medio plazo)</option>
                  <option value={10}>10 años (recomendado para comparar)</option>
                  <option value={15}>15 años (largo plazo / pistacho y olivar)</option>
                </select>
              </div>

              {irrigationMode !== "secano" && (
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Coste agua/luz (€/ha·año) · Opcional
                  </label>
                  <input
                    type="number"
                    placeholder="Vacío = usar media técnica"
                    value={waterCostHa}
                    onChange={(e) => setWaterCostHa(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 3. MEDIOS PROPIOS VS AJENOS */}
          <div className="bg-white border-2 border-[#4A1942]/40 rounded-3xl p-5 space-y-4 shadow-sm">
            <div>
              <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
                <Tractor className="w-5 h-5 text-[#4A1942]" />
                ¿Con qué medios cuentas? (Propios vs. Ajenos)
              </h3>
              <p className="text-xs font-semibold text-stone-600 mt-0.5">
                Esto cambia mucho la rentabilidad real: el motor calculará cuánto ahorras o te cuesta contratar servicios externos.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Maquinaria */}
              <div className="bg-[#FAF8F5] rounded-2xl p-3.5 space-y-2 border border-[#EFEAE3]">
                <p className="text-xs font-black text-[#4A1942] uppercase">
                  1. Tractor, laboreo y tratamientos
                </p>
                {[
                  { v: "propia" as const, l: "Medios propios (tractor y aperos en casa)" },
                  { v: "mixta" as const, l: "Mixto (hago parte y contrato resto)" },
                  { v: "ajena" as const, l: "Todo contratado a terceros" },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setMachineryMode(opt.v)}
                    className={`w-full p-2.5 rounded-xl border-2 text-left text-xs font-extrabold cursor-pointer ${
                      machineryMode === opt.v
                        ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                        : "bg-white text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>

              {/* Recolección */}
              <div className="bg-[#FAF8F5] rounded-2xl p-3.5 space-y-2 border border-[#EFEAE3]">
                <p className="text-xs font-black text-[#4A1942] uppercase">
                  2. Recolección / Cosecha
                </p>
                {[
                  { v: "propia" as const, l: "Con medios propios (paraguas, remolque, casa)" },
                  { v: "ajena" as const, l: "Contratada (cosechadora, vendimiadora o cuadrilla)" },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setHarvestMode(opt.v)}
                    className={`w-full p-2.5 rounded-xl border-2 text-left text-xs font-extrabold cursor-pointer ${
                      harvestMode === opt.v
                        ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                        : "bg-white text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>

              {/* Mano de obra */}
              <div className="bg-[#FAF8F5] rounded-2xl p-3.5 space-y-2 border border-[#EFEAE3]">
                <p className="text-xs font-black text-[#4A1942] uppercase">
                  3. Poda, riego y manejo diario
                </p>
                {[
                  { v: "familiar" as const, l: "Trabajo familiar / tuyo propio" },
                  { v: "mixta" as const, l: "Mixto (familia + jornales puntuales)" },
                  { v: "contratada" as const, l: "Todo con mano de obra contratada" },
                ].map((opt) => (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setLaborMode(opt.v)}
                    className={`w-full p-2.5 rounded-xl border-2 text-left text-xs font-extrabold cursor-pointer ${
                      laborMode === opt.v
                        ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                        : "bg-white text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    {opt.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Tierra y presupuesto */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  ¿La tierra es propia o arrendada?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { v: "propia" as const, l: "Propia" },
                    { v: "arrendada" as const, l: "Arrendada" },
                  ].map((t) => (
                    <button
                      key={t.v}
                      type="button"
                      onClick={() => setLandTenure(t.v)}
                      className={`min-h-[42px] rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                        landTenure === t.v
                          ? "bg-[#4A1942] text-white border-[#4A1942]"
                          : "bg-white text-stone-800 border-[#DFD6CC]"
                      }`}
                    >
                      {t.l}
                    </button>
                  ))}
                </div>
              </div>

              {landTenure === "arrendada" && (
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Renta anual (€/ha)
                  </label>
                  <input
                    type="number"
                    value={annualRentHa}
                    onChange={(e) => setAnnualRentHa(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Presupuesto inicial máx. (€) · Opcional
                </label>
                <input
                  type="number"
                  placeholder="Vacío = ver todas las opciones"
                  value={maxBudgetEur}
                  onChange={(e) => setMaxBudgetEur(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>
            </div>
          </div>

          {/* 4. PREGUNTAS INTELIGENTES DETECTADAS PARA ESTA PARCELA */}
          {agroProfile && agroProfile.smart_questions.length > 0 && (
            <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
              <div>
                <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-[#4A1942]" />
                  Preguntas rápidas sobre tu parcela para afinar al máximo
                </h3>
                <p className="text-xs font-semibold text-stone-600 mt-0.5">
                  Detectadas automáticamente según el clima, suelo y pendiente de tu zona. Si no sabes alguna, deja «No lo sé».
                </p>
              </div>

              <div className="space-y-3">
                {agroProfile.smart_questions.map((q) => (
                  <div
                    key={q.key}
                    className="bg-[#FAF8F5] border border-[#EFEAE3] rounded-2xl p-4 space-y-2.5"
                  >
                    <div>
                      <p className="font-black text-sm text-stone-950">{q.title}</p>
                      <p className="text-xs font-semibold text-stone-600 mt-0.5">{q.why}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {q.options.map((opt) => {
                        const active = (fieldAnswers[q.key] || q.default) === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setFieldAnswers((prev) => ({ ...prev, [q.key]: opt.value }))
                            }
                            className={`min-h-[40px] px-3.5 rounded-xl border-2 text-xs font-extrabold cursor-pointer ${
                              active
                                ? "bg-[#4A1942] text-white border-[#4A1942]"
                                : "bg-white text-stone-800 border-[#DFD6CC]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analyzeError && (
            <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 text-sm font-bold text-[#B91C1C]">
              {analyzeError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[48px] px-4 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-800 font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Volver a clima y suelo
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveHistory}
                  onChange={(e) => setSaveHistory(e.target.checked)}
                  className="w-4 h-4 accent-[#4A1942]"
                />
                Guardar estudio en el historial
              </label>

              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunStudy}
                className="min-h-[56px] px-7 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-base inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Calculando rentabilidad real...
                  </>
                ) : (
                  <>
                    <Sprout className="w-5 h-5" />
                    Calcular cultivos más rentables
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* PASO 3: PROPUESTA DE CULTIVOS MÁS RENTABLES Y ESTUDIO DETALLADO       */}
      {/* ===================================================================== */}
      {step === 3 && studyResult && activeCrop && (
        <section className="space-y-6">
          {/* Podio Top 3 recomendados */}
          <div className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
                  <Award className="w-6 h-6 text-[#4A1942]" />
                  Propuesta de cultivos más rentables para {parcelName} ({hectares} ha)
                </h3>
                <p className="text-xs font-bold text-stone-600 mt-0.5">
                  Horizonte {horizonYears} años · {irrigationMode.replace("_", " ")} · {farmingSystem} · Maquinaria {machineryMode} · Recolección {harvestMode} · Mano de obra {laborMode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#FAF8F5] border-2 border-[#DFD6CC] text-xs font-extrabold text-[#4A1942] cursor-pointer"
              >
                Ajustar preguntas / medios
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {studyResult.top_recommendations.map((c, idx) => {
                const selected = c.key === activeCrop.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setActiveCropKey(c.key);
                      setExplainResult(null);
                    }}
                    className={`rounded-2xl p-4 text-left border-2 transition-all cursor-pointer space-y-2 ${
                      selected
                        ? "bg-[#4A1942] text-white border-[#4A1942] shadow-md"
                        : "bg-[#FAF8F5] text-stone-900 border-[#DFD6CC] hover:border-[#4A1942]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                          idx === 0
                            ? "bg-[#F2C94C] text-[#381132]"
                            : selected
                            ? "bg-white/20 text-white"
                            : "bg-white text-stone-800 border border-[#DFD6CC]"
                        }`}
                      >
                        #{idx + 1} · {c.recommendation_score}/100
                      </span>
                      <span
                        className={`text-[11px] font-extrabold ${
                          selected ? "text-purple-100" : "text-stone-600"
                        }`}
                      >
                        Encaje {c.agronomic_fit_score}/100
                      </span>
                    </div>

                    <p className="text-lg font-black leading-tight">{c.name}</p>
                    <p
                      className={`text-2xl font-black ${
                        c.net_annual_full_total < 0
                          ? "text-red-400"
                          : selected
                          ? "text-[#F2C94C]"
                          : "text-[#1E6B43]"
                      }`}
                    >
                      {formatEuro(c.net_annual_full_total)}
                      <span className="text-xs font-bold opacity-85"> /año limpio</span>
                    </p>
                    <p className={`text-xs font-bold ${selected ? "text-purple-100" : "text-stone-600"}`}>
                      {formatEuro(c.net_annual_full_ha)}/ha ·{" "}
                      {c.initial_investment_total > 0
                        ? `Inversión ${formatEuro(c.initial_investment_total)}`
                        : "Sin inversión fija"}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Mejor leñoso vs Mejor herbáceo */}
            {studyResult.best_lenoso && studyResult.best_herbaceo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase text-[#1E6B43]">
                      Mejor opción a largo plazo (leñoso)
                    </p>
                    <p className="text-sm font-black text-stone-950">
                      {studyResult.best_lenoso.name} ·{" "}
                      {formatEuro(studyResult.best_lenoso.net_annual_full_ha)}/ha limpios
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCropKey(studyResult.best_lenoso!.key);
                      setExplainResult(null);
                    }}
                    className="text-xs font-black text-[#1E6B43] underline cursor-pointer shrink-0"
                  >
                    Ver ficha
                  </button>
                </div>

                <div className="bg-[#FEF9E7] border border-[#E5C158] rounded-2xl p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase text-[#4A1942]">
                      Mejor opción con cosecha desde el año 1 (herbáceo)
                    </p>
                    <p className="text-sm font-black text-stone-950">
                      {studyResult.best_herbaceo.name} ·{" "}
                      {formatEuro(studyResult.best_herbaceo.net_annual_full_ha)}/ha limpios
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCropKey(studyResult.best_herbaceo!.key);
                      setExplainResult(null);
                    }}
                    className="text-xs font-black text-[#4A1942] underline cursor-pointer shrink-0"
                  >
                    Ver ficha
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Ficha detallada del cultivo seleccionado */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black px-2.5 py-1 rounded-md bg-[#4A1942] text-white">
                    Puesto #{activeCrop.rank}
                  </span>
                  <span
                    className={`text-xs font-black px-2.5 py-1 rounded-md ${
                      activeCrop.verdict_badge === "muy_recomendable"
                        ? "bg-emerald-100 text-[#1E6B43]"
                        : activeCrop.verdict_badge === "viable_matices"
                        ? "bg-amber-100 text-amber-900"
                        : "bg-red-100 text-[#B91C1C]"
                    }`}
                  >
                    {activeCrop.verdict_label}
                  </span>
                  <span className="text-xs font-bold text-stone-600">{activeCrop.group_label}</span>
                </div>
                <h3 className="text-2xl font-black text-stone-950 mt-1.5">
                  Estudio detallado: {activeCrop.name}
                </h3>
                <p className="text-sm font-semibold text-stone-700 mt-0.5">
                  {activeCrop.summary_note}
                </p>
              </div>

              <button
                type="button"
                disabled={explaining}
                onClick={() => handleExplainStudy(activeCrop)}
                className="min-h-[48px] px-5 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-sm inline-flex items-center gap-2 cursor-pointer shrink-0 disabled:opacity-60"
              >
                {explaining ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                {explaining ? "Redactando consejo..." : "Explícamelo claro (Asesor IA)"}
              </button>
            </div>

            {activeCrop.over_budget && (
              <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3.5 text-sm font-bold text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                La inversión inicial ({formatEuro(activeCrop.initial_investment_total)}) supera el presupuesto máximo que indicaste. Tendrías que financiar una parte o plantar por fases.
              </div>
            )}

            {/* Veredicto IA Gemini */}
            {explainError && (
              <div className="bg-red-50 border border-red-300 rounded-2xl p-3 text-sm font-bold text-[#B91C1C]">
                {explainError}
              </div>
            )}
            {explainResult && (
              <div className="bg-[#FAF8F5] border-2 border-[#4A1942] rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-lg font-black text-[#4A1942]">
                    {explainResult.verdict.titular}
                  </p>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-[#DFD6CC] text-stone-600">
                    {explainResult.ai_mode === "gemini" ? "Asesor IA Gemini" : "Resumen técnico"}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                    <p className="text-xs font-black uppercase text-[#1E6B43] mb-1">Lo bueno</p>
                    <p className="font-semibold text-stone-800">{explainResult.verdict.pros}</p>
                  </div>
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3.5">
                    <p className="text-xs font-black uppercase text-[#B91C1C] mb-1">
                      Riesgos a vigilar
                    </p>
                    <p className="font-semibold text-stone-800">{explainResult.verdict.riesgos}</p>
                  </div>
                  <div className="bg-[#FEF9E7] border border-[#E5C158] rounded-xl p-3.5">
                    <p className="text-xs font-black uppercase text-[#4A1942] mb-1">
                      Qué haría un buen técnico
                    </p>
                    <p className="font-semibold text-stone-800">
                      {explainResult.verdict.consejo_asesor}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* 4 KPI principales en lenguaje llano */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#4A1942] text-white rounded-2xl p-4">
                <p className="text-[11px] font-extrabold uppercase text-[#F2C94C]">
                  Beneficio al año (plena cosecha)
                </p>
                <p className="text-2xl font-black mt-1">
                  {formatEuro(activeCrop.net_annual_full_total)}
                </p>
                <p className="text-xs font-bold text-purple-100 mt-1">
                  {formatEuro(activeCrop.net_annual_full_ha)}/ha
                </p>
              </div>

              <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4">
                <p className="text-[11px] font-extrabold uppercase text-stone-600">
                  Inversión y recuperación
                </p>
                <p className="text-2xl font-black text-stone-950 mt-1">
                  {activeCrop.initial_investment_total > 0
                    ? formatEuro(activeCrop.initial_investment_total)
                    : "0 €"}
                </p>
                <p className="text-xs font-bold text-stone-600 mt-1">
                  {activeCrop.initial_investment_total === 0
                    ? "Cosecha desde el año 1"
                    : activeCrop.payback_years !== null
                    ? `Se recupera en ${activeCrop.payback_years} años`
                    : `No se recupera en ${horizonYears} años`}
                </p>
              </div>

              <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4">
                <p className="text-[11px] font-extrabold uppercase text-stone-600">
                  Si viene un año malo (-30%)
                </p>
                <p
                  className={`text-2xl font-black mt-1 ${
                    activeCrop.bad_year_net_total < 0 ? "text-[#B91C1C]" : "text-[#1E6B43]"
                  }`}
                >
                  {formatEuro(activeCrop.bad_year_net_total)}
                </p>
                <p className="text-xs font-bold text-stone-600 mt-1">
                  {formatEuro(activeCrop.bad_year_net_ha)}/ha ese año
                </p>
              </div>

              <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4">
                <p className="text-[11px] font-extrabold uppercase text-stone-600">
                  Tu trabajo familiar al año
                </p>
                <p className="text-2xl font-black text-stone-950 mt-1">
                  {activeCrop.family_hours_year_total} h
                </p>
                <p className="text-xs font-bold text-stone-600 mt-1">
                  {activeCrop.family_hours_year_total > 0
                    ? `Te sale a ${formatNumber(activeCrop.eur_per_family_hour, 1)} €/hora`
                    : "Trabajo contratado"}
                </p>
              </div>
            </div>

            {/* Impacto de medios propios vs ajenos */}
            <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Wrench className="w-5 h-5 text-[#4A1942] shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-black text-stone-950">
                    Impacto de tus medios ({machineryMode} / recolección {harvestMode} / mano de obra {laborMode})
                  </p>
                  <p className="text-xs font-bold text-stone-700 mt-0.5">
                    Con tu configuración ahorras{" "}
                    <span className="text-[#1E6B43] font-black">
                      {formatEuro(activeCrop.medios_comparison.ahorro_anual_vs_todo_ajeno)}/año
                    </span>{" "}
                    frente a contratar todo a terceros (te quedarían{" "}
                    {formatEuro(activeCrop.medios_comparison.neto_si_todo_ajeno_total)}/año). Si hicieras absolutamente todo con medios propios y familia serían{" "}
                    {formatEuro(activeCrop.medios_comparison.neto_si_todo_propio_total)}/año.
                  </p>
                </div>
              </div>
            </div>

            {/* Encaje agronómico + Desglose económico por ha */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Encaje agronómico */}
              <div className="bg-[#FAF8F5] border border-[#EFEAE3] rounded-2xl p-4 space-y-2.5">
                <h4 className="font-black text-sm text-stone-950 flex items-center gap-1.5">
                  <Mountain className="w-4 h-4 text-[#4A1942]" />
                  Encaje en tu parcela ({activeCrop.agronomic_fit_score}/100)
                </h4>
                {activeCrop.agronomic_checks.map((chk) => (
                  <div
                    key={chk.factor}
                    className="bg-white border border-[#EFEAE3] rounded-xl p-2.5 flex items-start gap-2.5"
                  >
                    {chk.status === "verde" ? (
                      <CheckCircle2 className="w-4 h-4 text-[#1E6B43] shrink-0 mt-0.5" />
                    ) : chk.status === "amarillo" ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs">
                      <p className="font-black text-stone-900">{chk.factor}</p>
                      <p className="font-semibold text-stone-700">{chk.detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desglose €/ha */}
              <div className="bg-[#FAF8F5] border border-[#EFEAE3] rounded-2xl p-4 space-y-2.5">
                <h4 className="font-black text-sm text-stone-950">
                  Cuentas claras por hectárea (plena producción)
                </h4>
                <div className="bg-white border border-[#EFEAE3] rounded-xl p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold text-stone-800">
                    <span>
                      Cosecha ({formatNumber(activeCrop.expected_yield_kg_ha, 0)} kg/ha ×{" "}
                      {formatNumber(activeCrop.price_eur_kg, 2)} €/kg)
                    </span>
                    <span className="text-[#1E6B43] font-black">
                      +{formatEuro(activeCrop.sales_income_ha)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-stone-700">
                    <span>Ayuda PAC / eco estimada</span>
                    <span className="text-[#1E6B43] font-black">
                      +{formatEuro(activeCrop.pac_aid_ha)}
                    </span>
                  </div>
                  <hr className="border-[#EFEAE3] my-1" />
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span>Insumos (semilla/abono/fitosanitarios)</span>
                    <span>-{formatEuro(activeCrop.cost_breakdown_ha.insumos)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span>Laboreo y tratamientos ({machineryMode})</span>
                    <span>-{formatEuro(activeCrop.cost_breakdown_ha.laboreo)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span>Recolección ({harvestMode})</span>
                    <span>-{formatEuro(activeCrop.cost_breakdown_ha.recoleccion)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span>Mano de obra pagada ({laborMode})</span>
                    <span>-{formatEuro(activeCrop.cost_breakdown_ha.mano_obra_pagada)}</span>
                  </div>
                  {activeCrop.cost_breakdown_ha.agua_energia > 0 && (
                    <div className="flex justify-between font-semibold text-stone-700">
                      <span>Agua y energía de riego</span>
                      <span>-{formatEuro(activeCrop.cost_breakdown_ha.agua_energia)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold text-stone-700">
                    <span>Seguro agrario, renta y otros</span>
                    <span>-{formatEuro(activeCrop.cost_breakdown_ha.seguro_y_renta)}</span>
                  </div>
                  <hr className="border-[#DFD6CC] my-1" />
                  <div className="flex justify-between text-sm font-black text-stone-950">
                    <span>Beneficio por hectárea</span>
                    <span
                      className={
                        activeCrop.net_annual_full_ha < 0 ? "text-[#B91C1C]" : "text-[#1E6B43]"
                      }
                    >
                      {formatEuro(activeCrop.net_annual_full_ha)}/ha
                    </span>
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-stone-500">
                  Fuente del precio: {activeCrop.price_source} (media 3 años; último año{" "}
                  {activeCrop.price_year}: {formatNumber(activeCrop.latest_price_eur_kg, 2)} €/kg).
                </p>
              </div>
            </div>
          </div>

          {/* Gráfico comparativo acumulado a N años */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-3 shadow-sm">
            <div>
              <h3 className="text-lg font-black text-stone-950">
                Dinero acumulado en tu bolsillo durante {horizonYears} años (Top 3)
              </h3>
              <p className="text-xs font-semibold text-stone-600">
                Incluye la inversión inicial en el año 0 y los años sin cosecha de los leñosos hasta que adelantan a los herbáceos.
              </p>
            </div>
            <div className="w-full h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={studyResult.comparison_chart.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis
                    tick={{ fontSize: 11, fontWeight: 700 }}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k €`}
                  />
                  <Tooltip
                    formatter={(value) => formatEuro(Number(value))}
                    contentStyle={{
                      borderRadius: "14px",
                      border: "2px solid #4A1942",
                      fontWeight: 700,
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", fontWeight: 700 }} />
                  <ReferenceLine y={0} stroke="#78716C" strokeDasharray="4 4" />
                  {studyResult.comparison_chart.crops.map((c, idx) => (
                    <Line
                      key={c.key}
                      type="monotone"
                      dataKey={c.key}
                      name={c.name}
                      stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                      strokeWidth={c.key === activeCrop.key ? 4 : 2.5}
                      dot={{ r: 3 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tabla completa de los 12 cultivos */}
          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-black text-stone-950">
                Comparativa completa (toca cualquier cultivo para ver su estudio)
              </h3>
              <div className="flex gap-1.5">
                {[
                  { v: "todos" as const, l: "Todos (12)" },
                  { v: "lenoso" as const, l: "Leñosos" },
                  { v: "herbaceo" as const, l: "Herbáceos" },
                ].map((f) => (
                  <button
                    key={f.v}
                    type="button"
                    onClick={() => setGroupFilter(f.v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 cursor-pointer ${
                      groupFilter === f.v
                        ? "bg-[#4A1942] text-white border-[#4A1942]"
                        : "bg-white text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b-2 border-[#EFEAE3] text-stone-600 font-black">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Cultivo</th>
                    <th className="py-2 pr-3">Encaje</th>
                    <th className="py-2 pr-3 text-right">Beneficio/año</th>
                    <th className="py-2 pr-3 text-right">Inversión</th>
                    <th className="py-2 pr-3 text-right">Acum. {horizonYears}a</th>
                    <th className="py-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE3]">
                  {filteredRanking.map((c) => {
                    const isSel = c.key === activeCrop.key;
                    return (
                      <tr
                        key={c.key}
                        onClick={() => {
                          setActiveCropKey(c.key);
                          setExplainResult(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSel ? "bg-[#FEF9E7]" : "hover:bg-[#FAF8F5]"
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-black text-stone-500">{c.rank}</td>
                        <td className="py-2.5 pr-3">
                          <p className="font-black text-stone-950">{c.name}</p>
                          <p className="text-[11px] font-semibold text-stone-500">
                            {formatNumber(c.expected_yield_kg_ha, 0)} kg/ha · {c.family_hours_year_total} h/año
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 font-extrabold">{c.agronomic_fit_score}/100</td>
                        <td
                          className={`py-2.5 pr-3 text-right font-black ${
                            c.net_annual_full_total < 0 ? "text-[#B91C1C]" : "text-[#1E6B43]"
                          }`}
                        >
                          {formatEuro(c.net_annual_full_total)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-bold text-stone-700">
                          {formatEuro(c.initial_investment_total)}
                        </td>
                        <td
                          className={`py-2.5 pr-3 text-right font-black ${
                            c.cumulative_horizon_eur < 0 ? "text-[#B91C1C]" : "text-stone-950"
                          }`}
                        >
                          {formatEuro(c.cumulative_horizon_eur)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`text-[11px] font-black px-2 py-0.5 rounded-full whitespace-nowrap ${
                              c.verdict_badge === "muy_recomendable"
                                ? "bg-emerald-100 text-[#1E6B43]"
                                : c.verdict_badge === "viable_matices"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-red-100 text-[#B91C1C]"
                            }`}
                          >
                            {c.verdict_label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] font-semibold text-stone-500 pt-1">
              {studyResult.disclaimer}
            </p>
          </div>
        </section>
      )}

      {/* Historial de estudios guardados en la empresa */}
      {history.length > 0 && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-3 shadow-sm">
          <h3 className="text-base font-black text-stone-950 flex items-center gap-2">
            <History className="w-5 h-5 text-[#4A1942]" />
            Estudios anteriores guardados en {activeCompany?.name || "tu empresa"}
          </h3>
          <div className="divide-y divide-[#EFEAE3]">
            {history.slice(0, 5).map((h) => (
              <div key={h.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-black text-stone-900">{h.title}</p>
                  <p className="text-xs font-semibold text-stone-500">
                    {new Date(h.created_at).toLocaleDateString("es-ES")} · Top:{" "}
                    {(h.summary.top_3 || [])
                      .map((t) => `${t.name} (${formatEuro(t.net_annual_full_total)}/año)`)
                      .join(" · ")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
