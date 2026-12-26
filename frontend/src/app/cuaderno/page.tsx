"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardList,
  Droplets,
  FileJson,
  FileSpreadsheet,
  FlaskConical,
  Leaf,
  Loader2,
  Mic,
  Plus,
  Printer,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Wheat,
  Wind,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import {
  ConfirmationModal,
  type ConfirmationModalData,
} from "@/components/ConfirmationModal";
import { formatEuro, formatNumber } from "@/lib/format";
import type {
  CueEntryType,
  CueOverviewResponse,
  Parcel,
} from "@/types/agro";

type ActiveTab = "nuevo" | "registros" | "balance" | "config";

const BLOCK_OPTIONS: Array<{
  type: CueEntryType;
  label: string;
  short: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    type: "fitosanitario",
    label: "Tratamiento fitosanitario",
    short: "Fitosanitario",
    desc: "Plagas, hongos, herbicidas (nº MAPA y plazo)",
    icon: FlaskConical,
  },
  {
    type: "fertilizacion",
    label: "Fertilización / Abonado",
    short: "Abonado N-P-K",
    desc: "Abonos minerales, orgánicos, estiércol",
    icon: Leaf,
  },
  {
    type: "riego",
    label: "Riego",
    short: "Riego",
    desc: "Volumen m³/ha y sistema",
    icon: Droplets,
  },
  {
    type: "cosecha",
    label: "Cosecha / Recolección",
    short: "Cosecha",
    desc: "Kilos recogidos, lote y cooperativa",
    icon: Wheat,
  },
  {
    type: "labor",
    label: "Labor cultural / Poda",
    short: "Labor / Poda",
    desc: "Laboreo, poda, siembra o cubierta",
    icon: Wrench,
  },
];

function roundDecimalStr(
  value: number | string | null | undefined,
  decimals = 2
): string {
  if (value === null || value === undefined || value === "") return "";
  const num =
    typeof value === "number" ? value : Number(String(value).trim().replace(",", "."));
  if (!Number.isFinite(num)) return "";
  const factor = Math.pow(10, decimals);
  const rounded = Math.round((num + Number.EPSILON) * factor) / factor;
  return String(rounded);
}

export default function CuadernoDigitalPage() {
  const { user, activeCompany } = useAuth();

  const [campaignYear, setCampaignYear] = useState<number>(new Date().getFullYear());
  const [data, setData] = useState<CueOverviewResponse | null>(null);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("registros");

  // Filtros de tabla de registros
  const [filterType, setFilterType] = useState<string>("todos");
  const [filterParcelId, setFilterParcelId] = useState<string>("todas");

  // Asistente IA voz / texto / foto para rellenar apunte sin fricción
  const [aiNote, setAiNote] = useState("");
  const [aiExtracting, setAiExtracting] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmationModalData | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Formulario de nueva anotación CUE
  const [entryType, setEntryType] = useState<CueEntryType>("fitosanitario");
  const [entryDate, setEntryDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [parcelId, setParcelId] = useState<string>("");
  const [treatedAreaHa, setTreatedAreaHa] = useState<string>("");
  const [cropName, setCropName] = useState<string>("");
  const [productName, setProductName] = useState<string>("");
  const [mapaRegNumber, setMapaRegNumber] = useState<string>("");
  const [activeSubstance, setActiveSubstance] = useState<string>("");
  const [pestTarget, setPestTarget] = useState<string>("");
  const [doseValue, setDoseValue] = useState<string>("");
  const [doseUnit, setDoseUnit] = useState<string>("kg/ha");
  const [brothVolume, setBrothVolume] = useState<string>("400");
  const [safetyDays, setSafetyDays] = useState<string>("");
  const [applicatorId, setApplicatorId] = useState<string>("");
  const [equipmentId, setEquipmentId] = useState<string>("");
  const [fertilizerType, setFertilizerType] = useState<string>("mineral");
  const [nPct, setNPct] = useState<string>("");
  const [pPct, setPPct] = useState<string>("");
  const [kPct, setKPct] = useState<string>("");
  const [waterM3Ha, setWaterM3Ha] = useState<string>("");
  const [irrigationSystem, setIrrigationSystem] = useState<string>("goteo");
  const [harvestKg, setHarvestKg] = useState<string>("");
  const [harvestDestination, setHarvestDestination] = useState<string>("");
  const [batchLot, setBatchLot] = useState<string>("");
  const [costEur, setCostEur] = useState<string>("");
  const [createTx, setCreateTx] = useState<boolean>(true);
  const [captureWeather, setCaptureWeather] = useState<boolean>(true);
  const [entrySource, setEntrySource] = useState<"manual" | "voz" | "foto">("manual");
  const [notes, setNotes] = useState<string>("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // Configuración CUE / REA
  const [reaCode, setReaCode] = useState("");
  const [advisorName, setAdvisorName] = useState("");
  const [advisorRopo, setAdvisorRopo] = useState("");
  const [gipEnabled, setGipEnabled] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Nuevo aplicador ROPO
  const [newApp, setNewApp] = useState({
    full_name: "",
    nif: "",
    ropo_number: "",
    ropo_level: "cualificado",
    ropo_expiry: "",
    is_default: true,
  });

  // Nuevo equipo ROMA/ITEAF
  const [newEq, setNewEq] = useState({
    name: "",
    equipment_type: "atomizador",
    roma_number: "",
    iteaf_last_date: "",
    iteaf_next_date: "",
    is_default: true,
  });

  const [exporting, setExporting] = useState<string | null>(null);

  async function refresh(yearOverride?: number) {
    setLoading(true);
    setError(null);
    try {
      const yr = yearOverride ?? campaignYear;
      const [ov, pList] = await Promise.all([api.cueOverview(yr), api.listParcels()]);
      setData(ov);
      setParcels(pList);

      setReaCode(ov.config.rea_code || "");
      setAdvisorName(ov.config.advisor_name || "");
      setAdvisorRopo(ov.config.advisor_ropo || "");
      setGipEnabled(ov.config.integrated_pest_mgmt);

      if (!parcelId && pList.length > 0) {
        setParcelId(String(pList[0].id));
        setTreatedAreaHa(roundDecimalStr(pList[0].hectares, 2));
        setCropName(pList[0].crop_type);
      }
      if (!applicatorId && ov.applicators.length > 0) {
        setApplicatorId(String(ov.applicators[0].id));
      }
      if (!equipmentId && ov.equipments.length > 0) {
        setEquipmentId(String(ov.equipments[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el Cuaderno Digital.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    refresh(campaignYear);
  }, [user, activeCompany?.id, campaignYear]);

  function handleSelectParcel(val: string) {
    setParcelId(val);
    const p = parcels.find((item) => String(item.id) === val);
    if (p) {
      setTreatedAreaHa(roundDecimalStr(p.hectares, 2));
      setCropName(p.crop_type);
    }
  }

  function applyDraftToForm(
    draft: NonNullable<Awaited<ReturnType<typeof api.cueExtractText>>["draft"]>,
    matchedParcelId: number | null,
    src: "voz" | "foto"
  ) {
    setEntryType(draft.entry_type);
    if (draft.entry_date) setEntryDate(draft.entry_date);
    if (matchedParcelId) {
      handleSelectParcel(String(matchedParcelId));
    }
    if (draft.crop_name) setCropName(draft.crop_name);
    if (draft.treated_area_ha) setTreatedAreaHa(roundDecimalStr(draft.treated_area_ha, 2));
    if (draft.product_name) setProductName(draft.product_name);
    if (draft.mapa_reg_number) setMapaRegNumber(draft.mapa_reg_number);
    if (draft.active_substance) setActiveSubstance(draft.active_substance);
    if (draft.pest_target) setPestTarget(draft.pest_target);
    if (draft.dose_value !== null) setDoseValue(roundDecimalStr(draft.dose_value, 2));
    if (draft.dose_unit) setDoseUnit(draft.dose_unit);
    if (draft.broth_volume_l_ha !== null) setBrothVolume(roundDecimalStr(draft.broth_volume_l_ha, 0));
    if (draft.safety_days !== null) setSafetyDays(roundDecimalStr(draft.safety_days, 0));
    if (draft.fertilizer_type) setFertilizerType(draft.fertilizer_type);
    if (draft.n_pct !== null) setNPct(roundDecimalStr(draft.n_pct, 1));
    if (draft.p_pct !== null) setPPct(roundDecimalStr(draft.p_pct, 1));
    if (draft.k_pct !== null) setKPct(roundDecimalStr(draft.k_pct, 1));
    if (draft.water_m3_ha !== null) setWaterM3Ha(roundDecimalStr(draft.water_m3_ha, 1));
    if (draft.harvest_kg !== null) setHarvestKg(roundDecimalStr(draft.harvest_kg, 1));
    if (draft.harvest_destination) setHarvestDestination(draft.harvest_destination);
    if (draft.cost_eur !== null) setCostEur(roundDecimalStr(draft.cost_eur, 2));
    if (draft.notes) setNotes(draft.notes);
    setEntrySource(src);
  }

  async function handleExtractFromText() {
    if (!aiNote.trim()) return;
    setAiExtracting(true);
    setAiFeedback(null);
    try {
      const res = await api.cueExtractText(aiNote.trim());
      if (res.no_message || !res.draft) {
        setAiFeedback("No se ha recibido ningún mensaje.");
      } else {
        applyDraftToForm(res.draft, res.matched_parcel_id, "voz");
        setAiFeedback("Formulario pre-rellenado automáticamente. Revisa los datos abajo y pulsa «Guardar en el Cuaderno».");
      }
    } catch (err) {
      setAiFeedback(err instanceof Error ? err.message : "No se pudo interpretar el texto.");
    } finally {
      setAiExtracting(false);
    }
  }

  async function handleMediaSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiExtracting(true);
    setAiFeedback(null);
    try {
      const res = await api.cueExtractMedia(file, aiNote.trim());
      if (res.no_message || !res.draft) {
        setAiFeedback("No se ha recibido ningún mensaje.");
      } else {
        applyDraftToForm(res.draft, res.matched_parcel_id, "foto");
        const msg = `Datos leídos de «${file.name}». Comprueba el nº de registro MAPA y dosis antes de guardar.`;
        setAiFeedback(msg);
        setConfirmModal({
          id: Date.now(),
          kind: "photo",
          title: "Fotografía recibida y procesada",
          message: msg,
        });
      }
    } catch (err) {
      setAiFeedback(err instanceof Error ? err.message : "No se pudo leer el archivo.");
    } finally {
      setAiExtracting(false);
      e.target.value = "";
    }
  }

  async function toggleVoiceRecording() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      let audioCtx: AudioContext | null = null;
      let rmsInterval: ReturnType<typeof setInterval> | null = null;
      let maxRms = 0;
      let rmsSamples = 0;
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          audioCtx = new AudioCtxCtor();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 2048;
          source.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          rmsInterval = setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) {
              sum += buf[i] * buf[i];
            }
            const rms = Math.sqrt(sum / buf.length);
            if (rms > maxRms) maxRms = rms;
            rmsSamples += 1;
          }, 60);
        }
      } catch {
        // El backend validará también el silencio
      }

      mr.onstop = async () => {
        if (rmsInterval) clearInterval(rmsInterval);
        if (audioCtx) {
          audioCtx.close().catch(() => {});
        }
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size < 500 || (rmsSamples > 0 && maxRms < 0.004)) {
          setAiFeedback("No se ha recibido ningún mensaje.");
          return;
        }
        const audioFile = new File([blob], "nota_cuaderno.webm", { type: "audio/webm" });
        setAiExtracting(true);
        setAiFeedback(null);
        try {
          const res = await api.cueExtractMedia(audioFile, aiNote.trim());
          if (res.no_message || !res.draft) {
            setAiFeedback("No se ha recibido ningún mensaje.");
          } else {
            applyDraftToForm(res.draft, res.matched_parcel_id, "voz");
            const msg = "Audio transcrito al Cuaderno. Revisa los campos abajo y guarda.";
            setAiFeedback(msg);
            setConfirmModal({
              id: Date.now(),
              kind: "voice",
              title: "Nota de voz recibida y procesada",
              message: msg,
            });
          }
        } catch (err) {
          setAiFeedback(err instanceof Error ? err.message : "No se pudo procesar el audio.");
        } finally {
          setAiExtracting(false);
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setAiFeedback("No se pudo acceder al micrófono. Puedes escribir la nota directamente.");
    }
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    setSavingEntry(true);
    setSaveSuccess(null);
    setError(null);
    try {
      const toNum = (s: string, decimals = 2) => {
        if (!s.trim()) return null;
        const n = Number(s.replace(",", "."));
        if (!Number.isFinite(n)) return null;
        const factor = Math.pow(10, decimals);
        return Math.round((n + Number.EPSILON) * factor) / factor;
      };
      await api.cueCreateEntry({
        entry_type: entryType,
        entry_date: entryDate,
        parcel_id: parcelId ? Number(parcelId) : null,
        crop_name: cropName.trim() || null,
        treated_area_ha: toNum(treatedAreaHa),
        product_name: productName.trim() || null,
        mapa_reg_number: mapaRegNumber.trim() || null,
        active_substance: activeSubstance.trim() || null,
        pest_target: pestTarget.trim() || null,
        dose_value: toNum(doseValue),
        dose_unit: doseUnit,
        broth_volume_l_ha: entryType === "fitosanitario" ? toNum(brothVolume) : null,
        safety_days:
          entryType === "fitosanitario" && safetyDays.trim()
            ? Math.max(0, Math.round(Number(safetyDays)))
            : null,
        applicator_id:
          entryType === "fitosanitario" && applicatorId ? Number(applicatorId) : null,
        equipment_id:
          (entryType === "fitosanitario" || entryType === "fertilizacion") && equipmentId
            ? Number(equipmentId)
            : null,
        fertilizer_type: entryType === "fertilizacion" ? fertilizerType : null,
        n_pct: entryType === "fertilizacion" ? toNum(nPct) : null,
        p_pct: entryType === "fertilizacion" ? toNum(pPct) : null,
        k_pct: entryType === "fertilizacion" ? toNum(kPct) : null,
        water_m3_ha: entryType === "riego" ? toNum(waterM3Ha) : null,
        irrigation_system: entryType === "riego" ? irrigationSystem : null,
        harvest_kg: entryType === "cosecha" ? toNum(harvestKg) : null,
        harvest_destination: entryType === "cosecha" ? harvestDestination.trim() || null : null,
        batch_lot: entryType === "cosecha" ? batchLot.trim() || null : null,
        cost_eur: toNum(costEur),
        create_transaction: createTx && Boolean(toNum(costEur)),
        capture_weather: captureWeather,
        source: entrySource,
        notes: notes.trim() || null,
      });

      setSaveSuccess(
        createTx && toNum(costEur)
          ? "Anotación guardada en el Cuaderno Digital y apuntada en tus cuentas económicas."
          : "Anotación guardada correctamente en tu Cuaderno Digital (CUE)."
      );
      setProductName("");
      setMapaRegNumber("");
      setActiveSubstance("");
      setPestTarget("");
      setDoseValue("");
      setSafetyDays("");
      setWaterM3Ha("");
      setHarvestKg("");
      setBatchLot("");
      setCostEur("");
      setNotes("");
      setAiNote("");
      setEntrySource("manual");
      await refresh(Number(entryDate.slice(0, 4)) || campaignYear);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el apunte.");
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleDeleteEntry(id: number) {
    if (!window.confirm("¿Eliminar esta anotación del Cuaderno Digital?")) return;
    await api.cueDeleteEntry(id);
    await refresh();
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await api.cueUpdateConfig({
        rea_code: reaCode.trim() || null,
        campaign_year: campaignYear,
        advisor_name: advisorName.trim() || null,
        advisor_ropo: advisorRopo.trim() || null,
        integrated_pest_mgmt: gipEnabled,
      });
      await refresh();
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleAddApplicator(e: React.FormEvent) {
    e.preventDefault();
    if (!newApp.full_name.trim() || !newApp.ropo_number.trim()) return;
    await api.cueCreateApplicator({
      full_name: newApp.full_name.trim(),
      nif: newApp.nif.trim() || null,
      ropo_number: newApp.ropo_number.trim(),
      ropo_level: newApp.ropo_level,
      ropo_expiry: newApp.ropo_expiry || null,
      is_default: newApp.is_default,
    });
    setNewApp({
      full_name: "",
      nif: "",
      ropo_number: "",
      ropo_level: "cualificado",
      ropo_expiry: "",
      is_default: false,
    });
    await refresh();
  }

  async function handleAddEquipment(e: React.FormEvent) {
    e.preventDefault();
    if (!newEq.name.trim()) return;
    await api.cueCreateEquipment({
      name: newEq.name.trim(),
      equipment_type: newEq.equipment_type,
      roma_number: newEq.roma_number.trim() || null,
      iteaf_last_date: newEq.iteaf_last_date || null,
      iteaf_next_date: newEq.iteaf_next_date || null,
      is_default: newEq.is_default,
    });
    setNewEq({
      name: "",
      equipment_type: "atomizador",
      roma_number: "",
      iteaf_last_date: "",
      iteaf_next_date: "",
      is_default: false,
    });
    await refresh();
  }

  async function handleDownload(fmt: "csv" | "json") {
    setExporting(fmt);
    try {
      await api.cueDownloadExport(fmt, campaignYear);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al exportar.");
    } finally {
      setExporting(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-stone-800">
        <Loader2 className="w-10 h-10 animate-spin text-[#4A1942]" />
        <p className="text-lg font-extrabold">Abriendo tu Cuaderno Digital de Explotación...</p>
      </div>
    );
  }

  const entries = data?.entries || [];
  const filteredEntries = entries.filter((item) => {
    if (filterType !== "todos" && item.entry_type !== filterType) return false;
    if (filterParcelId !== "todas" && String(item.parcel_id || "") !== filterParcelId) return false;
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Cabecera pantalla (oculta al imprimir) */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm font-extrabold text-[#4A1942] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Inicio
          </Link>
          <h2 className="text-3xl font-black text-stone-950 mt-0.5 flex items-center gap-2.5">
            <BookOpen className="w-8 h-8 text-[#1E6B43]" />
            Cuaderno Digital de Explotación (CUE)
          </h2>
          <p className="text-sm sm:text-base text-stone-700 font-semibold mt-1">
            Compatible con el Anexo V del SIEX · Fitosanitarios, abonado N-P-K, riegos, cosechas y labores con dictado por voz o foto.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Campaña agrícola"
            value={campaignYear}
            onChange={(e) => setCampaignYear(Number(e.target.value))}
            className="min-h-[42px] px-3 rounded-xl border-2 border-[#4A1942] bg-white font-black text-sm text-[#4A1942]"
          >
            {[2024, 2025, 2026, 2027].map((yr) => (
              <option key={yr} value={yr}>
                Campaña {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#F2C94C]" />
            PDF / Imprimir
          </button>
          <button
            type="button"
            disabled={exporting === "csv"}
            onClick={() => handleDownload("csv")}
            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-300 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel (.csv)
          </button>
          <button
            type="button"
            disabled={exporting === "json"}
            onClick={() => handleDownload("json")}
            className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-4 h-4 text-[#4A1942]" />
            SIEX (.json)
          </button>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 text-sm font-bold text-[#B91C1C] no-print">
          {error}
        </div>
      )}

      {/* PLAZOS DE SEGURIDAD ACTIVOS (ALERTA CRÍTICA ROJA) */}
      {data && data.dashboard.active_safety_holds.length > 0 && (
        <section className="bg-red-50 border-2 border-[#B91C1C] rounded-3xl p-4 sm:p-5 space-y-2.5 no-print">
          <h3 className="text-base font-black text-[#B91C1C] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5" />
            Plazos de seguridad activos — NO recolectar aún en estas parcelas
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.dashboard.active_safety_holds.map((h) => (
              <div
                key={h.entry_id}
                className="bg-white border border-red-300 rounded-2xl p-3 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-black text-sm text-stone-950">
                    {h.parcel_name} · {h.product_name}
                  </p>
                  <p className="text-xs font-semibold text-stone-600">
                    Aplicado {h.entry_date} ({h.safety_days} días plazo) · Seguro desde{" "}
                    <b className="text-[#B91C1C]">{h.safe_harvest_date}</b>
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#B91C1C] text-white text-xs font-black shrink-0">
                  Faltan {h.days_remaining} d
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Resumen de contadores + alertas legales */}
      {data && (
        <section className="space-y-3 no-print">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {[
              { l: "Fitosanitarios", v: data.dashboard.counts.fitosanitario || 0, c: "text-[#4A1942]", fk: "fitosanitario" },
              { l: "Abonados", v: data.dashboard.counts.fertilizacion || 0, c: "text-[#1E6B43]", fk: "fertilizacion" },
              { l: "Riegos", v: data.dashboard.counts.riego || 0, c: "text-blue-700", fk: "riego" },
              { l: "Cosechas", v: data.dashboard.counts.cosecha || 0, c: "text-amber-700", fk: "cosecha" },
              { l: "Labores", v: data.dashboard.counts.labor || 0, c: "text-[#7A2E6A]", fk: "labor" },
              { l: "Total campaña", v: data.dashboard.counts.total || 0, c: "text-stone-950", fk: "todos" },
            ].map((k) => {
              const isActive = activeTab === "registros" && filterType === k.fk;
              return (
                <button
                  key={k.l}
                  type="button"
                  onClick={() => {
                    setFilterType(k.fk);
                    setActiveTab("registros");
                  }}
                  className={`bg-white border-2 rounded-2xl p-3 text-center cursor-pointer transition-colors ${
                    isActive
                      ? "border-[#4A1942] bg-[#FAF8F5] shadow-sm"
                      : "border-[#DFD6CC] hover:border-[#4A1942]/50 hover:bg-[#FAF8F5]"
                  }`}
                >
                  <p className="text-[11px] font-extrabold uppercase text-stone-600">{k.l}</p>
                  <p className={`text-2xl font-black mt-0.5 ${k.c}`}>{k.v}</p>
                </button>
              );
            })}
          </div>

          {data.dashboard.alerts.length > 0 && (
            <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-4 space-y-2">
              <p className="text-xs font-black uppercase text-[#4A1942] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Avisos de cumplimiento CUE / SIEX ({data.dashboard.alerts.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {data.dashboard.alerts.slice(0, 4).map((al) => (
                  <div
                    key={al.code}
                    className="bg-white/90 border border-[#E5C158] rounded-xl p-2.5 text-xs"
                  >
                    <p
                      className={`font-black ${
                        al.level === "alta" ? "text-[#B91C1C]" : "text-stone-950"
                      }`}
                    >
                      {al.title}
                    </p>
                    <p className="font-semibold text-stone-700 mt-0.5">{al.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Pestañas de navegación del módulo */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 no-print">
        {[
          { id: "nuevo" as const, label: "+ Nuevo apunte", icon: Plus },
          {
            id: "registros" as const,
            label: `Registros (${entries.length})`,
            icon: ClipboardList,
          },
          { id: "balance" as const, label: "Balance N-P-K y Agua", icon: Leaf },
          { id: "config" as const, label: "REA, ROPO y Equipos", icon: UserCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[48px] px-3 rounded-2xl border-2 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                active
                  ? "bg-[#4A1942] text-white border-[#4A1942] shadow-sm"
                  : "bg-white text-stone-800 border-[#DFD6CC] hover:bg-[#FAF8F5]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* PESTAÑA 1: NUEVO APUNTE (VOZ/FOTO IA + FORMULARIO ANEXO V SIEX)     */}
      {/* =================================================================== */}
      {activeTab === "nuevo" && (
        <section className="space-y-5 no-print">
          {/* Captura rápida con IA (Voz / Texto / Foto envase o albarán) */}
          <div className="bg-[#4A1942] text-white rounded-3xl p-5 space-y-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-black flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#F2C94C]" />
                  Rellenar rápido por voz, texto o foto del envase
                </h3>
                <p className="text-xs font-semibold text-purple-100">
                  Ej.: «Hoy he sulfatado 4 ha de La Vega con azufre mojable a 3 kg/ha contra oídio, 85 €» o haz foto a la etiqueta/albarán.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={aiNote}
                onChange={(e) => setAiNote(e.target.value)}
                placeholder="Escribe o dicta qué tratamiento, abono, riego o cosecha has hecho..."
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-white text-stone-950 font-bold text-sm focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={aiExtracting}
                  onClick={toggleVoiceRecording}
                  className={`min-h-[46px] px-4 rounded-xl font-black text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                    recording
                      ? "bg-[#B91C1C] text-white animate-pulse"
                      : "bg-[#F2C94C] text-[#381132]"
                  }`}
                >
                  {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {recording ? "Parar" : "Voz"}
                </button>

                <button
                  type="button"
                  disabled={aiExtracting}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[46px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#F2C94C]" />
                  Foto envase
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,audio/*"
                  onChange={handleMediaSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={aiExtracting || !aiNote.trim()}
                  onClick={handleExtractFromText}
                  className="min-h-[46px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {aiExtracting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  Rellenar
                </button>
              </div>
            </div>

            {aiFeedback && (
              <p className="text-xs font-extrabold text-[#F2C94C] bg-white/10 rounded-xl px-3 py-2">
                {aiFeedback}
              </p>
            )}
          </div>

          {saveSuccess && (
            <div className="bg-emerald-50 border-2 border-[#1E6B43] rounded-2xl p-4 text-sm font-black text-[#1E6B43] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              {saveSuccess}
            </div>
          )}

          {/* Formulario estructurado CUE */}
          <form
            onSubmit={handleSaveEntry}
            className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm"
          >
            {/* Selector de bloque */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {BLOCK_OPTIONS.map((b) => {
                const Icon = b.icon;
                const active = entryType === b.type;
                return (
                  <button
                    key={b.type}
                    type="button"
                    onClick={() => setEntryType(b.type)}
                    className={`p-3 rounded-2xl border-2 text-left cursor-pointer transition-all ${
                      active
                        ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C] shadow-sm"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    <Icon className="w-5 h-5 mb-1" />
                    <p className="text-xs font-black leading-tight">{b.short}</p>
                  </button>
                );
              })}
            </div>

            {/* Datos comunes: Fecha, Parcela SIGPAC, Superficie, Cultivo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Fecha de actuación *
                </label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Parcela (SIGPAC)
                </label>
                <select
                  value={parcelId}
                  onChange={(e) => handleSelectParcel(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                >
                  <option value="">-- Seleccionar parcela --</option>
                  {parcels.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name} ({roundDecimalStr(p.hectares, 2)} ha{p.sigpac_ref ? ` · ${p.sigpac_ref}` : ""})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Superficie tratada (ha)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={treatedAreaHa}
                  onChange={(e) => setTreatedAreaHa(e.target.value)}
                  onBlur={() => setTreatedAreaHa((v) => roundDecimalStr(v, 2))}
                  placeholder="Ej. 4.5"
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Cultivo / variedad
                </label>
                <input
                  type="text"
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  placeholder="Ej. Pistacho, Olivar, Almendro, Cereal..."
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>
            </div>

            {/* BLOQUE FITOSANITARIO */}
            {entryType === "fitosanitario" && (
              <div className="bg-[#FAF8F5] border-2 border-[#EFEAE3] rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-[#4A1942]">
                    Datos obligatorios del tratamiento fitosanitario (Anexo V SIEX)
                  </p>
                  {data && (
                    <select
                      aria-label="Cargar producto común"
                      defaultValue=""
                      onChange={(e) => {
                        const prod = data.catalogs.phytosanitary.find(
                          (x) => x.mapa_reg_number === e.target.value
                        );
                        if (prod) {
                          setProductName(prod.product_name);
                          setMapaRegNumber(prod.mapa_reg_number);
                          setActiveSubstance(prod.active_substance);
                          setPestTarget(prod.typical_pests);
                          setDoseValue(String(prod.default_dose));
                          setDoseUnit(prod.dose_unit);
                          setSafetyDays(String(prod.safety_days));
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-xl border border-[#4A1942]/40 bg-white text-xs font-extrabold text-[#4A1942]"
                    >
                      <option value="">+ Rellenar desde catálogo habitual...</option>
                      {data.catalogs.phytosanitary.map((p) => (
                        <option key={p.mapa_reg_number} value={p.mapa_reg_number}>
                          {p.product_name} (MAPA {p.mapa_reg_number})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Producto comercial *
                    </label>
                    <input
                      type="text"
                      required
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      placeholder="Ej. Azufre mojable 80%"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Nº Registro MAPA (etiqueta)
                    </label>
                    <input
                      type="text"
                      value={mapaRegNumber}
                      onChange={(e) => setMapaRegNumber(e.target.value)}
                      placeholder="Ej. 13351 o ES-00412"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Materia activa
                    </label>
                    <input
                      type="text"
                      value={activeSubstance}
                      onChange={(e) => setActiveSubstance(e.target.value)}
                      placeholder="Ej. Azufre 80%"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Plaga / enfermedad / motivo *
                    </label>
                    <input
                      type="text"
                      required
                      value={pestTarget}
                      onChange={(e) => setPestTarget(e.target.value)}
                      placeholder="Ej. Oídio, Mildiu, Polilla..."
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Dosis *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={doseValue}
                        onChange={(e) => setDoseValue(e.target.value)}
                        onBlur={() => setDoseValue((v) => roundDecimalStr(v, 2))}
                        placeholder="3.0"
                        className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Unidad
                      </label>
                      <select
                        value={doseUnit}
                        onChange={(e) => setDoseUnit(e.target.value)}
                        className="w-full min-h-[42px] px-2 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                      >
                        <option value="kg/ha">kg/ha</option>
                        <option value="l/ha">l/ha</option>
                        <option value="cc/hl">cc/hl</option>
                        <option value="g/hl">g/hl</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Caldo (L/ha)
                      </label>
                      <input
                        type="number"
                        value={brothVolume}
                        onChange={(e) => setBrothVolume(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Plazo seg. (días)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={safetyDays}
                        onChange={(e) => setSafetyDays(e.target.value)}
                        placeholder="15"
                        className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Aplicador (carné ROPO)
                    </label>
                    <select
                      value={applicatorId}
                      onChange={(e) => setApplicatorId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    >
                      <option value="">-- Sin asignar --</option>
                      {(data?.applicators || []).map((a) => (
                        <option key={a.id} value={String(a.id)}>
                          {a.full_name} (ROPO {a.ropo_number})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Equipo de aplicación (ROMA / ITEAF)
                    </label>
                    <select
                      value={equipmentId}
                      onChange={(e) => setEquipmentId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    >
                      <option value="">-- Sin asignar --</option>
                      {(data?.equipments || []).map((eq) => (
                        <option key={eq.id} value={String(eq.id)}>
                          {eq.name} {eq.roma_number ? `(ROMA ${eq.roma_number})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* BLOQUE FERTILIZACIÓN */}
            {entryType === "fertilizacion" && (
              <div className="bg-emerald-50/60 border-2 border-emerald-200 rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-[#1E6B43]">
                    Datos de abonado y riqueza N-P-K (balance de nitratos)
                  </p>
                  {data && (
                    <select
                      aria-label="Cargar abono común"
                      defaultValue=""
                      onChange={(e) => {
                        const f = data.catalogs.fertilizers.find((x) => x.name === e.target.value);
                        if (f) {
                          setProductName(f.name);
                          setFertilizerType(f.fertilizer_type);
                          setNPct(String(f.n_pct));
                          setPPct(String(f.p_pct));
                          setKPct(String(f.k_pct));
                          setDoseValue(String(f.default_dose));
                          setDoseUnit("kg/ha");
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-xl border border-emerald-400 bg-white text-xs font-extrabold text-[#1E6B43]"
                    >
                      <option value="">+ Elegir abono habitual...</option>
                      {data.catalogs.fertilizers.map((f) => (
                        <option key={f.name} value={f.name}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Nombre del abono *
                    </label>
                    <input
                      type="text"
                      required
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      placeholder="Ej. Triple 15, Urea 46%, Estiércol..."
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      Tipo de fertilizante
                    </label>
                    <select
                      value={fertilizerType}
                      onChange={(e) => setFertilizerType(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    >
                      <option value="mineral">Mineral / Inorgánico</option>
                      <option value="organico">Orgánico</option>
                      <option value="estiercol_purin">Estiércol / Purín</option>
                      <option value="fertirrigacion">Fertirrigación (en el agua)</option>
                      <option value="organo_mineral">Órgano-mineral</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Dosis *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={doseValue}
                        onChange={(e) => setDoseValue(e.target.value)}
                        onBlur={() => setDoseValue((v) => roundDecimalStr(v, 2))}
                        placeholder="300"
                        className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-stone-700 mb-1">
                        Unidad
                      </label>
                      <select
                        value={doseUnit}
                        onChange={(e) => setDoseUnit(e.target.value)}
                        className="w-full min-h-[42px] px-2 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                      >
                        <option value="kg/ha">kg/ha</option>
                        <option value="l/ha">l/ha</option>
                        <option value="kg">kg totales</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      % Nitrógeno (N)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={nPct}
                      onChange={(e) => setNPct(e.target.value)}
                      onBlur={() => setNPct((v) => roundDecimalStr(v, 1))}
                      placeholder="15"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      % Fósforo (P₂O₅)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={pPct}
                      onChange={(e) => setPPct(e.target.value)}
                      onBlur={() => setPPct((v) => roundDecimalStr(v, 1))}
                      placeholder="15"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-stone-700 mb-1">
                      % Potasio (K₂O)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={kPct}
                      onChange={(e) => setKPct(e.target.value)}
                      onBlur={() => setKPct((v) => roundDecimalStr(v, 1))}
                      placeholder="15"
                      className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* BLOQUE RIEGO */}
            {entryType === "riego" && (
              <div className="bg-blue-50/70 border-2 border-blue-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Volumen aplicado (m³/ha) * · (1 mm = 10 m³/ha)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={waterM3Ha}
                    onChange={(e) => setWaterM3Ha(e.target.value)}
                    onBlur={() => setWaterM3Ha((v) => roundDecimalStr(v, 1))}
                    placeholder="Ej. 150"
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Sistema de riego
                  </label>
                  <select
                    value={irrigationSystem}
                    onChange={(e) => setIrrigationSystem(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                  >
                    <option value="goteo">Goteo / localizado</option>
                    <option value="aspersion">Aspersión</option>
                    <option value="pivot">Pívot</option>
                    <option value="inundacion">Gravedad / a manta</option>
                  </select>
                </div>
              </div>
            )}

            {/* BLOQUE COSECHA */}
            {entryType === "cosecha" && (
              <div className="bg-amber-50/70 border-2 border-amber-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Producción recolectada (kg totales) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={harvestKg}
                    onChange={(e) => setHarvestKg(e.target.value)}
                    onBlur={() => setHarvestKg((v) => roundDecimalStr(v, 1))}
                    placeholder="Ej. 32500"
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Cooperativa / comprador destino
                  </label>
                  <input
                    type="text"
                    value={harvestDestination}
                    onChange={(e) => setHarvestDestination(e.target.value)}
                    placeholder="Ej. Coop. Nuestra Señora..."
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Nº albarán / lote trazabilidad
                  </label>
                  <input
                    type="text"
                    value={batchLot}
                    onChange={(e) => setBatchLot(e.target.value)}
                    placeholder="Ej. ALB-2026-014"
                    className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                  />
                </div>
              </div>
            )}

            {/* Enlace económico + notas + opciones */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  {entryType === "cosecha"
                    ? "Importe cobrado (€) · Opcional"
                    : "Coste de esta actuación (€) · Opcional"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={costEur}
                  onChange={(e) => setCostEur(e.target.value)}
                  onBlur={() => setCostEur((v) => roundDecimalStr(v, 2))}
                  placeholder="Ej. 140"
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Observaciones / detalles de campo
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Aplicado a primera hora sin viento, parcela seca..."
                  className="w-full min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createTx}
                    onChange={(e) => setCreateTx(e.target.checked)}
                    className="w-4 h-4 accent-[#4A1942]"
                  />
                  Apuntar también en mis cuentas económicas (si indico €)
                </label>
                {entryType === "fitosanitario" && (
                  <label className="inline-flex items-center gap-2 text-xs font-extrabold text-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={captureWeather}
                      onChange={(e) => setCaptureWeather(e.target.checked)}
                      className="w-4 h-4 accent-[#1E6B43]"
                    />
                    Guardar viento y Tª actual (Open-Meteo)
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={savingEntry}
                className="min-h-[52px] px-7 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-base inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
              >
                {savingEntry ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
                Guardar en el Cuaderno
              </button>
            </div>
          </form>
        </section>
      )}

      {/* =================================================================== */}
      {/* PESTAÑA 2: REGISTROS DE LA CAMPAÑA                                  */}
      {/* =================================================================== */}
      {activeTab === "registros" && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black text-stone-950">
              Anotaciones de la campaña {campaignYear} ({filteredEntries.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-xs font-extrabold"
              >
                <option value="todos">Todos los bloques</option>
                <option value="fitosanitario">Solo fitosanitarios</option>
                <option value="fertilizacion">Solo abonados</option>
                <option value="riego">Solo riegos</option>
                <option value="cosecha">Solo cosechas</option>
                <option value="labor">Solo labores</option>
              </select>

              <select
                value={filterParcelId}
                onChange={(e) => setFilterParcelId(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-xs font-extrabold"
              >
                <option value="todas">Todas las parcelas</option>
                {parcels.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredEntries.length === 0 ? (
            <p className="py-10 text-center text-stone-600 font-bold">
              Aún no hay anotaciones con este filtro. Pulsa «+ Nuevo apunte» para registrar la primera.
            </p>
          ) : (
            <div className="divide-y divide-[#EFEAE3]">
              {filteredEntries.map((item) => (
                <div key={item.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-black px-2 py-0.5 rounded-md bg-[#4A1942] text-white">
                        {item.entry_date}
                      </span>
                      <span className="text-xs font-black px-2 py-0.5 rounded-md bg-[#FEF9E7] border border-[#E5C158] text-[#381132]">
                        {item.entry_type_label}
                      </span>
                      {item.parcel_name && (
                        <span className="text-xs font-extrabold text-stone-900">
                          {item.parcel_name}
                          {item.treated_area_ha ? ` (${formatNumber(item.treated_area_ha, 2)} ha)` : ""}
                        </span>
                      )}
                      {item.sigpac_ref && (
                        <span className="text-[11px] font-bold text-stone-500">
                          SIGPAC {item.sigpac_ref}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-black text-stone-950">
                      {item.entry_type === "fitosanitario" && (
                        <>
                          {item.product_name || "Tratamiento fitosanitario"}
                          {item.mapa_reg_number ? ` · MAPA ${item.mapa_reg_number}` : " · (Sin nº MAPA)"}
                          {item.pest_target ? ` · Contra: ${item.pest_target}` : ""}
                          {item.dose_value ? ` · ${item.dose_value} ${item.dose_unit || ""}` : ""}
                          {item.safety_days ? ` · Plazo seg. ${item.safety_days} días` : ""}
                        </>
                      )}
                      {item.entry_type === "fertilizacion" && (
                        <>
                          {item.product_name || "Abonado"}
                          {item.fertilizer_type ? ` (${item.fertilizer_type})` : ""}
                          {item.dose_value ? ` · ${item.dose_value} ${item.dose_unit || "kg/ha"}` : ""}
                          {(item.n_pct || item.p_pct || item.k_pct)
                            ? ` · N-P-K: ${item.n_pct ?? 0}-${item.p_pct ?? 0}-${item.k_pct ?? 0}%`
                            : ""}
                        </>
                      )}
                      {item.entry_type === "riego" && (
                        <>
                          {item.water_m3_ha
                            ? `Riego ${item.irrigation_system || ""} · ${item.water_m3_ha} m³/ha`
                            : item.product_name || `Riego ${item.irrigation_system || ""}`}
                        </>
                      )}
                      {item.entry_type === "cosecha" && (
                        <>
                          {item.harvest_kg
                            ? `Recolección: ${formatNumber(item.harvest_kg, 0)} kg`
                            : item.product_name || "Recolección / Cosecha"}
                          {item.harvest_destination ? ` · Destino: ${item.harvest_destination}` : ""}
                          {item.batch_lot ? ` · Lote ${item.batch_lot}` : ""}
                        </>
                      )}
                      {item.entry_type === "labor" &&
                        (item.notes || item.product_name || "Labor cultural registrada")}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-stone-600">
                      {item.applicator_name && (
                        <span>
                          Aplicador: {item.applicator_name} (ROPO {item.applicator_ropo})
                        </span>
                      )}
                      {item.equipment_name && <span>Equipo: {item.equipment_name}</span>}
                      {item.weather_snapshot && (
                        <span className="inline-flex items-center gap-1 text-[#1E6B43]">
                          <Wind className="w-3.5 h-3.5" />
                          {item.weather_snapshot.temp_c}°C · {item.weather_snapshot.wind_kmh} km/h
                        </span>
                      )}
                      {item.linked_transaction_id && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#1E6B43]">
                          {item.cost_eur && item.cost_eur > 0
                            ? `Enlazado a cuentas (${formatEuro(item.cost_eur)})`
                            : "Incorporado desde registro confirmado"}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteEntry(item.id)}
                    className="p-2 rounded-xl text-stone-500 hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer shrink-0"
                    title="Eliminar registro"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* =================================================================== */}
      {/* PESTAÑA 3: BALANCE N-P-K, AGUA Y COSECHA POR PARCELA                */}
      {/* =================================================================== */}
      {activeTab === "balance" && data && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm no-print">
          <div>
            <h3 className="text-lg font-black text-stone-950">
              Balance agronómico por parcela — Campaña {campaignYear}
            </h3>
            <p className="text-xs font-semibold text-stone-600">
              Cálculo determinista de unidades fertilizantes (N, P₂O₅, K₂O en kg/ha), volumen de riego (m³/ha) y producción recolectada.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b-2 border-[#EFEAE3] text-stone-600 font-black">
                  <th className="py-2 pr-3">Parcela</th>
                  <th className="py-2 pr-3 text-center">Fitos</th>
                  <th className="py-2 pr-3 text-right">N (kg/ha)</th>
                  <th className="py-2 pr-3 text-right">P₂O₅</th>
                  <th className="py-2 pr-3 text-right">K₂O</th>
                  <th className="py-2 pr-3 text-right">Agua (m³/ha)</th>
                  <th className="py-2 text-right">Cosecha</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAE3]">
                {data.dashboard.parcel_balances.map((b) => (
                  <tr key={b.parcel_id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-black text-stone-950">{b.parcel_name}</p>
                      <p className="text-[11px] font-semibold text-stone-500">
                        {b.crop_type} · {b.hectares} ha {b.sigpac_ref ? `· ${b.sigpac_ref}` : ""}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 text-center font-extrabold">{b.phyto_count}</td>
                    <td className="py-2.5 pr-3 text-right font-black">
                      <span
                        className={
                          b.nitrate_warning
                            ? "px-2 py-0.5 rounded-full bg-red-100 text-[#B91C1C]"
                            : "text-[#1E6B43]"
                        }
                      >
                        {formatNumber(b.n_kg_ha, 1)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold">{formatNumber(b.p_kg_ha, 1)}</td>
                    <td className="py-2.5 pr-3 text-right font-bold">{formatNumber(b.k_kg_ha, 1)}</td>
                    <td className="py-2.5 pr-3 text-right font-bold text-blue-800">
                      {formatNumber(b.water_m3_ha, 0)}
                    </td>
                    <td className="py-2.5 text-right font-black text-stone-950">
                      {b.harvest_kg_total > 0
                        ? `${formatNumber(b.harvest_kg_total, 0)} kg (${formatNumber(b.harvest_kg_ha, 0)}/ha)`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* PESTAÑA 4: DATOS GENERALES REA, APLICADORES ROPO Y EQUIPOS ROMA     */}
      {/* =================================================================== */}
      {activeTab === "config" && data && (
        <section className="space-y-5 no-print">
          {/* Datos generales explotación / REA */}
          <form
            onSubmit={handleSaveConfig}
            className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm"
          >
            <h3 className="text-lg font-black text-stone-950">
              Datos generales del Cuaderno ({activeCompany?.name} · {activeCompany?.nif})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Código REA (Registro Explotaciones Agrícolas)
                </label>
                <input
                  type="text"
                  value={reaCode}
                  onChange={(e) => setReaCode(e.target.value)}
                  placeholder="Ej. ES1300012345"
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Asesor técnico / Cooperativa (opcional)
                </label>
                <input
                  type="text"
                  value={advisorName}
                  onChange={(e) => setAdvisorName(e.target.value)}
                  placeholder="Nombre del técnico o cooperativa"
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Nº ROPO del asesor (opcional)
                </label>
                <input
                  type="text"
                  value={advisorRopo}
                  onChange={(e) => setAdvisorRopo(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-stone-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gipEnabled}
                  onChange={(e) => setGipEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#1E6B43]"
                />
                Explotación acogida a Gestión Integrada de Plagas (GIP)
              </label>
              <button
                type="submit"
                disabled={savingConfig}
                className="min-h-[44px] px-5 rounded-xl bg-[#4A1942] text-white font-black text-sm cursor-pointer"
              >
                {savingConfig ? "Guardando..." : "Guardar datos CUE"}
              </button>
            </div>
          </form>

          {/* Aplicadores ROPO + Equipos ROMA/ITEAF */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Aplicadores ROPO */}
            <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
              <h4 className="text-base font-black text-stone-950">
                Aplicadores autorizados (Carné ROPO)
              </h4>

              <form onSubmit={handleAddApplicator} className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nombre completo *"
                  value={newApp.full_name}
                  onChange={(e) => setNewApp({ ...newApp, full_name: e.target.value })}
                  className="col-span-2 min-h-[40px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Nº Carné ROPO *"
                  value={newApp.ropo_number}
                  onChange={(e) => setNewApp({ ...newApp, ropo_number: e.target.value })}
                  className="min-h-[40px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
                <select
                  value={newApp.ropo_level}
                  onChange={(e) => setNewApp({ ...newApp, ropo_level: e.target.value })}
                  className="min-h-[40px] px-2 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  <option value="basico">Nivel Básico</option>
                  <option value="cualificado">Nivel Cualificado</option>
                  <option value="fumigador">Fumigador</option>
                  <option value="piloto">Piloto aplicador</option>
                </select>
                <input
                  type="text"
                  placeholder="NIF (opcional)"
                  value={newApp.nif}
                  onChange={(e) => setNewApp({ ...newApp, nif: e.target.value })}
                  className="min-h-[40px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
                <div>
                  <input
                    type="date"
                    title="Caducidad carné ROPO"
                    value={newApp.ropo_expiry}
                    onChange={(e) => setNewApp({ ...newApp, ropo_expiry: e.target.value })}
                    className="w-full min-h-[40px] px-2 rounded-xl border-2 border-[#DFD6CC] font-bold text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="col-span-2 min-h-[42px] rounded-xl bg-[#F2C94C] border-2 border-[#D4A72C] text-[#381132] font-black text-sm cursor-pointer"
                >
                  + Añadir aplicador ROPO
                </button>
              </form>

              <div className="divide-y divide-[#EFEAE3]">
                {data.applicators.map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-black text-stone-950">{a.full_name}</p>
                      <p className="font-semibold text-stone-600">
                        ROPO {a.ropo_number} · {a.ropo_level}
                        {a.ropo_expiry ? ` · Caduca ${a.ropo_expiry}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.cueDeleteApplicator(a.id);
                        await refresh();
                      }}
                      className="p-1.5 text-stone-500 hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Equipos ROMA / ITEAF */}
            <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 space-y-4 shadow-sm">
              <h4 className="text-base font-black text-stone-950">
                Maquinaria de aplicación (ROMA / ITEAF)
              </h4>

              <form onSubmit={handleAddEquipment} className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Nombre equipo (ej. Atomizador 1500 L) *"
                  value={newEq.name}
                  onChange={(e) => setNewEq({ ...newEq, name: e.target.value })}
                  className="col-span-2 min-h-[40px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
                <select
                  value={newEq.equipment_type}
                  onChange={(e) => setNewEq({ ...newEq, equipment_type: e.target.value })}
                  className="min-h-[40px] px-2 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  <option value="atomizador">Atomizador</option>
                  <option value="pulverizador_hidraulico">Pulverizador hidráulico / barra</option>
                  <option value="espolvoreador">Espolvoreador (azufre)</option>
                  <option value="abonadora">Abonadora</option>
                  <option value="riego_fertirrigacion">Equipo fertirrigación</option>
                </select>
                <input
                  type="text"
                  placeholder="Nº ROMA"
                  value={newEq.roma_number}
                  onChange={(e) => setNewEq({ ...newEq, roma_number: e.target.value })}
                  className="min-h-[40px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
                />
                <div>
                  <label className="block text-[10px] font-extrabold text-stone-600 mb-0.5">
                    Última ITEAF
                  </label>
                  <input
                    type="date"
                    value={newEq.iteaf_last_date}
                    onChange={(e) => setNewEq({ ...newEq, iteaf_last_date: e.target.value })}
                    className="w-full min-h-[38px] px-2 rounded-xl border-2 border-[#DFD6CC] font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-stone-600 mb-0.5">
                    Próxima ITEAF
                  </label>
                  <input
                    type="date"
                    value={newEq.iteaf_next_date}
                    onChange={(e) => setNewEq({ ...newEq, iteaf_next_date: e.target.value })}
                    className="w-full min-h-[38px] px-2 rounded-xl border-2 border-[#DFD6CC] font-bold text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="col-span-2 min-h-[42px] rounded-xl bg-[#4A1942] text-white font-black text-sm cursor-pointer"
                >
                  + Añadir maquinaria
                </button>
              </form>

              <div className="divide-y divide-[#EFEAE3]">
                {data.equipments.map((eq) => (
                  <div key={eq.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-black text-stone-950">{eq.name}</p>
                      <p className="font-semibold text-stone-600">
                        {eq.roma_number ? `ROMA ${eq.roma_number}` : "Sin ROMA"}
                        {eq.iteaf_next_date ? ` · Próxima ITEAF: ${eq.iteaf_next_date}` : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.cueDeleteEquipment(eq.id);
                        await refresh();
                      }}
                      className="p-1.5 text-stone-500 hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* HOJA OFICIAL IMPRIMIBLE A4 (SOLO VISIBLE AL IMPRIMIR / GUARDAR PDF) */}
      {/* =================================================================== */}
      {data && (
        <section className="hidden print:block space-y-4 text-black text-xs">
          <div className="border-b-2 border-black pb-2">
            <h1 className="text-lg font-black">
              CUADERNO DIGITAL DE EXPLOTACIÓN AGRÍCOLA (CUE · ANEXO V SIEX) — CAMPAÑA {campaignYear}
            </h1>
            <p className="font-bold">
              Explotación: {activeCompany?.name} · NIF: {activeCompany?.nif} · Código REA:{" "}
              {data.config.rea_code || "No indicado"} · Municipio: {activeCompany?.municipality || "—"}
            </p>
            <p>
              Aplicadores ROPO:{" "}
              {data.applicators.map((a) => `${a.full_name} (${a.ropo_number})`).join(", ") || "—"}
            </p>
            <p>
              Equipos ROMA:{" "}
              {data.equipments.map((e) => `${e.name} (${e.roma_number || "s/n"})`).join(", ") || "—"}
            </p>
          </div>

          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-stone-200">
                <th className="border border-black p-1">Fecha</th>
                <th className="border border-black p-1">Bloque</th>
                <th className="border border-black p-1">Parcela / SIGPAC</th>
                <th className="border border-black p-1">ha</th>
                <th className="border border-black p-1">Producto / Detalle</th>
                <th className="border border-black p-1">MAPA / N-P-K</th>
                <th className="border border-black p-1">Dosis / Vol.</th>
                <th className="border border-black p-1">ROPO / Equipo</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="border border-black p-1">{e.entry_date}</td>
                  <td className="border border-black p-1">{e.entry_type_label}</td>
                  <td className="border border-black p-1">
                    {e.parcel_name || "—"} {e.sigpac_ref ? `(${e.sigpac_ref})` : ""}
                  </td>
                  <td className="border border-black p-1">{e.treated_area_ha || "—"}</td>
                  <td className="border border-black p-1">
                    {e.product_name || e.harvest_destination || e.notes || "—"}
                    {e.pest_target ? ` [${e.pest_target}]` : ""}
                  </td>
                  <td className="border border-black p-1">
                    {e.entry_type === "fitosanitario"
                      ? e.mapa_reg_number || "—"
                      : e.entry_type === "fertilizacion"
                      ? `${e.n_pct ?? 0}-${e.p_pct ?? 0}-${e.k_pct ?? 0}`
                      : "—"}
                  </td>
                  <td className="border border-black p-1">
                    {e.entry_type === "riego"
                      ? e.water_m3_ha != null
                        ? `${e.water_m3_ha} m³/ha`
                        : "—"
                      : e.entry_type === "cosecha"
                      ? e.harvest_kg != null
                        ? `${e.harvest_kg} kg`
                        : "—"
                      : e.dose_value != null
                      ? `${e.dose_value} ${e.dose_unit || ""}`
                      : "—"}
                  </td>
                  <td className="border border-black p-1">
                    {e.applicator_ropo || "—"} / {e.equipment_roma || e.equipment_name || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-[10px] pt-2">
            Generado por AgroCopiloto el {new Date().toLocaleDateString("es-ES")}. Firma del titular / aplicador: ___________________________
          </p>
        </section>
      )}
      <ConfirmationModal
        modal={confirmModal}
        durationMs={2000}
        onClose={() => setConfirmModal(null)}
      />
    </div>
  );
}
