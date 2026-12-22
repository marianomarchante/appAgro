"use client";

import React from "react";
import { Printer, X } from "lucide-react";
import type { SummarySheetData } from "@/types/agro";

interface DecisionSummarySheetProps {
  open: boolean;
  farmerName: string;
  sheet: SummarySheetData;
  onClose: () => void;
}

export function DecisionSummarySheet({
  open,
  farmerName,
  sheet,
  onClose,
}: DecisionSummarySheetProps) {
  if (!open) return null;

  const today = new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  const freeHours = sheet.monthly_hours?.[0]?.free_hours || 60;
  const maxHours = Math.max(
    freeHours * 1.25,
    ...(sheet.monthly_hours || []).map((m) => m.hours)
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/70 overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Hoja de resumen para enseñar"
    >
      <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border-2 border-[#DFD6CC] p-6 sm:p-8 space-y-6 my-4 print-sheet">
        {/* Barra de acciones (oculta al imprimir) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#EFEAE3] no-print">
          <span className="text-sm font-extrabold text-[#4A1942]">
            Hoja de resumen para hablarlo en casa, con la gestoría o el banco
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Imprimir / Guardar PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-11 h-11 rounded-xl border-2 border-[#DFD6CC] hover:bg-[#F3EFEA] flex items-center justify-center cursor-pointer"
              aria-label="Cerrar resumen"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cabecera de hoja A4 */}
        <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-stone-600">
          <span className="font-black text-[#4A1942] text-base">AgroCopiloto</span>
          <span>
            Resumen de {farmerName} · {today}
          </span>
        </div>

        {/* Titular y conclusión */}
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-black text-stone-950 leading-tight">
            {sheet.question_title}
          </h2>
          <p className="text-base text-stone-800 font-semibold leading-relaxed">
            {sheet.lead}
          </p>
        </div>

        {/* Dos columnas: El dinero | El trabajo mes a mes */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="space-y-3">
            <h3 className="text-base font-black text-stone-950">El dinero</h3>
            <div className="divide-y divide-[#EFEAE3] border-t border-b border-[#EFEAE3]">
              {sheet.money_rows.map((row) => (
                <div
                  key={row.label}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm sm:text-base"
                >
                  <span
                    className={
                      row.highlight
                        ? "font-black text-stone-950"
                        : "font-semibold text-stone-700"
                    }
                  >
                    {row.label}
                  </span>
                  <span
                    className={`font-black shrink-0 ${
                      row.negative
                        ? "text-[#B91C1C]"
                        : row.highlight
                        ? "text-[#1E6B43]"
                        : "text-stone-950"
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-base font-black text-stone-950">
              El trabajo de {farmerName}, hoy
            </h3>
            <div className="relative pt-6 pb-1">
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-[#4A1942]"
                style={{
                  bottom: `${Math.min(90, (freeHours / maxHours) * 100)}%`,
                }}
              >
                <span className="text-xs font-extrabold text-stone-800 bg-white px-1 -top-5 relative">
                  Tus horas libres: {freeHours} h
                </span>
              </div>

              <div className="grid grid-cols-12 gap-1 items-end h-36">
                {sheet.monthly_hours.map((m) => {
                  const pct = Math.max(8, Math.round((m.hours / maxHours) * 100));
                  return (
                    <div
                      key={m.key}
                      className="flex flex-col items-center justify-end h-full gap-1"
                    >
                      <span className="text-[11px] font-black text-[#B91C1C]">
                        {m.overloaded ? Math.round(m.hours) : ""}
                      </span>
                      <div
                        className={`w-full rounded-t ${
                          m.overloaded ? "bg-[#B91C1C]" : "bg-[#C2B7C0]"
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[11px] font-bold text-stone-700">{m.key}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <p className="text-xs text-stone-600 font-semibold">
              Horas al mes. Los meses en rojo superan tu tiempo libre disponible.
            </p>
          </div>
        </div>

        {/* Lo que no está comprobado */}
        <div className="bg-[#F3EFEA] border border-[#DFD6CC] rounded-2xl p-4 space-y-1.5">
          <p className="text-sm font-black text-stone-950">Lo que no está comprobado</p>
          <p className="text-sm font-semibold text-stone-800 leading-relaxed">
            {sheet.unchecked_assumptions.join(" · ")}
          </p>
        </div>

        {/* Pie legal e independencia */}
        <p className="text-xs text-stone-500 font-medium border-t border-[#EFEAE3] pt-3">
          Estimación para conversar con la familia, la gestoría o un asesor. No es una aprobación bancaria ni asesoramiento financiero regulado. Ningún banco ni vendedor puede influir en este resultado.
        </p>
      </div>
    </div>
  );
}
