"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Droplets,
  ExternalLink,
  FlaskConical,
  Inbox,
  Leaf,
  Loader2,
  Wheat,
  Wrench,
  X,
} from "lucide-react";
import type { ParcelActivitiesSummary, PlannedTask, PlannedTaskKind } from "@/types/agro";
import { formatDateShort, formatEuro, formatNumber } from "@/lib/format";

const MONTHS_ES_SHORT = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

const KIND_META: Record<
  PlannedTaskKind,
  {
    label: string;
    badgeCls: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  labor: {
    label: "Labor",
    badgeCls: "bg-purple-100 text-[#4A1942] border-purple-300",
    icon: Wrench,
  },
  tratamiento: {
    label: "Tratamiento",
    badgeCls: "bg-amber-100 text-amber-950 border-amber-300",
    icon: FlaskConical,
  },
  abonado: {
    label: "Abonado",
    badgeCls: "bg-emerald-100 text-[#1E6B43] border-emerald-300",
    icon: Leaf,
  },
  riego: {
    label: "Riego",
    badgeCls: "bg-sky-100 text-sky-900 border-sky-300",
    icon: Droplets,
  },
  cosecha: {
    label: "Cosecha",
    badgeCls: "bg-orange-100 text-orange-950 border-orange-300",
    icon: Wheat,
  },
};

function formatHalfHour(hours: number): string {
  return Number.isInteger(hours)
    ? `${hours} h`
    : `${hours.toFixed(1).replace(".", ",")} h`;
}

interface ParcelActivitiesDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  loading: boolean;
  items: PlannedTask[];
  summary: ParcelActivitiesSummary | null;
  onClose: () => void;
}

export function ParcelActivitiesDrawer({
  open,
  title,
  subtitle,
  loading,
  items,
  summary,
  onClose,
}: ParcelActivitiesDrawerProps) {
  const [kindFilter, setKindFilter] = useState<string>("todos");

  useEffect(() => {
    if (!open) return;
    setKindFilter("todos");
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const filteredItems = useMemo(() => {
    if (kindFilter === "todos") return items;
    return items.filter((item) => item.task_kind === kindFilter);
  }, [items, kindFilter]);

  if (!open) return null;

  const totalLabores = summary
    ? summary.labores + summary.abonados + summary.riegos + summary.cosechas
    : items.filter((i) => i.task_kind !== "tratamiento").length;
  const totalTratamientos = summary
    ? summary.tratamientos
    : items.filter((i) => i.task_kind === "tratamiento").length;
  const totalHours = summary
    ? summary.total_hours
    : items.reduce((acc, i) => acc + (i.estimated_hours || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/60 flex justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Labores y tratamientos de ${title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full flex flex-col shadow-2xl border-l-2 border-[#DFD6CC]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div className="p-4 sm:p-5 bg-[#1E6B43] text-white flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#F2C94C]">
              Labores y tratamientos (Cuaderno + Planing)
            </p>
            <h2 className="text-xl font-black mt-0.5">{title}</h2>
            {subtitle && <p className="text-sm text-emerald-100 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-[#165334] hover:bg-[#12452B] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Cerrar labores y tratamientos"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Resumen rápido */}
        <div className="grid grid-cols-3 gap-2.5 p-4 bg-[#FAF8F5] border-b-2 border-[#DFD6CC]">
          <div className="bg-purple-50 border border-purple-200 rounded-xl p-2.5">
            <span className="text-[11px] font-extrabold text-[#4A1942]">Labores y otros</span>
            <p className="text-lg font-black text-[#4A1942]">{totalLabores}</p>
          </div>
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5">
            <span className="text-[11px] font-extrabold text-amber-900">Tratamientos</span>
            <p className="text-lg font-black text-amber-950">{totalTratamientos}</p>
          </div>
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5">
            <span className="text-[11px] font-extrabold text-[#1E6B43]">Horas totales</span>
            <p className="text-lg font-black text-[#1E6B43]">{formatNumber(totalHours, 1)} h</p>
          </div>
        </div>

        {/* Filtros por tipo */}
        <div className="px-4 py-2.5 bg-white border-b border-[#EFEAE3] flex flex-wrap gap-1.5">
          {[
            { key: "todos", label: `Todo (${items.length})` },
            { key: "labor", label: "Labores" },
            { key: "tratamiento", label: "Tratamientos" },
            { key: "abonado", label: "Abonados" },
            { key: "riego", label: "Riegos" },
            { key: "cosecha", label: "Cosechas" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setKindFilter(tab.key)}
              className={`min-h-[32px] px-2.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                kindFilter === tab.key
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-[#FAF8F5] text-stone-700 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Listado */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-stone-700 gap-2">
              <Loader2 className="w-8 h-8 animate-spin text-[#1E6B43]" />
              <p className="font-bold">Cargando labores y tratamientos...</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-stone-700 font-bold">
                No hay labores ni tratamientos registrados en este apartado todavía.
              </p>
              <p className="text-xs font-semibold text-stone-500">
                Todo lo que registres en Inicio, confirmes en Cuentas, anotes en el Cuaderno Digital o programes en el Planing aparecerá aquí automáticamente.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const meta = KIND_META[item.task_kind] || KIND_META.labor;
              const Icon = meta.icon;
              const dateLabel = item.entry_date
                ? formatDateShort(item.entry_date)
                : `${MONTHS_ES_SHORT[(item.month || 1) - 1]} ${item.campaign_year}`;
              const cardBg =
                item.source_type === "cuaderno"
                  ? "bg-emerald-50/40 border-emerald-200"
                  : item.pending_confirmation
                  ? "bg-[#FEF9E7] border-[#E5C158]"
                  : item.source_type === "registro"
                  ? "bg-sky-50/40 border-sky-200"
                  : "bg-white border-[#DFD6CC]";
              return (
                <div
                  key={item.uid || `${item.source_type}-${item.id}`}
                  className={`border-2 rounded-xl p-3.5 space-y-1.5 ${cardBg}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-stone-700 bg-white border border-[#DFD6CC] px-2 py-0.5 rounded-md">
                        {dateLabel}
                      </span>
                      <span
                        className={`text-xs font-black px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${meta.badgeCls}`}
                      >
                        <Icon className="w-3 h-3" />
                        {meta.label}
                      </span>
                      {item.source_type === "cuaderno" ? (
                        <span className="text-xs font-black px-2 py-0.5 rounded-md border bg-emerald-100 text-[#1E6B43] border-emerald-300 inline-flex items-center gap-1">
                          <BookOpen className="w-3 h-3" />
                          Cuaderno CUE
                        </span>
                      ) : item.source_type === "registro" ? (
                        <span
                          className={`text-xs font-black px-2 py-0.5 rounded-md border inline-flex items-center gap-1 ${
                            item.pending_confirmation
                              ? "bg-amber-100 text-amber-950 border-amber-300"
                              : "bg-sky-100 text-sky-900 border-sky-300"
                          }`}
                        >
                          {item.pending_confirmation ? (
                            <>
                              <Inbox className="w-3 h-3" />
                              Pendiente en Cuentas
                            </>
                          ) : (
                            item.source_label
                          )}
                        </span>
                      ) : (
                        <span className="text-xs font-extrabold px-2 py-0.5 rounded-md border bg-stone-100 text-stone-700 border-stone-300 inline-flex items-center gap-1">
                          <CalendarDays className="w-3 h-3" />
                          Planing ({item.status === "hecha" ? "Hecha" : "Prevista"})
                        </span>
                      )}
                    </div>

                    {item.status === "hecha" && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-black text-[#1E6B43]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Realizada
                      </span>
                    )}
                  </div>

                  <p className="font-extrabold text-stone-950 text-base break-words">
                    {item.title}
                  </p>

                  {item.product_or_detail && (
                    <p className="text-xs font-bold text-stone-700">{item.product_or_detail}</p>
                  )}

                  {item.notes && (
                    <p className="text-xs font-semibold text-stone-600">{item.notes}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-bold text-stone-600">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {item.estimated_hours ? (
                        <span className="inline-flex items-center gap-1 text-[#4A1942] font-extrabold">
                          <Clock className="w-3.5 h-3.5" />
                          {formatHalfHour(item.estimated_hours)}
                        </span>
                      ) : null}
                      {item.amount_eur && item.amount_eur > 0 ? (
                        <span
                          className={`font-black ${
                            item.tx_type === "ingreso" ? "text-[#1E6B43]" : "text-stone-800"
                          }`}
                        >
                          {item.tx_type === "ingreso" ? "+" : ""}
                          {formatEuro(item.amount_eur, Number.isInteger(item.amount_eur) ? 0 : 2)}
                        </span>
                      ) : null}
                    </div>

                    <Link
                      href={
                        item.source_type === "cuaderno"
                          ? "/cuaderno"
                          : item.source_type === "planing"
                          ? "/planing"
                          : "/cuentas"
                      }
                      className="text-[#4A1942] hover:underline inline-flex items-center gap-1 font-extrabold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {item.source_type === "cuaderno"
                        ? "Abrir en CUE"
                        : item.source_type === "planing"
                        ? "Abrir Planing"
                        : item.pending_confirmation
                        ? "Confirmar en Cuentas"
                        : "Ver en Cuentas"}
                    </Link>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pie con accesos rápidos */}
        <div className="p-3.5 bg-[#FAF8F5] border-t-2 border-[#DFD6CC] flex flex-wrap gap-2">
          <Link
            href="/cuaderno"
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#1E6B43] hover:bg-[#165334] text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5"
          >
            <BookOpen className="w-4 h-4" />
            Cuaderno Digital
          </Link>
          <Link
            href="/planing"
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5"
          >
            <CalendarDays className="w-4 h-4 text-[#F2C94C]" />
            Planing mensual
          </Link>
        </div>
      </div>
    </div>
  );
}
