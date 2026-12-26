"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Clock,
  MapPin,
  SearchCheck,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { VoiceQueryAnswer } from "@/types/agro";
import { formatDateShort, formatEuro, formatNumber } from "@/lib/format";

interface VoiceQueryAnswerCardProps {
  answer: VoiceQueryAnswer;
  onClose: () => void;
}

export function VoiceQueryAnswerCard({ answer, onClose }: VoiceQueryAnswerCardProps) {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function handleToggleSpeak() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const textToRead = answer.respuesta_corta || answer.pregunta_entendida;
    const utter = new SpeechSynthesisUtterance(textToRead);
    utter.lang = "es-ES";
    utter.rate = 1.0;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  return (
    <div className="bg-white border-2 border-[#4A1942] rounded-3xl overflow-hidden shadow-md">
      {/* Cabecera */}
      <div className="bg-[#4A1942] text-white px-4 py-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#F2C94C] inline-flex items-center gap-1.5">
            <SearchCheck className="w-3.5 h-3.5 shrink-0" />
            Resultado de tu consulta
          </p>
          {answer.pregunta_entendida && (
            <p className="text-sm sm:text-base font-black text-white mt-0.5 break-words">
              {answer.pregunta_entendida}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {canSpeak && (
            <button
              type="button"
              onClick={handleToggleSpeak}
              className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                speaking
                  ? "bg-[#F2C94C] text-[#381132] border-[#F2C94C]"
                  : "bg-[#381132] hover:bg-[#5E2355] text-[#F2C94C] border-[#F2C94C]/50"
              }`}
              title={speaking ? "Parar lectura" : "Escuchar respuesta en voz alta"}
            >
              {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{speaking ? "Parar" : "Escuchar"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
              onClose();
            }}
            aria-label="Cerrar respuesta"
            className="w-8 h-8 rounded-xl bg-[#381132] hover:bg-[#5E2355] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cuerpo de la respuesta */}
      <div className="p-4 sm:p-5 space-y-4">
        <p className="text-sm sm:text-base font-bold text-stone-900 leading-relaxed">
          {answer.respuesta_corta}
        </p>

        {/* Fincas destacadas */}
        {answer.fincas_destacadas && answer.fincas_destacadas.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-stone-500">
              Fincas ({answer.fincas_destacadas.length}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {answer.fincas_destacadas.map((finca) => (
                <span
                  key={finca}
                  className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-[#1E6B43] text-xs sm:text-sm font-black inline-flex items-center gap-1"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  {finca}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Listado de elementos encontrados */}
        {answer.elementos && answer.elementos.length > 0 && (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
            {answer.elementos.map((el, idx) => (
              <div
                key={`${el.fecha}-${el.finca}-${el.titulo}-${idx}`}
                className="rounded-2xl border border-[#E5DDD3] bg-[#FAF8F5] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {el.fecha && (
                      <span className="text-[11px] font-extrabold text-stone-700 bg-white border border-[#DFD6CC] px-2 py-0.5 rounded-md">
                        {/^\d{4}-\d{2}-\d{2}$/.test(el.fecha)
                          ? formatDateShort(el.fecha)
                          : el.fecha}
                      </span>
                    )}
                    {el.finca && (
                      <span className="text-[11px] font-black text-[#4A1942] bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-md">
                        {el.finca}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-black text-stone-950 break-words">{el.titulo}</p>
                  {el.detalle && (
                    <p className="text-xs font-semibold text-stone-600">{el.detalle}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {el.horas !== null && el.horas !== undefined && el.horas > 0 && (
                    <span className="text-xs font-extrabold text-[#4A1942] bg-white border border-[#DFD6CC] px-2 py-1 rounded-lg inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {formatNumber(el.horas, 1)} h
                    </span>
                  )}
                  {el.importe_eur !== null &&
                    el.importe_eur !== undefined &&
                    el.importe_eur > 0 && (
                      <span className="text-xs font-black text-stone-900 bg-white border border-[#DFD6CC] px-2 py-1 rounded-lg">
                        {formatEuro(el.importe_eur, Number.isInteger(el.importe_eur) ? 0 : 2)}
                      </span>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Enlace directo a la sección recomendada */}
        {answer.ruta_sugerida && (
          <div className="pt-1 flex justify-end">
            <Link
              href={answer.ruta_sugerida}
              className="min-h-[40px] px-4 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-xs sm:text-sm inline-flex items-center gap-1.5"
            >
              <span>{answer.texto_boton_ruta || "Ver detalle completo"}</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
