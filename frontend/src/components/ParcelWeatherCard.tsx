"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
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
import type { ParcelOverview, WeatherForecastResponse } from "@/types/agro";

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
  onSelectParcel: (parcelId: number | null) => void;
}

export function ParcelWeatherCard({
  parcels,
  selectedParcelId,
  onSelectParcel,
}: ParcelWeatherCardProps) {
  const [forecast, setForecast] = useState<WeatherForecastResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const promise =
      selectedParcelId !== null
        ? api.weatherForParcel(selectedParcelId)
        : parcels.length > 0
        ? api.weatherForParcel(parcels[0].parcel_id)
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
  }, [selectedParcelId, parcels]);

  const effectiveParcelId =
    selectedParcelId ?? (parcels.length > 0 ? parcels[0].parcel_id : null);

  return (
    <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
      {/* Cabecera y selector de parcela */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
            <CloudSun className="w-6 h-6 text-[#4A1942]" />
            El tiempo en tus parcelas (7 días)
          </h3>
          {forecast && (
            <p className="text-xs sm:text-sm font-semibold text-stone-600 mt-0.5 flex flex-wrap items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#4A1942]" />
              <span>{forecast.location_label}</span>
              <span>· {forecast.elevation_m} m altitud</span>
              {forecast.location_source === "parcel_sigpac" ? (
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
      </div>

      {/* Selector rápido de parcela */}
      {parcels.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {parcels.map((p) => {
            const active = p.parcel_id === effectiveParcelId;
            return (
              <button
                key={p.parcel_id}
                type="button"
                onClick={() => onSelectParcel(p.parcel_id)}
                className={`min-h-[40px] px-3.5 rounded-full text-xs sm:text-sm font-extrabold border-2 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-[#FEF9E7]"
                }`}
              >
                {p.sigpac_geojson && <MapPin className="w-3.5 h-3.5 text-[#F2C94C]" />}
                {p.name}
              </button>
            );
          })}
        </div>
      )}

      {loading && !forecast ? (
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
      ) : null}
    </section>
  );
}
