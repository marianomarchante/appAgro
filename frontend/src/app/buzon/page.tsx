"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Camera,
  FileSpreadsheet,
  Mic,
  Send,
  Square,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import type { CategoryKey, Parcel, Transaction, VoiceQueryAnswer } from "@/types/agro";
import { CATEGORY_LABELS, SOURCE_LABELS, formatDateShort, formatEuro } from "@/lib/format";
import { QuickConfirmCard } from "@/components/QuickConfirmCard";
import {
  ConfirmationModal,
  type ConfirmationModalData,
} from "@/components/ConfirmationModal";
import { VoiceQueryAnswerCard } from "@/components/VoiceQueryAnswerCard";

const QUICK_EXAMPLES = [
  "Hemos hecho poda en mi cultivo, dos personas, seis horas cada una",
  "Factura de abono 620 euros",
  "He entregado cosecha de mi cultivo por unos 7.500 euros más o menos",
];

export default function ContarPage() {
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [pendingTxs, setPendingTxs] = useState<Transaction[]>([]);
  const [recentTxs, setRecentTxs] = useState<Transaction[]>([]);
  const [noteText, setNoteText] = useState("");
  const [lastUserMsg, setLastUserMsg] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [queryAnswer, setQueryAnswer] = useState<VoiceQueryAnswer | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmationModalData | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const docInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadInboxData() {
    try {
      const [pList, pend, conf] = await Promise.all([
        api.listParcels(),
        api.listTransactions({ status: "pendiente" }),
        api.listTransactions({ status: "confirmado" }),
      ]);
      setParcels(pList);
      setPendingTxs(pend);
      setRecentTxs(conf.slice(0, 8));
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudieron cargar los datos.",
      });
    }
  }

  useEffect(() => {
    loadInboxData();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  async function handleTextSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!noteText.trim()) return;
    const text = noteText.trim();
    setLastUserMsg(text);
    setBusyMessage("Analizando tu mensaje...");
    setFeedback(null);
    setQueryAnswer(null);
    try {
      const res = await api.ingestText(text);
      setNoteText("");
      if (res.intent === "consulta" && res.query_answer) {
        setQueryAnswer(res.query_answer);
      } else {
        setFeedback({
          type: res.warning ? "warning" : "success",
          text: res.warning ? `${res.summary} ${res.warning}` : res.summary,
        });
        await loadInboxData();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo procesar tu nota.",
      });
    } finally {
      setBusyMessage(null);
    }
  }

  async function startRecording() {
    setFeedback(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      audioFileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecordSeconds(0);
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 500) return;
        setBusyMessage("Escuchando y analizando tu audio...");
        setQueryAnswer(null);
        try {
          const ext = mimeType.includes("mp4") ? "m4a" : "webm";
          const res = await api.ingestAudio(blob, `nota_voz.${ext}`);
          if (res.intent === "consulta" && res.query_answer) {
            setQueryAnswer(res.query_answer);
          } else {
            setFeedback({ type: res.warning ? "warning" : "success", text: res.summary });
            setConfirmModal({
              id: Date.now(),
              kind: "voice",
              title: "Nota de voz recibida y procesada",
              message: res.summary,
            });
            await loadInboxData();
          }
        } catch (err) {
          setFeedback({
            type: "error",
            text: err instanceof Error ? err.message : "No se pudo procesar el audio.",
          });
        } finally {
          setBusyMessage(null);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setFeedback({
        type: "warning",
        text: "No se pudo abrir el micrófono (recuerda entrar por https://agro.villartero.com). Puedes subir un archivo de audio o escribir.",
      });
    }
  }

  function stopRecording() {
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleDocumentFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLastUserMsg(`Foto / Factura enviada: ${file.name}`);
    setBusyMessage(`Leyendo "${file.name}" con Gemini...`);
    setFeedback(null);
    try {
      const res = await api.ingestDocument(file);
      setFeedback({ type: res.warning ? "warning" : "success", text: res.summary });
      setConfirmModal({
        id: Date.now(),
        kind: "photo",
        title: "Fotografía recibida y procesada",
        message: res.summary,
      });
      await loadInboxData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo leer el documento.",
      });
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleExcelFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLastUserMsg(`Hoja Excel / CSV enviada: ${file.name}`);
    setBusyMessage(`Leyendo tabla "${file.name}" sin formato obligatorio...`);
    setFeedback(null);
    try {
      const res = await api.ingestSpreadsheet(file);
      setFeedback({
        type: res.warning ? "warning" : "success",
        text: res.warning ? `${res.summary} ${res.warning}` : res.summary,
      });
      await loadInboxData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo leer el Excel/CSV.",
      });
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleAudioFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyMessage(`Escuchando "${file.name}"...`);
    setFeedback(null);
    setQueryAnswer(null);
    try {
      const res = await api.ingestAudio(file, file.name);
      if (res.intent === "consulta" && res.query_answer) {
        setQueryAnswer(res.query_answer);
      } else {
        setFeedback({ type: "success", text: res.summary });
        setConfirmModal({
          id: Date.now(),
          kind: "voice",
          title: "Nota de voz recibida y procesada",
          message: res.summary,
        });
        await loadInboxData();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo procesar el audio.",
      });
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleConfirm(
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
  ) {
    await api.confirmTransaction(id, updates);
    setFeedback({
      type: "success",
      text: "Confirmado y guardado en tu explotación. Las labores y tratamientos se incorporan también al Cuaderno Digital y al Planing.",
    });
    await loadInboxData();
  }

  async function handleDiscard(id: number) {
    await api.deleteTransaction(id);
    await loadInboxData();
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="space-y-1">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm font-extrabold text-[#4A1942] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Inicio
        </Link>
        <h2 className="text-3xl font-black text-stone-950">Cuéntamelo como quieras</h2>
        <p className="text-base text-stone-700 font-medium">
          Habla, manda una foto de factura o sube tu Excel. Repito lo que entiendo, te pregunto lo que falta y nunca guardo nada sin tu confirmación.
        </p>
      </div>

      {/* 3 acciones grandes de captura */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={recording ? stopRecording : startRecording}
          disabled={Boolean(busyMessage)}
          className={`min-h-[104px] p-4 rounded-2xl border-2 text-left flex flex-col justify-between shadow-sm cursor-pointer disabled:opacity-60 ${
            recording
              ? "bg-[#B91C1C] text-white border-red-900 animate-pulse"
              : "bg-[#4A1942] hover:bg-[#381132] text-white border-[#4A1942]"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <div className="w-10 h-10 rounded-full bg-[#F2C94C] text-[#381132] flex items-center justify-center">
              {recording ? <Square className="w-5 h-5 fill-[#381132]" /> : <Mic className="w-6 h-6" />}
            </div>
            <span className="text-xs font-extrabold bg-white/15 px-2.5 py-1 rounded-full">
              {recording ? `${recordSeconds}s · Parar` : "Dictar"}
            </span>
          </div>
          <p className="text-lg font-extrabold mt-2">
            {recording ? "Enviar voz" : "Hablar nota"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => docInputRef.current?.click()}
          disabled={Boolean(busyMessage)}
          className="min-h-[104px] p-4 rounded-2xl border-2 border-[#4A1942] bg-white hover:bg-[#F3EFEA] text-stone-950 text-left flex flex-col justify-between shadow-sm cursor-pointer disabled:opacity-60"
        >
          <div className="flex items-center justify-between w-full">
            <div className="w-10 h-10 rounded-xl bg-[#F3EFEA] text-[#4A1942] flex items-center justify-center">
              <Camera className="w-6 h-6" />
            </div>
            <span className="text-xs font-extrabold bg-[#F3EFEA] text-[#4A1942] px-2.5 py-1 rounded-full">
              Foto · PDF
            </span>
          </div>
          <p className="text-lg font-extrabold mt-2">Foto o Factura</p>
        </button>

        <button
          type="button"
          onClick={() => excelInputRef.current?.click()}
          disabled={Boolean(busyMessage)}
          className="min-h-[104px] p-4 rounded-2xl border-2 border-[#E5C158] bg-[#FEF9E7] hover:bg-[#FDF2C8] text-stone-950 text-left flex flex-col justify-between shadow-sm cursor-pointer disabled:opacity-60"
        >
          <div className="flex items-center justify-between w-full">
            <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#381132] flex items-center justify-center">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <span className="text-xs font-extrabold bg-[#F2C94C]/60 text-[#381132] px-2.5 py-1 rounded-full">
              Excel · CSV
            </span>
          </div>
          <p className="text-lg font-extrabold mt-2">Subir Excel</p>
        </button>

        <input
          ref={docInputRef}
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          className="hidden"
          onChange={handleDocumentFile}
        />
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={handleExcelFile}
        />
        <input
          ref={audioFileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleAudioFileUpload}
        />
      </section>

      {/* Burbuja de entrada de texto conversacional */}
      <section className="space-y-3">
        <form
          onSubmit={handleTextSubmit}
          className="bg-[#4A1942] rounded-full p-2 pl-5 flex items-center gap-2 shadow-md"
        >
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Habla, escribe una labor o un gasto..."
            className="flex-1 bg-transparent text-white placeholder:text-purple-200 text-base font-semibold focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={Boolean(busyMessage) || !noteText.trim()}
            className="w-12 h-12 rounded-full bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
            aria-label="Enviar"
          >
            {busyMessage ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setNoteText(ex)}
                className="text-xs font-bold px-3 py-1.5 rounded-full bg-white hover:bg-[#FEF9E7] text-stone-800 border border-[#DFD6CC] cursor-pointer"
              >
                “{ex}”
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => audioFileInputRef.current?.click()}
            className="text-xs font-extrabold text-[#4A1942] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Subir archivo de audio
          </button>
        </div>
      </section>

      {/* Burbuja con lo último que dijo el usuario */}
      {lastUserMsg && (
        <div className="flex justify-end">
          <div className="bg-[#4A1942] text-white rounded-2xl rounded-br-sm px-4 py-3 max-w-md font-semibold text-base shadow-sm">
            {lastUserMsg}
          </div>
        </div>
      )}

      {busyMessage && (
        <div className="bg-[#F3EFEA] border-2 border-[#4A1942] rounded-2xl p-4 flex items-center gap-3 text-[#4A1942] font-extrabold">
          <Loader2 className="w-6 h-6 animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      )}

      {queryAnswer && (
        <VoiceQueryAnswerCard
          answer={queryAnswer}
          onClose={() => setQueryAnswer(null)}
        />
      )}

      {feedback && (
        <div
          className={`rounded-2xl p-4 border-2 flex items-start gap-3 font-bold text-sm sm:text-base ${
            feedback.type === "error"
              ? "bg-red-50 border-red-400 text-red-950"
              : feedback.type === "warning"
              ? "bg-[#FEF9E7] border-[#E5C158] text-stone-950"
              : "bg-emerald-50 border-[#1E6B43] text-emerald-950"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-6 h-6 shrink-0 text-[#1E6B43]" />
          ) : (
            <AlertTriangle className="w-6 h-6 shrink-0 text-[#B91C1C]" />
          )}
          <p>{feedback.text}</p>
        </div>
      )}

      {/* Tarjetas pendientes de confirmar */}
      <section className="space-y-4">
        <h3 className="text-xl font-black text-stone-950">
          Pendiente de tu confirmación ({pendingTxs.length})
        </h3>
        {pendingTxs.length === 0 ? (
          <div className="bg-white border-2 border-dashed border-[#DFD6CC] rounded-2xl p-6 text-center text-stone-600 font-semibold">
            Todo confirmado. Cuéntame una labor, gasto o factura arriba cuando quieras.
          </div>
        ) : (
          <div className="space-y-4">
            {pendingTxs.map((tx) => (
              <QuickConfirmCard
                key={tx.id}
                tx={tx}
                parcels={parcels}
                onConfirm={handleConfirm}
                onDiscard={handleDiscard}
              />
            ))}
          </div>
        )}
      </section>

      {/* Últimos movimientos confirmados */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-black text-stone-950">Últimos apuntes guardados</h3>
          <Link href="/radiografia" className="text-sm font-extrabold text-[#4A1942] hover:underline">
            Ver Tu explotación →
          </Link>
        </div>
        <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl divide-y divide-[#EFEAE3] overflow-hidden">
          {recentTxs.map((tx) => (
            <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-extrabold text-stone-950 truncate">{tx.concept}</p>
                  <span
                    className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                      tx.is_estimated
                        ? "bg-[#FEF9E7] text-amber-900 border border-[#E5C158]"
                        : "bg-emerald-50 text-[#1E6B43] border border-emerald-200"
                    }`}
                  >
                    {tx.is_estimated ? "Estimado" : "Dato real"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-stone-600 font-semibold mt-0.5">
                  {formatDateShort(tx.tx_date)} · {CATEGORY_LABELS[tx.category] || tx.category}
                  {tx.parcel_name ? ` · ${tx.parcel_name}` : " · Para todas"}
                  {tx.labor_hours ? ` · ${tx.labor_hours} h` : ""} ·{" "}
                  {SOURCE_LABELS[tx.source] || tx.source}
                </p>
              </div>
              <span
                className={`text-lg font-black shrink-0 ${
                  tx.tx_type === "ingreso" ? "text-[#1E6B43]" : "text-[#B91C1C]"
                }`}
              >
                {tx.amount > 0 ? `${tx.tx_type === "ingreso" ? "+" : "-"}${formatEuro(tx.amount)}` : `${tx.labor_hours || 0} h`}
              </span>
            </div>
          ))}
        </div>
      </section>
      <ConfirmationModal
        modal={confirmModal}
        durationMs={2000}
        onClose={() => setConfirmModal(null)}
      />
    </div>
  );
}
