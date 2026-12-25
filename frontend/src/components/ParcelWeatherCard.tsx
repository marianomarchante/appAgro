"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Loader2,
  MapPin,
  SprayCan,
  Sun,
  Wind,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatDateShort, formatNumber } from "@/lib/format";
import type {
  ParcelOverview,
  ParcelRainfallResponse,
  WeatherForecastResponse,
} from "@/types/agro";

function WeatherIcon({
  icon,
  className = "w-7 h-7",
}: {
  icon: string;
  className?: string;
}) {
  switch (icon) {
    case "sun":
      return <Sun className={`${className} text-amber-500`} />;
    case "cloud_sun":
      return <CloudSun className={`${className} text-amber-600`} />;
    case "cloud":
      return <Cloud className={`${className} text-stone-500`} />;
    case "fog":
      return <CloudFog className={`${className} text-stone-500`} />;
    case "rain":
      return <CloudDrizzle className={`${className} text-sky-700`} />;
    case "snow":
      return <CloudSnow className={`${className} text-sky-500`} />;
    case "storm":
      return <CloudLightning className={`${className} text-[#4A1942]`} />;
    default:
      return <CloudSun className={`${className} text-amber-600`} />;
  }
}

interface ParcelWeatherCardProps {
  parcels: ParcelOverview[];
  selectedParcelId: number | null;
  onSelectParcel: (parcelId: number | null, groupParcelIds?: number[]) => void;
}

interface WeatherParcelGroup {
  key: string;
  name: string;
  representativeId: number;
  parcelIds: number[];
  hasSigpac: boolean;
}

export function ParcelWeatherCard({
  parcels,
  selectedParcelId,
  onSelectParcel,
}: ParcelWeatherCardProps) {
  const [activeView, setActiveView] = useState<"forecast" | "rainfall">("forecast");

  const [forecast, setForecast] = useState<WeatherForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [rainfall, setRainfall] = useState<ParcelRainfallResponse | null>(null);
  const [rainfallLoading, setRainfallLoading] = useState<boolean>(false);
  const [rainfallError, setRainfallError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  // Agrupar parcelas con el mismo nombre identificativo para mostrar una sola opción
  const groupedParcels = useMemo<WeatherParcelGroup[]>(() => {
    const map = new Map<string, WeatherParcelGroup>();
    for (const p of parcels) {
      const cleanName = p.name.trim();
      const key = cleanName.toLowerCase();
      const hasGeo = Boolean(p.sigpac_geojson);
      const existing = map.get(key);
      if (existing) {
        existing.parcelIds.push(p.parcel_id);
        if (!existing.hasSigpac && hasGeo) {
          existing.representativeId = p.parcel_id;
          existing.hasSigpac = true;
        }
      } else {
        map.set(key, {
          key,
          name: cleanName,
          representativeId: p.parcel_id,
          parcelIds: [p.parcel_id],
          hasSigpac: hasGeo,
        });
      }
    }
    return Array.from(map.values());
  }, [parcels]);

  const effectiveParcelId =
    selectedParcelId ?? (groupedParcels.length > 0 ? groupedParcels[0].representativeId : null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const promise =
      effectiveParcelId !== null
        ? api.weatherForParcel(effectiveParcelId)
        : api.weatherForFarm();

    promise
      .then((res) => {
        if (active) setForecast(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "No se pudo cargar la previsión del tiempo."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [effectiveParcelId]);

  useEffect(() => {
    if (activeView !== "rainfall") return;
    let active = true;
    setRainfallLoading(true);
    setRainfallError(null);

    const promise =
      effectiveParcelId !== null
        ? api.rainfallForParcel(effectiveParcelId, 10)
        : api.rainfallForFarm(10);

    promise
      .then((res) => {
        if (!active) return;
        setRainfall(res);
        setSelectedYear((prev) =>
          prev !== null && res.available_years.includes(prev)
            ? prev
            : res.available_years[0] ?? null
        );
      })
      .catch((err) => {
        if (active) {
          setRainfallError(
            err instanceof Error
              ? err.message
              : "No se pudo cargar el histórico de precipitaciones."
          );
        }
      })
      .finally(() => {
        if (active) setRainfallLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeView, effectiveParcelId]);

  const activeYearData = useMemo(() => {
    if (!rainfall || rainfall.years.length === 0) return null;
    return rainfall.years.find((y) => y.year === selectedYear) ?? rainfall.years[0];
  }, [rainfall, selectedYear]);

  const annualSeriesAsc = useMemo(() => {
    if (!rainfall) return [];
    return [...rainfall.years].sort((a, b) => a.year - b.year);
  }, [rainfall]);

  const maxAnnualMm = useMemo(() => {
    if (!rainfall || rainfall.years.length === 0) return 100;
    return Math.max(
      100,
      rainfall.average_annual_mm,
      ...rainfall.years.map((y) => y.total_mm)
    );
  }, [rainfall]);

  const maxMonthlyMm = useMemo(() => {
    if (!activeYearData) return 40;
    const avgVals = (rainfall?.monthly_average ?? []).map((m) => m.avg_mm);
    return Math.max(
      40,
      ...activeYearData.monthly.map((m) => m.mm),
      ...avgVals
    );
  }, [activeYearData, rainfall?.monthly_average]);

  const locationMeta = activeView === "rainfall" && rainfall ? rainfall : forecast;

  return (
    <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
      {/* Cabecera, pestañas y ubicación */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
            {activeView === "rainfall" ? (
              <CloudRain className="w-6 h-6 text-sky-700" />
            ) : (
              <CloudSun className="w-6 h-6 text-[#4A1942]" />
            )}
            {activeView === "rainfall"
              ? "Precipitaciones en tus fincas por año"
              : "El tiempo en tus parcelas (7 días)"}
          </h3>
          {locationMeta && (
            <p className="text-xs sm:text-sm font-semibold text-stone-600 mt-0.5 flex flex-wrap items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#4A1942]" />
              <span>{locationMeta.location_label}</span>
              <span>· {locationMeta.elevation_m} m altitud</span>
              {locationMeta.location_source === "parcel_sigpac" ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#1E6B43] font-extrabold text-[11px]">
                  Coordenadas exactas SIGPAC
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-[#F3EFEA] text-stone-700 font-bold text-[11px]">
                  Zona del municipio (importa en SIGPAC para punto exacto)
                </span>
              )}
            </p>
          )}
        </div>

        {/* Selector de modo: Previsión 7 días vs Precipitaciones por año */}
        <div className="inline-flex rounded-2xl border-2 border-[#DFD6CC] bg-[#FAF8F5] p-1 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setActiveView("forecast")}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeView === "forecast"
                ? "bg-[#4A1942] text-white shadow-sm"
                : "text-stone-700 hover:bg-white"
            }`}
          >
            <CloudSun className="w-4 h-4" />
            Previsión 7 días
          </button>
          <button
            type="button"
            onClick={() => setActiveView("rainfall")}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeView === "rainfall"
                ? "bg-sky-700 text-white shadow-sm"
                : "text-stone-700 hover:bg-white"
            }`}
          >
            <CloudRain className="w-4 h-4" />
            Lluvias por año
          </button>
        </div>
      </div>

      {/* Selector rápido de parcela (una sola opción por grupo de parcelas) */}
      {groupedParcels.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {groupedParcels.map((g) => {
            const active =
              effectiveParcelId !== null && g.parcelIds.includes(effectiveParcelId);
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => onSelectParcel(g.representativeId, g.parcelIds)}
                className={`min-h-[40px] px-3.5 rounded-full text-xs sm:text-sm font-extrabold border-2 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-[#FEF9E7]"
                }`}
              >
                {g.hasSigpac && <MapPin className="w-3.5 h-3.5 text-[#F2C94C]" />}
                {g.name}
              </button>
            );
          })}
        </div>
      )}

      {activeView === "forecast" ? (
        loading && !forecast ? (
          <div className="py-10 flex items-center justify-center gap-2 text-stone-700 font-bold">
            <Loader2 className="w-6 h-6 animate-spin text-[#4A1942]" />
            Consultando previsión agrícola en Open-Meteo...
          </div>
        ) : error ? (
          <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 text-sm font-bold text-[#B91C1C]">
            {error}
          </div>
        ) : forecast ? (
          <>
            {/* Tiempo actual + Semáforo de Sulfatado */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <WeatherIcon icon={forecast.current.icon} className="w-12 h-12 shrink-0" />
                  <div>
                    <p className="text-3xl font-black text-stone-950">
                      {forecast.current.temp_c} °C
                    </p>
                    <p className="text-sm font-extrabold text-stone-700">
                      {forecast.current.description}
                    </p>
                  </div>
                </div>
                <div className="text-right text-xs font-bold text-stone-700 space-y-1">
                  <p className="inline-flex items-center gap-1 justify-end">
                    <Wind className="w-3.5 h-3.5 text-[#4A1942]" />
                    {forecast.current.wind_kmh} km/h
                  </p>
                  <p className="inline-flex items-center gap-1 justify-end block">
                    <Droplets className="w-3.5 h-3.5 text-sky-700" />
                    Humedad {forecast.current.humidity_pct}%
                  </p>
                  <p className="text-stone-600">
                    Lluvia 7d: <strong>{forecast.summary_7d.total_rain_mm} mm</strong>
                  </p>
                </div>
              </div>

              {/* Semáforo de Sulfatado / Tratamientos */}
              <div
                className={`md:col-span-7 rounded-2xl p-4 border-2 flex items-start gap-3 ${
                  forecast.spray_window.status === "apto"
                    ? "bg-emerald-50 border-[#1E6B43] text-emerald-950"
                    : forecast.spray_window.status === "precaucion"
                    ? "bg-[#FEF9E7] border-[#E5C158] text-stone-950"
                    : "bg-red-50 border-red-300 text-red-950"
                }`}
              >
                <SprayCan className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-black text-base">{forecast.spray_window.label}</p>
                  <p className="text-xs sm:text-sm font-semibold leading-snug">
                    {forecast.spray_window.reason}
                  </p>
                  <p className="text-xs font-extrabold opacity-80">
                    Agua que pide el cultivo (ET0 media): {forecast.summary_7d.avg_et0_mm} mm/día
                  </p>
                </div>
              </div>
            </div>

            {/* Alertas de campo (Helada, Lluvia/barro, Viento fuerte, Riego) */}
            {forecast.alerts.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {forecast.alerts.map((al) => (
                  <div
                    key={al.title}
                    className={`rounded-2xl p-3 border-2 flex items-start gap-2.5 ${
                      al.level === "alta"
                        ? "bg-red-50 border-red-300 text-red-950"
                        : "bg-[#FEF9E7] border-[#E5C158] text-stone-900"
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
                    <div>
                      <p className="text-sm font-black">{al.title}</p>
                      <p className="text-xs font-semibold">{al.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Previsión 7 días */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {forecast.daily.map((d) => (
                <div
                  key={d.date}
                  className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-3 flex flex-col items-center text-center gap-1.5"
                >
                  <p className="text-xs font-black text-[#4A1942]">
                    {d.weekday}{" "}
                    <span className="font-semibold text-stone-500">{d.day_short}</span>
                  </p>
                  <WeatherIcon icon={d.icon} className="w-7 h-7" />
                  <p className="text-sm font-black text-stone-950">
                    {Math.round(d.temp_max)}°{" "}
                    <span className="text-stone-500 font-bold">/ {Math.round(d.temp_min)}°</span>
                  </p>
                  <p
                    className={`text-xs font-extrabold ${
                      d.rain_mm >= 2 ? "text-sky-800" : "text-stone-600"
                    }`}
                  >
                    {d.rain_mm > 0 ? `${d.rain_mm} mm (${d.rain_prob_pct}%)` : "Sin lluvia"}
                  </p>
                  <p className="text-[11px] font-bold text-stone-600">
                    Viento {Math.round(d.wind_max_kmh)} km/h
                  </p>
                </div>
              ))}
            </div>

            <p className="text-[11px] font-semibold text-stone-500">
              Fuente gratuita: {forecast.source}
            </p>
          </>
        ) : null
      ) : rainfallLoading && !rainfall ? (
        <div className="py-10 flex items-center justify-center gap-2 text-stone-700 font-bold">
          <Loader2 className="w-6 h-6 animate-spin text-sky-700" />
          Consultando histórico de precipitaciones de los últimos 10 años...
        </div>
      ) : rainfallError ? (
        <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 text-sm font-bold text-[#B91C1C]">
          {rainfallError}
        </div>
      ) : rainfall && activeYearData ? (
        <div className="space-y-5">
          {/* Selector de año */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold uppercase tracking-wide text-stone-600 inline-flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5 text-sky-700" />
                Año:
              </span>
              {rainfall.available_years.map((yr) => {
                const isSelected = yr === activeYearData.year;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSelectedYear(yr)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-black border-2 cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-sky-700 text-white border-sky-700"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-sky-50"
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
            {rainfallLoading && (
              <span className="text-xs font-bold text-sky-700 inline-flex items-center gap-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Actualizando finca...
              </span>
            )}
          </div>

          {/* 4 KPIs del año seleccionado */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="bg-sky-50 border-2 border-sky-200 rounded-2xl p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-sky-900">
                Lluvia en {activeYearData.year}
                {activeYearData.is_partial ? " (acumulado)" : ""}
              </p>
              <p className="text-2xl font-black text-stone-950 mt-0.5">
                {formatNumber(activeYearData.total_mm, 1)}{" "}
                <span className="text-sm font-extrabold text-sky-800">L/m²</span>
              </p>
              <p
                className={`text-xs font-extrabold mt-1 ${
                  activeYearData.diff_vs_avg_pct >= 0 ? "text-[#1E6B43]" : "text-[#B91C1C]"
                }`}
              >
                {activeYearData.diff_vs_avg_pct >= 0 ? "+" : ""}
                {formatNumber(activeYearData.diff_vs_avg_pct, 1)}% vs media
                {activeYearData.is_partial ? " a estas fechas" : ""}
              </p>
            </div>

            <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-600">
                Media anual histórica
              </p>
              <p className="text-2xl font-black text-stone-950 mt-0.5">
                {formatNumber(rainfall.average_annual_mm, 1)}{" "}
                <span className="text-sm font-extrabold text-stone-600">L/m²</span>
              </p>
              <p className="text-xs font-semibold text-stone-600 mt-1">
                1 mm = 1 litro por m²
              </p>
            </div>

            <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-600">
                Días con lluvia
              </p>
              <p className="text-2xl font-black text-stone-950 mt-0.5">
                {activeYearData.rainy_days}{" "}
                <span className="text-sm font-extrabold text-stone-600">días</span>
              </p>
              <p className="text-xs font-semibold text-stone-600 mt-1">
                {activeYearData.heavy_rain_days} día(s) con ≥ 10 L/m²
              </p>
            </div>

            <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-600">
                Día más lluvioso
              </p>
              <p className="text-2xl font-black text-stone-950 mt-0.5">
                {formatNumber(activeYearData.max_day_mm, 1)}{" "}
                <span className="text-sm font-extrabold text-stone-600">L/m²</span>
              </p>
              <p className="text-xs font-semibold text-stone-600 mt-1">
                {activeYearData.max_day_date
                  ? formatDateShort(activeYearData.max_day_date)
                  : "Sin registros"}
              </p>
            </div>
          </div>

          {/* Gráfico 1: Desglose mes a mes del año seleccionado (Ene–Dic) */}
          <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-black text-stone-950">
                Lluvia mes a mes en {activeYearData.year} (L/m² · mm)
              </p>
              <span className="text-[11px] font-bold text-stone-600 inline-flex items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block" />
                  {activeYearData.year}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-[#4A1942] inline-block" />
                  Media mensual
                </span>
              </span>
            </div>

            <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end h-44 pt-4">
              {activeYearData.monthly.map((m, idx) => {
                const avgVal = rainfall.monthly_average[idx]?.avg_mm ?? 0;
                const barPct = m.mm > 0 ? Math.max(5, Math.round((m.mm / maxMonthlyMm) * 100)) : 2;
                const avgPct = Math.min(100, Math.round((avgVal / maxMonthlyMm) * 100));
                return (
                  <div
                    key={m.month}
                    className="flex flex-col items-center justify-end h-full gap-1"
                    title={`${m.label} ${activeYearData.year}: ${m.mm} L/m² (${m.rainy_days} días de lluvia) · Media histórica: ${avgVal} L/m²`}
                  >
                    <span className="text-[10px] sm:text-xs font-black text-sky-900">
                      {m.mm >= 1 ? Math.round(m.mm) : m.mm > 0 ? m.mm : "0"}
                    </span>
                    <div className="relative w-full max-w-[34px] flex-1 flex items-end justify-center">
                      {avgVal > 0 && (
                        <div
                          className="absolute left-0 right-0 border-t-2 border-dashed border-[#4A1942]/80 pointer-events-none z-10"
                          style={{ bottom: `${avgPct}%` }}
                        />
                      )}
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          m.mm > 0 ? "bg-sky-600" : "bg-stone-200"
                        }`}
                        style={{ height: `${barPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] sm:text-xs font-extrabold text-stone-700">
                      {m.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gráfico 2: Comparativa anual (últimos 10 años, clicable para cambiar de año) */}
          <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-black text-stone-950">
                Comparativa por años (pulsa un año para ver sus meses)
              </p>
              <span className="text-[11px] font-bold text-[#4A1942]">
                Media: {formatNumber(rainfall.average_annual_mm, 0)} L/m²
              </span>
            </div>

            <div className="relative pt-5">
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-[#4A1942]/70 pointer-events-none z-10"
                style={{
                  bottom: `${Math.min(
                    88,
                    Math.max(12, Math.round((rainfall.average_annual_mm / maxAnnualMm) * 74) + 14)
                  )}%`,
                }}
              />
              <div
                className="grid gap-1.5 sm:gap-2 items-end h-36"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, annualSeriesAsc.length)}, minmax(0, 1fr))`,
                }}
              >
                {annualSeriesAsc.map((yr) => {
                  const isSelected = yr.year === activeYearData.year;
                  const barPct =
                    yr.total_mm > 0
                      ? Math.max(8, Math.round((yr.total_mm / maxAnnualMm) * 100))
                      : 4;
                  return (
                    <button
                      key={yr.year}
                      type="button"
                      onClick={() => setSelectedYear(yr.year)}
                      className="flex flex-col items-center justify-end h-full gap-1 cursor-pointer group"
                      title={`${yr.year}: ${yr.total_mm} L/m² (${yr.rainy_days} días de lluvia)`}
                    >
                      <span
                        className={`text-[10px] sm:text-xs font-black ${
                          isSelected ? "text-[#4A1942]" : "text-stone-600"
                        }`}
                      >
                        {Math.round(yr.total_mm)}
                      </span>
                      <div className="w-full max-w-[38px] flex-1 flex items-end justify-center">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isSelected
                              ? "bg-[#4A1942]"
                              : "bg-sky-400 group-hover:bg-sky-600"
                          }`}
                          style={{ height: `${barPct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[10px] sm:text-xs font-extrabold ${
                          isSelected ? "text-[#4A1942] underline" : "text-stone-700"
                        }`}
                      >
                        {yr.year}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-[11px] font-semibold text-stone-500">
            Fuente gratuita: {rainfall.source} · Datos diarios acumulados en L/m² (mm) para las coordenadas de la finca.
          </p>
        </div>
      ) : null}
    </section>
  );
}
