"use client";

import React from "react";
import { X, FileText, Trash2, Loader2, Clock } from "lucide-react";
import type { Transaction } from "@/types/agro";
import { CATEGORY_LABELS, SOURCE_LABELS, formatDateShort, formatEuro } from "@/lib/format";

interface TraceabilityDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  loading: boolean;
  transactions: Transaction[];
  onClose: () => void;
  onDelete?: (id: number) => Promise<void>;
}

export function TraceabilityDrawer({
  open,
  title,
  subtitle,
  loading,
  transactions,
  onClose,
  onDelete,
}: TraceabilityDrawerProps) {
  if (!open) return null;

  const totalIngresos = transactions
    .filter((t) => t.tx_type === "ingreso")
    .reduce((acc, t) => acc + t.amount, 0);
  const totalGastos = transactions
    .filter((t) => t.tx_type === "gasto")
    .reduce((acc, t) => acc + t.amount, 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-stone-950/60 flex justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-xl bg-white h-full flex flex-col shadow-2xl border-l-2 border-[#DFD6CC]">
        <div className="p-4 sm:p-5 bg-[#4A1942] text-white flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#F2C94C]">
              Cuentas exactas (Trazabilidad)
            </p>
            <h2 className="text-xl font-black mt-0.5">{title}</h2>
            {subtitle && <p className="text-sm text-purple-100 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 rounded-xl bg-[#381132] hover:bg-[#5E2355] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Cerrar detalle"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4 bg-[#FAF8F5] border-b-2 border-[#DFD6CC]">
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3">
            <span className="text-xs font-extrabold text-[#1E6B43]">Entradas en esta lista</span>
            <p className="text-lg font-black text-[#1E6B43]">{formatEuro(totalIngresos)}</p>
          </div>
          <div className="bg-red-50 border border-red-300 rounded-xl p-3">
            <span className="text-xs font-extrabold text-[#B91C1C]">Salidas en esta lista</span>
            <p className="text-lg font-black text-[#B91C1C]">{formatEuro(totalGastos)}</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-stone-700 gap-2">
              <Loader2 className="w-8 h-8 animate-spin text-[#4A1942]" />
              <p className="font-bold">Cargando facturas y notas...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="py-12 text-center text-stone-600 font-semibold">
              No hay apuntes confirmados en este apartado todavía.
            </div>
          ) : (
            transactions.map((tx) => (
              <div
                key={tx.id}
                className="border-2 border-[#DFD6CC] rounded-xl p-3.5 bg-white flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-extrabold text-stone-700 bg-[#F3EFEA] px-2 py-0.5 rounded-md">
                      {formatDateShort(tx.tx_date)}
                    </span>
                    <span
                      className={`text-xs font-extrabold px-2 py-0.5 rounded-md ${
                        tx.is_estimated
                          ? "bg-[#FEF9E7] text-amber-950 border border-[#E5C158]"
                          : "bg-emerald-50 text-[#1E6B43] border border-emerald-200"
                      }`}
                    >
                      {tx.is_estimated ? "Estimado" : "Dato real"}
                    </span>
                    <span className="text-xs font-bold text-stone-700 bg-stone-100 px-2 py-0.5 rounded-md">
                      {CATEGORY_LABELS[tx.category] || tx.category}
                    </span>
                    {tx.parcel_name && (
                      <span className="text-xs font-bold text-[#4A1942] bg-purple-50 px-2 py-0.5 rounded-md">
                        {tx.parcel_name}
                      </span>
                    )}
                  </div>
                  <p className="font-extrabold text-stone-950 text-base break-words">
                    {tx.concept}
                  </p>
                  <p className="text-xs text-stone-600 font-semibold flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      {SOURCE_LABELS[tx.source] || tx.source}
                    </span>
                    {tx.labor_hours ? (
                      <span className="inline-flex items-center gap-1 text-[#4A1942]">
                        <Clock className="w-3.5 h-3.5" />
                        {tx.labor_hours} h
                      </span>
                    ) : null}
                  </p>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-2">
                  <span
                    className={`text-lg font-black ${
                      tx.tx_type === "ingreso" ? "text-[#1E6B43]" : "text-[#B91C1C]"
                    }`}
                  >
                    {tx.tx_type === "ingreso" ? "+" : "-"}
                    {formatEuro(tx.amount, 2)}
                  </span>
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(tx.id)}
                      className="text-xs font-bold text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Borrar
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
