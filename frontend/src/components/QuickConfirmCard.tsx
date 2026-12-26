"use client";

import React, { useMemo, useState } from "react";
import { Check, Trash2, AlertCircle, Sparkles, Loader2, Clock } from "lucide-react";
import type { CategoryKey, Parcel, Transaction } from "@/types/agro";
import { CATEGORY_LABELS, SOURCE_LABELS } from "@/lib/format";

interface QuickConfirmCardProps {
  tx: Transaction;
  parcels: Parcel[];
  onConfirm: (
    id: number,
    updates: {
      tx_date: string;
      concept: string;
      tx_type: "ingreso" | "gasto";
      category: CategoryKey;
      amount: number;
      parcel_id: number | null;
      is_estimated: boolean;
      labor_hours: number | null;
    }
  ) => Promise<void>;
  onDiscard: (id: number) => Promise<void>;
}

const ALL_CATEGORIES = Object.entries(CATEGORY_LABELS) as [CategoryKey, string][];

function roundStr(val: number | string | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || val === "") return "";
  const num = typeof val === "number" ? val : Number(String(val).trim().replace(",", "."));
  if (!Number.isFinite(num)) return "";
  const factor = Math.pow(10, decimals);
  return String(Math.round((num + Number.EPSILON) * factor) / factor);
}

export function QuickConfirmCard({
  tx,
  parcels,
  onConfirm,
  onDiscard,
}: QuickConfirmCardProps) {
  const [txDate, setTxDate] = useState(tx.tx_date.slice(0, 10));
  const [concept, setConcept] = useState(tx.concept);
  const [txType, setTxType] = useState<"ingreso" | "gasto">(tx.tx_type);
  const [category, setCategory] = useState<CategoryKey>(tx.category);
  const [amount, setAmount] = useState(roundStr(tx.amount, 2));
  const [parcelId, setParcelId] = useState<string>(
    tx.parcel_id !== null ? String(tx.parcel_id) : ""
  );
  const [isEstimated, setIsEstimated] = useState<boolean>(Boolean(tx.is_estimated));
  const [laborHours, setLaborHours] = useState<string>(
    tx.labor_hours !== null && tx.labor_hours !== undefined ? roundStr(tx.labor_hours, 2) : ""
  );
  const [saving, setSaving] = useState(false);

  const groupedParcelOptions = useMemo(() => {
    const map = new Map<string, { name: string; primaryId: number; allIds: number[] }>();
    for (const p of parcels) {
      const cleanName = p.name.trim();
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.allIds.push(p.id);
      } else {
        map.set(key, { name: cleanName, primaryId: p.id, allIds: [p.id] });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [parcels]);

  const confidencePct = Math.round((tx.ai_confidence || 0) * 100);
  const lowConfidence = confidencePct < 80;

  async function handleConfirm() {
    const parsedAmount = Number(amount.replace(",", "."));
    const parsedHours = laborHours.trim() ? Number(laborHours.replace(",", ".")) : null;
    if (!concept.trim() || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
      return;
    }
    setSaving(true);
    try {
      await onConfirm(tx.id, {
        tx_date: txDate,
        concept: concept.trim(),
        tx_type: txType,
        category,
        amount: parsedAmount,
        parcel_id: parcelId ? Number(parcelId) : null,
        is_estimated: isEstimated,
        labor_hours: parsedHours && Number.isFinite(parsedHours) ? parsedHours : null,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscard() {
    setSaving(true);
    try {
      await onDiscard(tx.id);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white border-2 border-[#4A1942] rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
      {/* Cabecera conversacional */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-[#FEF9E7] text-[#4A1942] border border-[#E5C158]">
          <Sparkles className="w-3.5 h-3.5" />
          Antes de guardar, tú confirmas · {SOURCE_LABELS[tx.source] || tx.source}
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${
            lowConfidence
              ? "bg-red-100 text-red-900 border border-red-300"
              : "bg-emerald-100 text-[#1E6B43] border border-emerald-300"
          }`}
        >
          {lowConfidence && <AlertCircle className="w-3.5 h-3.5" />}
          Lectura {confidencePct}%
        </span>
      </div>

      {/* Pregunta amable de la app */}
      {tx.ai_notes && (
        <div className="bg-[#F3EFEA] border border-[#DFD6CC] rounded-2xl px-4 py-3 text-base text-stone-900 font-bold">
          {tx.ai_notes}
        </div>
      )}

      {/* Botones rápidos de parcela (como en el diseño visual: [La Vega] [El Cerro] [Para todas]) */}
      <div className="space-y-2">
        <p className="text-sm font-extrabold text-stone-800">¿Para qué parcela es?</p>
        <div className="flex flex-wrap gap-2">
          {groupedParcelOptions.map((grp) => {
            const selected = parcelId !== "" && grp.allIds.includes(Number(parcelId));
            return (
              <button
                key={grp.primaryId}
                type="button"
                onClick={() => setParcelId(String(grp.primaryId))}
                className={`min-h-[44px] px-4 rounded-full font-extrabold text-sm border-2 transition-colors cursor-pointer ${
                  selected
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-white text-[#4A1942] border-[#4A1942]/40 hover:bg-[#F3EFEA]"
                }`}
              >
                {grp.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setParcelId("")}
            className={`min-h-[44px] px-4 rounded-full font-extrabold text-sm border-2 transition-colors cursor-pointer ${
              parcelId === ""
                ? "bg-[#4A1942] text-white border-[#4A1942]"
                : "bg-white text-[#4A1942] border-[#4A1942]/40 hover:bg-[#F3EFEA]"
            }`}
          >
            Para todas
          </button>
        </div>
      </div>

      {/* Selector rápido Gasto / Ingreso y Dato real / Estimado */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setTxType("gasto")}
          className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
            txType === "gasto"
              ? "bg-[#B91C1C] text-white border-[#991B1B]"
              : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
          }`}
        >
          Gasto (sale)
        </button>
        <button
          type="button"
          onClick={() => setTxType("ingreso")}
          className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
            txType === "ingreso"
              ? "bg-[#1E6B43] text-white border-[#1E6B43]"
              : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
          }`}
        >
          Ingreso (entra)
        </button>
        <button
          type="button"
          onClick={() => setIsEstimated(false)}
          className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
            !isEstimated
              ? "bg-[#1E6B43] text-white border-[#1E6B43]"
              : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
          }`}
        >
          Dato real
        </button>
        <button
          type="button"
          onClick={() => setIsEstimated(true)}
          className={`min-h-[46px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
            isEstimated
              ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
              : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
          }`}
        >
          Estimado (a ojo)
        </button>
      </div>

      {/* Campos editables */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-sm font-extrabold text-stone-800 mb-1">
            ¿Qué fue?
          </label>
          <input
            type="text"
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-extrabold text-stone-800 mb-1">
            Importe (€)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={() => setAmount((v) => roundStr(v, 2))}
            className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-lg font-black text-stone-900 focus:border-[#4A1942] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-extrabold text-stone-800 mb-1 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#4A1942]" />
            Horas de trabajo (opcional)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="Ej: 12"
            value={laborHours}
            onChange={(e) => setLaborHours(e.target.value)}
            onBlur={() => setLaborHours((v) => roundStr(v, 2))}
            className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-extrabold text-stone-800 mb-1">
            Fecha
          </label>
          <input
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-sm font-extrabold text-stone-800 mb-1">
            Partida agrícola
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as CategoryKey)}
            className="w-full min-h-[48px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
          >
            {ALL_CATEGORIES.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Confirmar / Descartar */}
      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={handleConfirm}
          className="flex-1 min-h-[54px] px-5 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-base flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
        >
          {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-6 h-6" />}
          Sí, guardar así
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={handleDiscard}
          className="min-h-[54px] px-5 rounded-xl bg-white hover:bg-red-50 text-[#B91C1C] border-2 border-red-300 font-extrabold text-base flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          <Trash2 className="w-5 h-5" />
          Descartar
        </button>
      </div>
    </div>
  );
}
