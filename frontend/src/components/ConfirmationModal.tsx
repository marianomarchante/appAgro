"use client";

import React, { useEffect, useRef } from "react";
import { Camera, CheckCircle2, Mic } from "lucide-react";

export interface ConfirmationModalData {
  id: number;
  kind: "voice" | "photo";
  title: string;
  message: string;
}

interface ConfirmationModalProps {
  modal: ConfirmationModalData | null;
  durationMs?: number;
  onClose: () => void;
}

export function ConfirmationModal({
  modal,
  durationMs = 2000,
  onClose,
}: ConfirmationModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const modalId = modal?.id ?? null;

  useEffect(() => {
    if (modalId === null) return;
    const timer = setTimeout(() => {
      onCloseRef.current();
    }, durationMs);
    return () => clearTimeout(timer);
  }, [modalId, durationMs]);

  if (!modal) return null;

  const isVoice = modal.kind === "voice";

  return (
    <div
      onClick={onClose}
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border-2 border-[#1E6B43] rounded-3xl p-6 shadow-2xl text-center space-y-3"
      >
        <div className="flex items-center justify-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#1E6B43] flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#4A1942] text-[#F2C94C] text-xs font-black">
            {isVoice ? <Mic className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
            {isVoice ? "Nota de voz" : "Fotografía"}
          </span>
        </div>

        <h3 className="text-xl font-black text-stone-950">{modal.title}</h3>
        <p className="text-sm sm:text-base font-semibold text-stone-700 leading-snug">
          {modal.message}
        </p>
      </div>
    </div>
  );
}
