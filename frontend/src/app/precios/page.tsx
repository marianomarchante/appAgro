"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Compass,
  Globe,
  Loader2,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type {
  MarketExplainResponse,
  MarketPriceResponse,
  MarketProductMeta,
} from "@/types/agro";

function formatPriceUnit(value: number, unit: string): string {
  const decimals = unit === "€/kg" ? 2 : unit === "€/hl" ? 1 : 0;
  const formatted = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
  return `${formatted} ${unit}`;
}

export default function PreciosPage() {
  const { activeCompany } = useAuth();
  const [products, setProducts] = useState<MarketProductMeta[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("uva_vinificacion");
  const [years, setYears] = useState<number>(10);
  const [data, setData] = useState<MarketPriceResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [explaining, setExplaining] = useState<boolean>(false);
  const [explanation, setExplanation] = useState<MarketExplainResponse | null>(null);

  useEffect(() => {
    Promise.all([
      api.listMarketProducts().catch(() => []),
      api.listParcels().catch(() => []),
    ]).then(([prods, parcels]) => {
      setProducts(prods);
      if (parcels.length > 0 && prods.length > 0) {
        const cropText = parcels
          .map((p) => (p.crop_type || "").toLowerCase())
          .join(" ");
        const matchOrder: Array<[RegExp, string]> = [
          [/pistach/, "pistacho"],
          [/almendr/, "almendra"],
          [/oliv|aceitun/, "aceite_oliva_aove"],
          [/cebad/, "cebada"],
          [/trigo/, "trigo_blando"],
          [/ma[ií]z/, "maiz"],
          [/avena/, "avena"],
          [/girasol/, "girasol"],
          [/viñ|vin|uva/, "uva_vinificacion"],
        ];
        const available = new Set(prods.map((p) => p.key));
        for (const [rx, key] of matchOrder) {
          if (rx.test(cropText) && available.has(key)) {
            setSelectedKey(key);
            break;
          }
        }
      }
    });
  }, []);

  async function loadPrices(key: string, numYears: number, forceRefresh = false) {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setExplanation(null);
    try {
      const res = await api.getMarketPrices(key, numYears, forceRefresh);
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo consultar la evolución de precios."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadPrices(selectedKey, years, false);
  }, [selectedKey, years]);

  async function handleExplain() {
    if (!data) return;
    setExplaining(true);
    try {
      const res = await api.explainMarketPrices({
        product_name: data.product.name,
        unit: data.product.unit,
        stats: data.stats as unknown as Record<string, unknown>,
        series: data.series as unknown as Array<Record<string, unknown>>,
      });
      setExplanation(res);
    } catch {
      // silencioso
    } finally {
      setExplaining(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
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
            <TrendingUp className="w-8 h-8 text-[#4A1942]" />
            Evolución de precios agrarios
          </h2>
          <p className="text-base text-stone-700 font-semibold mt-1">
            Consulta cómo han subido y bajado los precios en España durante los últimos años antes de hacer números.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl border-2 border-[#DFD6CC] bg-white p-1">
            {[5, 10].map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setYears(y)}
                className={`px-3 py-1.5 rounded-lg text-sm font-extrabold cursor-pointer ${
                  years === y
                    ? "bg-[#4A1942] text-white"
                    : "text-stone-700 hover:bg-[#F3EFEA]"
                }`}
              >
                {y} años
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => loadPrices(selectedKey, years, true)}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#DFD6CC] hover:border-[#4A1942] text-stone-900 font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Consultar de nuevo las APIs oficiales europeas"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            Actualizar
          </button>
        </div>
      </section>

      {/* Selector táctil grande de productos agrarios */}
      <section className="flex flex-wrap gap-2">
        {products.map((p) => {
          const active = p.key === selectedKey;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => setSelectedKey(p.key)}
              className={`min-h-[46px] px-4 rounded-full font-extrabold text-sm border-2 transition-colors cursor-pointer ${
                active
                  ? "bg-[#4A1942] text-white border-[#4A1942] shadow-sm"
                  : "bg-white text-stone-900 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              {p.short_name}
            </button>
          );
        })}
      </section>

      {loading && !data ? (
        <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-stone-700">
          <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
          <p className="font-extrabold">Consultando precios oficiales de España (UE / Eurostat)...</p>
        </div>
      ) : error ? (
        <div className="bg-red-50 border-2 border-red-400 rounded-2xl p-5 text-red-950 font-bold">
          {error}
        </div>
      ) : data ? (
        <>
          {/* Tarjeta principal con fuente transparente + 4 cifras clave */}
          <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wide text-[#4A1942]">
                  {data.product.category} · España
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-stone-950 mt-0.5">
                  {data.product.name}
                </h3>
                <p className="text-sm font-semibold text-stone-600 mt-1">
                  {data.product.note}
                </p>
              </div>

              <div className="flex flex-col items-end gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                    data.data_mode === "live"
                      ? "bg-emerald-50 text-[#1E6B43] border-emerald-300"
                      : "bg-[#FEF9E7] text-amber-950 border-[#E5C158]"
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  {data.data_mode === "live" ? "Datos en vivo UE" : "Referencia MAPA/Eurostat"}
                </span>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                    data.stats.stability_label === "Estable"
                      ? "bg-emerald-100 text-[#1E6B43]"
                      : data.stats.stability_label === "Sube y baja"
                      ? "bg-[#FEF9E7] text-amber-950"
                      : "bg-red-100 text-[#B91C1C]"
                  }`}
                >
                  Precio: {data.stats.stability_label}
                </span>
              </div>
            </div>

            {/* 4 cifras grandes y claras */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#4A1942] text-white rounded-2xl p-4">
                <span className="text-xs font-extrabold text-[#F2C94C]">
                  Último dato ({data.stats.last_year})
                </span>
                <p className="text-2xl font-black mt-1">
                  {formatPriceUnit(data.stats.last_price, data.product.unit)}
                </p>
                <p className="text-xs font-bold text-purple-100 mt-1 inline-flex items-center gap-1">
                  {data.stats.yoy_change_pct >= 0 ? (
                    <ArrowUpRight className="w-4 h-4 text-[#F2C94C]" />
                  ) : (
                    <ArrowDownRight className="w-4 h-4 text-red-300" />
                  )}
                  {data.stats.yoy_change_pct >= 0 ? "+" : ""}
                  {data.stats.yoy_change_pct}% frente al año anterior
                </p>
              </div>

              <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4">
                <span className="text-xs font-extrabold text-stone-600">
                  Media de {data.series.length} años
                </span>
                <p className="text-2xl font-black text-stone-950 mt-1">
                  {formatPriceUnit(data.stats.avg_price, data.product.unit)}
                </p>
                <p className="text-xs font-bold text-stone-600 mt-1">
                  Referencia prudente para echar cuentas
                </p>
              </div>

              <div className="bg-red-50 border-2 border-red-200 rounded-2xl p-4">
                <span className="text-xs font-extrabold text-[#B91C1C]">
                  Peor año ({data.stats.min_year})
                </span>
                <p className="text-2xl font-black text-[#B91C1C] mt-1">
                  {formatPriceUnit(data.stats.min_price, data.product.unit)}
                </p>
                <p className="text-xs font-bold text-red-900 mt-1">
                  Cayó un {data.stats.worst_year_drop_pct}% bajo la media
                </p>
              </div>

              <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4">
                <span className="text-xs font-extrabold text-[#1E6B43]">
                  Mejor año ({data.stats.max_year})
                </span>
                <p className="text-2xl font-black text-[#1E6B43] mt-1">
                  {formatPriceUnit(data.stats.max_price, data.product.unit)}
                </p>
                <p className="text-xs font-bold text-emerald-900 mt-1">
                  Techo histórico del periodo
                </p>
              </div>
            </div>

            {/* Gráfico limpio de evolución anual */}
            <div className="pt-2">
              <div className="w-full h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series} margin={{ top: 14, right: 16, left: 0, bottom: 5 }}>
                    <defs>
                      <linearGradient id="uvaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4A1942" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#4A1942" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E7E0D8" />
                    <XAxis
                      dataKey="year"
                      tick={{ fill: "#1C1917", fontSize: 13, fontWeight: 700 }}
                    />
                    <YAxis
                      tick={{ fill: "#57534E", fontSize: 12, fontWeight: 700 }}
                      domain={["auto", "auto"]}
                    />
                    <Tooltip
                      formatter={(val) =>
                        formatPriceUnit(Number(val), data.product.unit)
                      }
                      labelFormatter={(yr) => `Campaña ${yr}`}
                    />
                    <ReferenceLine
                      y={data.stats.avg_price}
                      stroke="#D4A72C"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      label={{
                        value: `Media: ${formatPriceUnit(data.stats.avg_price, data.product.unit)}`,
                        position: "insideTopRight",
                        fill: "#854D0E",
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="price"
                      name={data.product.short_name}
                      stroke="#4A1942"
                      strokeWidth={3.5}
                      fill="url(#uvaFill)"
                      dot={{ r: 4, fill: "#4A1942" }}
                      activeDot={{ r: 7, fill: "#F2C94C", stroke: "#4A1942", strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs font-semibold text-stone-500 mt-2">
                Fuente: {data.source_label}
              </p>
            </div>

            {/* Acciones directas: llevar el mal año real al simulador + explicación clara */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-[#EFEAE3]">
              {activeCompany?.enable_decisions && (
                <Link
                  href={`/simuladores?tab=mechanize&drop=${data.stats.worst_year_drop_pct}`}
                  className="flex-1 min-h-[54px] px-5 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-base inline-flex items-center justify-center gap-2 shadow-sm"
                >
                  <Compass className="w-5 h-5" />
                  Probar una caída de -{data.stats.worst_year_drop_pct}% en Tus decisiones
                </Link>
              )}

              <button
                type="button"
                disabled={explaining}
                onClick={handleExplain}
                className="min-h-[54px] px-5 rounded-2xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {explaining ? (
                  <Loader2 className="w-5 h-5 animate-spin text-[#F2C94C]" />
                ) : (
                  <Sparkles className="w-5 h-5 text-[#F2C94C]" />
                )}
                ¿Qué significa para mi finca?
              </button>
            </div>
          </section>

          {/* Explicación en lenguaje llano de Gemini */}
          {explanation && (
            <section className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xl font-black text-[#4A1942]">
                  {explanation.summary.titular}
                </h4>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#F3EFEA] text-[#4A1942]">
                  {explanation.ai_mode === "gemini"
                    ? `Gemini (${explanation.model_used})`
                    : "Resumen rápido"}
                </span>
              </div>
              <p className="text-base font-semibold text-stone-900 leading-relaxed">
                {explanation.summary.lectura}
              </p>
              <div className="bg-[#FEF9E7] border border-[#E5C158] rounded-2xl p-4">
                <p className="text-sm font-black text-stone-950 mb-1">
                  Cómo usarlo al decidir
                </p>
                <p className="text-sm sm:text-base font-semibold text-stone-800">
                  {explanation.summary.para_decidir}
                </p>
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
