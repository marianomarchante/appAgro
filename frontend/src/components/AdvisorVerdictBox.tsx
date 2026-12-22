"use client";

import React from "react";
import { ThumbsUp, AlertTriangle, Compass, Sparkles } from "lucide-react";
import type { SimulationExplainResponse } from "@/types/agro";

export function AdvisorVerdictBox({ data }: { data: SimulationExplainResponse }) {
  const { verdict, ai_mode, model_used, warning } = data;

  return (
    <div className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 shadow-md space-y-4 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#EFEAE3] pb-3">
        <div className="flex items-center gap-2 text-[#4A1942]">
          <Sparkles className="w-6 h-6 text-[#D4A72C] shrink-0" />
          <h3 className="text-xl font-black leading-snug">{verdict.titular}</h3>
        </div>
        <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#F3EFEA] text-[#4A1942]">
          {ai_mode === "gemini"
            ? `Explicado por Gemini (${model_used})`
            : "Explicación rápida"}
        </span>
      </div>

      {warning && (
        <div className="bg-[#FEF9E7] border border-[#E5C158] rounded-xl px-3.5 py-2 text-xs font-bold text-stone-900">
          {warning}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-[#1E6B43] font-black text-base">
            <ThumbsUp className="w-5 h-5 shrink-0" />
            Lo bueno
          </div>
          <p className="text-sm sm:text-base text-stone-900 leading-relaxed font-medium">
            {verdict.pros}
          </p>
        </div>

        <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-amber-950 font-black text-base">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            Ojo con esto (Riesgos)
          </div>
          <p className="text-sm sm:text-base text-stone-900 leading-relaxed font-medium">
            {verdict.riesgos}
          </p>
        </div>

        <div className="bg-[#F3EFEA] border-2 border-[#DFD6CC] rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-[#4A1942] font-black text-base">
            <Compass className="w-5 h-5 shrink-0" />
            Qué haría un buen asesor
          </div>
          <p className="text-sm sm:text-base text-stone-900 leading-relaxed font-medium">
            {verdict.consejo_asesor}
          </p>
        </div>
      </div>
    </div>
  );
}
