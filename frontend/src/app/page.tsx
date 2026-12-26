"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudSnow,
  CloudSun,
  Droplets,
  Inbox,
  Loader2,
  MapPin,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Sprout,
  Square,
  Sun,
  Wind,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type {
  CategoryKey,
  FarmOverviewResponse,
  Parcel,
  Transaction,
  VoiceQueryAnswer,
  WeatherForecastResponse,
} from "@/types/agro";
import { formatNumber } from "@/lib/format";
import {
  ConfirmationModal,
  type ConfirmationModalData,
} from "@/components/ConfirmationModal";
import { QuickConfirmCard } from "@/components/QuickConfirmCard";
import { VoiceQueryAnswerCard } from "@/components/VoiceQueryAnswerCard";

function HomeWeatherIcon({
  icon,
  className = "w-11 h-11",
}: {
  icon: string;
  className?: string;
}) {
  switch (icon) {
    case "sun":
      return <Sun className={`${className} text-amber-500`} />;
    case "cloud_sun":
      return <CloudSun className={`${className} text-amber-600`} />;
    case "cloud":
      return <Cloud className={`${className} text-stone-500`} />;
    case "fog":
      return <CloudFog className={`${className} text-stone-500`} />;
    case "rain":
      return <CloudDrizzle className={`${className} text-sky-700`} />;
    case "snow":
      return <CloudSnow className={`${className} text-sky-500`} />;
    case "storm":
      return <CloudLightning className={`${className} text-[#4A1942]`} />;
    default:
      return <CloudSun className={`${className} text-amber-600`} />;
  }
}

type HomeCropKey = "vid" | "olivo" | "almendro" | "pistacho" | "cereal";

interface CropLaborOption {
  label: string;
  category: string;
}

const HOME_CROP_STORAGE_PREFIX = "agro_home_crop_v1";

const HOME_CROPS: Array<{ key: HomeCropKey; label: string }> = [
  { key: "vid", label: "Vid" },
  { key: "olivo", label: "Olivo" },
  { key: "almendro", label: "Almendro" },
  { key: "pistacho", label: "Pistacho" },
  { key: "cereal", label: "Cereal" },
];

// Labores habituales por cultivo en España ordenadas de más a menos frecuentes en la campaña
const CROP_LABORS: Record<HomeCropKey, CropLaborOption[]> = {
  vid: [
    { label: "Arado / Laboreo", category: "maquinaria" },
    { label: "Tratamiento fitosanitario", category: "fitosanitarios" },
    { label: "Poda", category: "mano_de_obra" },
    { label: "Riego", category: "agua" },
    { label: "Poda en verde / Desbrote", category: "mano_de_obra" },
    { label: "Sarmentar / Picado", category: "mano_de_obra" },
    { label: "Vendimia / Recolección", category: "mano_de_obra" },
    { label: "Abonado", category: "abono" },
    { label: "Herbicida / Control hierba", category: "fitosanitarios" },
    { label: "Atado / Emparrado", category: "mano_de_obra" },
    { label: "Reposición de marras", category: "semillas" },
  ],
  olivo: [
    { label: "Arado / Laboreo", category: "maquinaria" },
    { label: "Tratamiento fitosanitario", category: "fitosanitarios" },
    { label: "Riego", category: "agua" },
    { label: "Recolección aceituna", category: "mano_de_obra" },
    { label: "Poda", category: "mano_de_obra" },
    { label: "Picado / Retirada de ramón", category: "maquinaria" },
    { label: "Abonado / Foliar", category: "abono" },
    { label: "Desvareto / Quitar chupones", category: "mano_de_obra" },
    { label: "Herbicida / Desbroce", category: "fitosanitarios" },
  ],
  almendro: [
    { label: "Riego / Fertirrigación", category: "agua" },
    { label: "Tratamiento fitosanitario", category: "fitosanitarios" },
    { label: "Arado / Laboreo", category: "maquinaria" },
    { label: "Poda", category: "mano_de_obra" },
    { label: "Abonado", category: "abono" },
    { label: "Recolección almendra", category: "mano_de_obra" },
    { label: "Picado de restos de poda", category: "maquinaria" },
    { label: "Herbicida / Desbroce", category: "fitosanitarios" },
    { label: "Quitar chupones", category: "mano_de_obra" },
    { label: "Plantación / Reposición", category: "semillas" },
  ],
  pistacho: [
    { label: "Arado / Laboreo", category: "maquinaria" },
    { label: "Riego / Fertirrigación", category: "agua" },
    { label: "Tratamiento fitosanitario", category: "fitosanitarios" },
    { label: "Poda", category: "mano_de_obra" },
    { label: "Recogida de restos de poda", category: "mano_de_obra" },
    { label: "Abonado / Foliar", category: "abono" },
    { label: "Recolección pistacho", category: "mano_de_obra" },
    { label: "Picado de restos de poda", category: "maquinaria" },
    { label: "Herbicida / Control hierba", category: "fitosanitarios" },
    { label: "Quitar chupones / Rebrotes", category: "mano_de_obra" },
    { label: "Injerto / Plantación", category: "semillas" },
  ],
  cereal: [
    { label: "Arado / Laboreo", category: "maquinaria" },
    { label: "Abonado de cobertera", category: "abono" },
    { label: "Tratamiento herbicida", category: "fitosanitarios" },
    { label: "Siembra / Sementera", category: "semillas" },
    { label: "Abonado de fondo", category: "abono" },
    { label: "Cosecha / Siega", category: "maquinaria" },
    { label: "Tratamiento fungicida / plagas", category: "fitosanitarios" },
    { label: "Rulado", category: "maquinaria" },
    { label: "Empacado / Picado de paja", category: "maquinaria" },
    { label: "Riego", category: "agua" },
  ],
};

function isValidHomeCrop(value: string | null): value is HomeCropKey {
  return value === "vid" || value === "olivo" || value === "almendro" || value === "pistacho" || value === "cereal";
}

function inferHomeCropFromText(cropText?: string | null): HomeCropKey | null {
  const norm = (cropText || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (!norm) return null;
  if (norm.includes("pistach")) return "pistacho";
  if (norm.includes("almendr")) return "almendro";
  if (norm.includes("oliv") || norm.includes("aceitun")) return "olivo";
  if (norm.includes("vin") || norm.includes("vid") || norm.includes("uva") || norm.includes("cepa")) return "vid";
  if (
    norm.includes("cereal") ||
    norm.includes("trigo") ||
    norm.includes("cebada") ||
    norm.includes("avena") ||
    norm.includes("centeno") ||
    norm.includes("maiz")
  ) {
    return "cereal";
  }
  return null;
}

function getCropStorageKey(companyId?: number | null): string {
  return companyId ? `${HOME_CROP_STORAGE_PREFIX}_company_${companyId}` : HOME_CROP_STORAGE_PREFIX;
}

function readStoredHomeCrop(companyId?: number | null): HomeCropKey | null {
  if (typeof window === "undefined") return null;
  try {
    const companySaved = companyId ? window.localStorage.getItem(getCropStorageKey(companyId)) : null;
    if (isValidHomeCrop(companySaved)) return companySaved;
    const globalSaved = window.localStorage.getItem(HOME_CROP_STORAGE_PREFIX);
    if (isValidHomeCrop(globalSaved)) return globalSaved;
  } catch {
    // ignorar entornos con almacenamiento restringido
  }
  return null;
}

function saveStoredHomeCrop(crop: HomeCropKey, companyId?: number | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HOME_CROP_STORAGE_PREFIX, crop);
    if (companyId) {
      window.localStorage.setItem(getCropStorageKey(companyId), crop);
    }
  } catch {
    // ignorar entornos con almacenamiento restringido
  }
}

const HALF_HOUR_OPTIONS: number[] = Array.from({ length: 32 }, (_, idx) => (idx + 1) * 0.5);

function formatHalfHourOption(hours: number): string {
  return Number.isInteger(hours)
    ? `${hours} h`
    : `${hours.toFixed(1).replace(".", ",")} h`;
}

function getLocalTimeGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 6 && hour < 14) return "Buenos días";
  if (hour >= 14 && hour < 21) return "Buenas tardes";
  return "Buenas noches";
}

interface GroupedFarmOption {
  key: string;
  name: string;
  parcelId: number;
  count: number;
  totalHa: number;
}

export default function InicioPage() {
  const router = useRouter();
  const { user, activeCompany } = useAuth();
  const [overview, setOverview] = useState<FarmOverviewResponse | null>(null);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [inlinePendingTxs, setInlinePendingTxs] = useState<Transaction[]>([]);
  const [weather, setWeather] = useState<WeatherForecastResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [updatingApp, setUpdatingApp] = useState(false);
  const [greeting, setGreeting] = useState<string>("Buenos días");

  // Refuerzos desplegables para "Cuéntame.." (cultivo recordado, labor según cultivo, finca y horas)
  const [selectedCrop, setSelectedCrop] = useState<HomeCropKey>("vid");
  const [selectedLabor, setSelectedLabor] = useState<string>("");
  const [selectedFarmKey, setSelectedFarmKey] = useState<string>("");
  const [selectedHours, setSelectedHours] = useState<string>("");
  const [savingDirect, setSavingDirect] = useState(false);

  // Grabación "Cuéntame.." idéntica a Contar
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceBusy, setVoiceBusy] = useState<string | null>(null);
  const [voiceFeedback, setVoiceFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
    confirmed?: boolean;
    noMessage?: boolean;
  } | null>(null);
  const [queryAnswer, setQueryAnswer] = useState<VoiceQueryAnswer | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmationModalData | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceHintsRef = useRef<{
    crop: string | null;
    labor: string | null;
    parcel_id: number | null;
    parcel_name: string | null;
    hours: number | null;
  }>({ crop: null, labor: null, parcel_id: null, parcel_name: null, hours: null });

  const cropLabors = useMemo<CropLaborOption[]>(
    () => CROP_LABORS[selectedCrop] || CROP_LABORS.vid,
    [selectedCrop]
  );

  const selectedCropLabel = useMemo(
    () => HOME_CROPS.find((c) => c.key === selectedCrop)?.label || "Vid",
    [selectedCrop]
  );

  const farmOptions = useMemo<GroupedFarmOption[]>(() => {
    const parcels = overview?.by_parcel ?? [];
    const map = new Map<string, GroupedFarmOption>();
    for (const p of parcels) {
      const cleanName = p.name.trim();
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalHa += p.hectares;
      } else {
        map.set(key, {
          key,
          name: cleanName,
          parcelId: p.parcel_id,
          count: 1,
          totalHa: p.hectares,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [overview?.by_parcel]);

  const selectedFarm = useMemo(
    () => farmOptions.find((f) => f.key === selectedFarmKey) || null,
    [farmOptions, selectedFarmKey]
  );

  useEffect(() => {
    const parsedHours = selectedHours ? Number(selectedHours) : null;
    voiceHintsRef.current = {
      crop: selectedCropLabel,
      labor: selectedLabor || null,
      parcel_id: selectedFarm ? selectedFarm.parcelId : null,
      parcel_name: selectedFarm ? selectedFarm.name : null,
      hours: parsedHours && Number.isFinite(parsedHours) && parsedHours > 0 ? parsedHours : null,
    };
  }, [selectedCropLabel, selectedLabor, selectedFarm, selectedHours]);

  // Recuperar el cultivo elegido en la sesión anterior (o inferirlo si aún no hay preferencia guardada)
  useEffect(() => {
    const stored = readStoredHomeCrop(activeCompany?.id);
    if (stored) {
      setSelectedCrop(stored);
      return;
    }
    const inferred = inferHomeCropFromText(overview?.by_parcel?.[0]?.crop_type);
    if (inferred) {
      setSelectedCrop(inferred);
    }
  }, [activeCompany?.id, overview?.by_parcel]);

  function handleSelectCrop(nextCrop: HomeCropKey) {
    setSelectedCrop(nextCrop);
    saveStoredHomeCrop(nextCrop, activeCompany?.id);
    const allowedLabels = CROP_LABORS[nextCrop].map((item) => item.label);
    if (selectedLabor && !allowedLabels.includes(selectedLabor)) {
      setSelectedLabor("");
    }
  }

  // Limpiar parámetro temporal de recarga forzada en la URL tras actualizar
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.has("_refresh")) {
      params.delete("_refresh");
      const cleanSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, []);

  useEffect(() => {
    setGreeting(getLocalTimeGreeting());
    const id = setInterval(() => setGreeting(getLocalTimeGreeting()), 60_000);
    return () => {
      clearInterval(id);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  async function loadHomeData() {
    setLoading(true);
    setWeatherLoading(true);
    try {
      const [ov, pList] = await Promise.all([api.getOverview(), api.listParcels()]);
      setOverview(ov);
      setParcels(pList);
      const firstParcelId = ov.by_parcel?.[0]?.parcel_id;
      const wPromise =
        firstParcelId !== undefined
          ? api.weatherForParcel(firstParcelId)
          : api.weatherForFarm();
      wPromise
        .then(setWeather)
        .catch(() => setWeather(null))
        .finally(() => setWeatherLoading(false));
    } catch {
      setOverview(null);
      setParcels([]);
      setWeather(null);
      setWeatherLoading(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    setSelectedFarmKey("");
    void loadHomeData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeCompany?.id]);

  async function handleHardRefreshApp() {
    if (updatingApp || typeof window === "undefined") return;
    setUpdatingApp(true);
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      }
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)));
      }
    } catch {
      // Continuar con recarga forzada aunque algún navegador restrinja caches
    }
    const url = new URL(window.location.href);
    url.searchParams.set("_refresh", String(Date.now()));
    window.location.replace(url.toString());
  }

  async function startRecording() {
    setVoiceFeedback(null);
    setQueryAnswer(null);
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

      // Medir nivel sonoro (RMS) durante la grabación para detectar silencio real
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
        // Si el navegador bloquea AudioContext, el backend validará el silencio igualmente
      }

      recorder.onstop = async () => {
        if (rmsInterval) clearInterval(rmsInterval);
        if (audioCtx) {
          audioCtx.close().catch(() => {});
        }
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecordSeconds(0);
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        const isPureSilence = blob.size < 500 || (rmsSamples > 0 && maxRms < 0.004);
        if (isPureSilence) {
          setQueryAnswer(null);
          setVoiceFeedback({
            type: "warning",
            text: "No se ha recibido ningún mensaje.",
            noMessage: true,
          });
          return;
        }
        setVoiceBusy("Escuchando y analizando tu petición...");
        try {
          const ext = mimeType.includes("mp4") ? "m4a" : "webm";
          const res = await api.ingestAudio(blob, `nota_voz.${ext}`, voiceHintsRef.current);
          if (res.intent === "vacio") {
            setQueryAnswer(null);
            setVoiceFeedback({
              type: "warning",
              text: "No se ha recibido ningún mensaje.",
              noMessage: true,
            });
          } else if (res.intent === "consulta" && res.query_answer) {
            setQueryAnswer(res.query_answer);
            setVoiceFeedback(null);
          } else if (res.transactions && res.transactions.length > 0) {
            setQueryAnswer(null);
            setInlinePendingTxs((prev) => {
              const existingIds = new Set(prev.map((t) => t.id));
              const added = res.transactions.filter((t) => !existingIds.has(t.id));
              return [...added, ...prev];
            });
            setVoiceFeedback({ type: res.warning ? "warning" : "success", text: res.summary });
            setConfirmModal({
              id: Date.now(),
              kind: "voice",
              title: "Nota de voz recibida · Confirma debajo",
              message: res.summary,
            });
            api.getOverview().then(setOverview).catch(() => {});
          } else {
            setQueryAnswer(null);
            setVoiceFeedback({
              type: "warning",
              text: "No se ha recibido ningún mensaje.",
              noMessage: true,
            });
          }
        } catch (err) {
          setVoiceFeedback({
            type: "error",
            text: err instanceof Error ? err.message : "No se pudo procesar el audio.",
          });
        } finally {
          setVoiceBusy(null);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setVoiceFeedback({
        type: "warning",
        text: "No se pudo abrir el micrófono (recuerda entrar por https://agro.villartero.com). Puedes subir un archivo de audio o añadirlo en Cuentas.",
      });
    }
  }

  function stopRecording() {
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleAudioFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setVoiceBusy(`Escuchando "${file.name}"...`);
    setVoiceFeedback(null);
    setQueryAnswer(null);
    try {
      const res = await api.ingestAudio(file, file.name, voiceHintsRef.current);
      if (res.intent === "vacio") {
        setQueryAnswer(null);
        setVoiceFeedback({
          type: "warning",
          text: "No se ha recibido ningún mensaje.",
          noMessage: true,
        });
      } else if (res.intent === "consulta" && res.query_answer) {
        setQueryAnswer(res.query_answer);
      } else if (res.transactions && res.transactions.length > 0) {
        setInlinePendingTxs((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const added = res.transactions.filter((t) => !existingIds.has(t.id));
          return [...added, ...prev];
        });
        setVoiceFeedback({ type: res.warning ? "warning" : "success", text: res.summary });
        setConfirmModal({
          id: Date.now(),
          kind: "voice",
          title: "Nota de voz recibida · Confirma debajo",
          message: res.summary,
        });
        api.getOverview().then(setOverview).catch(() => {});
      } else {
        setQueryAnswer(null);
        setVoiceFeedback({
          type: "warning",
          text: "No se ha recibido ningún mensaje.",
          noMessage: true,
        });
      }
    } catch (err) {
      setVoiceFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo procesar el audio.",
      });
    } finally {
      setVoiceBusy(null);
    }
  }

  async function handleDirectSave() {
    if (savingDirect || voiceBusy || recording) return;
    const count =
      (selectedLabor ? 1 : 0) + (selectedFarm ? 1 : 0) + (selectedHours ? 1 : 0);
    if (count < 2) return;

    const parsedHours = selectedHours ? Number(selectedHours) : null;
    const validHours =
      parsedHours && Number.isFinite(parsedHours) && parsedHours > 0 ? parsedHours : null;

    const concept = selectedLabor
      ? selectedFarm
        ? `${selectedLabor} en ${selectedFarm.name}`
        : selectedLabor
      : selectedFarm
      ? `Labor en ${selectedFarm.name}`
      : "Labor agrícola";

    const matchedLaborObj = cropLabors.find((item) => item.label === selectedLabor);
    const category = matchedLaborObj?.category || "mano_de_obra";

    setSavingDirect(true);
    setVoiceFeedback(null);
    try {
      await api.createTransaction({
        tx_date: new Date().toISOString().slice(0, 10),
        concept,
        tx_type: "gasto",
        category,
        amount: 0,
        parcel_id: selectedFarm ? selectedFarm.parcelId : null,
        status: "confirmado",
        source: "manual",
        is_estimated: false,
        labor_hours: validHours,
      });

      const summaryText = validHours
        ? `Guardado en tu explotación y Cuaderno Digital: ${concept} (${formatHalfHourOption(validHours)}).`
        : `Guardado en tu explotación y Cuaderno Digital: ${concept}.`;

      setVoiceFeedback({ type: "success", text: summaryText, confirmed: true });
      setSelectedLabor("");
      setSelectedFarmKey("");
      setSelectedHours("");
      api.getOverview().then(setOverview).catch(() => {});
    } catch (err) {
      setVoiceFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo guardar el registro.",
      });
    } finally {
      setSavingDirect(false);
    }
  }

  async function handleConfirmInline(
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
    setInlinePendingTxs((prev) => prev.filter((t) => t.id !== id));
    setVoiceFeedback({
      type: "success",
      text: "Confirmado y guardado en Cuentas, Cuaderno Digital y Planing.",
      confirmed: true,
    });
    api.getOverview().then(setOverview).catch(() => {});
  }

  async function handleDiscardInline(id: number) {
    await api.deleteTransaction(id);
    setInlinePendingTxs((prev) => prev.filter((t) => t.id !== id));
    api.getOverview().then(setOverview).catch(() => {});
  }

  function handleAskSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q) {
      router.push("/simuladores");
      return;
    }
    router.push(`/simuladores?q=${encodeURIComponent(q)}`);
  }

  const userFirstName = user?.full_name?.trim().split(/\s+/)[0];
  const farmerName = userFirstName || overview?.profile?.farmer_name || "Usuario";
  const totalHa = overview ? overview.summary.superficie_total_ha : 0;
  const firstParcelName = overview?.by_parcel?.[0]?.name;
  const pendingCount = overview?.pending_inbox_count || 0;
  const todayForecast = weather?.daily?.[0];

  const canSeeDecisions = Boolean(activeCompany?.enable_decisions);

  const selectedDropdownCount =
    (selectedLabor ? 1 : 0) + (selectedFarm ? 1 : 0) + (selectedHours ? 1 : 0);
  const hasVoiceHints = selectedDropdownCount > 0;
  const canDirectSave = selectedDropdownCount >= 2;
  const directSaveLabel = [
    selectedLabor || null,
    selectedFarm ? selectedFarm.name : null,
    selectedHours ? formatHalfHourOption(Number(selectedHours)) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Tarjeta principal de inicio */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-sm">
        <div className="px-5 pt-5 pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-extrabold text-[#4A1942]">AgroCopiloto</p>
            <h2 className="text-3xl sm:text-4xl font-black text-stone-950 tracking-tight">
              {greeting}, {farmerName}
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {pendingCount > 0 && (
              <Link
                href="/cuentas?tab=pendientes"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FEF9E7] border-2 border-[#E5C158] text-[#4A1942] font-extrabold text-sm hover:bg-[#F2C94C]/30"
              >
                <Inbox className="w-4 h-4" />
                {pendingCount} sin confirmar
              </Link>
            )}
            <button
              type="button"
              onClick={handleHardRefreshApp}
              disabled={updatingApp}
              aria-label="Actualizar aplicación a la última versión"
              title="Recargar la última versión de AgroCopiloto"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FAF8F5] hover:bg-[#4A1942] hover:text-white border-2 border-[#4A1942]/40 text-[#4A1942] font-extrabold text-xs sm:text-sm cursor-pointer transition-colors disabled:opacity-60 shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${updatingApp ? "animate-spin" : ""}`} />
              <span>{updatingApp ? "Actualizando..." : "Actualizar app"}</span>
            </button>
          </div>
        </div>

        {/* Ilustración limpia de campo / tierra / sol */}
        <div className="w-full h-36 sm:h-44 overflow-hidden">
          <svg
            viewBox="0 0 800 220"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
            aria-hidden="true"
          >
            <rect width="800" height="220" fill="#F4DF8D" />
            <circle cx="715" cy="48" r="28" fill="#FFF7D6" />
            <path d="M0 110 Q220 55 440 95 T800 75 L800 220 L0 220 Z" fill="#9A89B8" />
            <path d="M0 120 Q280 95 520 112 T800 105 L800 220 L0 220 Z" fill="#9E6240" />
            <g fill="#4E8A4F">
              {[45, 130, 215, 300, 385, 470, 555, 640, 725].map((cx) => (
                <circle key={`r1-${cx}`} cx={cx} cy={135} r={16} />
              ))}
              {[70, 165, 260, 355, 450, 545, 640, 735].map((cx) => (
                <circle key={`r2-${cx}`} cx={cx} cy={178} r={22} />
              ))}
              {[35, 145, 255, 365, 475, 585, 695].map((cx) => (
                <circle key={`r3-${cx}`} cx={cx} cy={222} r={26} />
              ))}
            </g>
          </svg>
        </div>

        {/* Resumen climatológico compacto + botón Hablar nota */}
        <div className="p-5 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-6 flex items-center gap-3 text-stone-700 font-bold">
              <Loader2 className="w-6 h-6 animate-spin text-[#4A1942]" />
              Cargando tu explotación...
            </div>
          ) : (
            <>
              {/* Datos climatológicos muy resumidos */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                {weatherLoading ? (
                  <div className="flex items-center gap-2.5 text-stone-600 font-bold text-sm">
                    <Loader2 className="w-5 h-5 animate-spin text-[#4A1942]" />
                    Consultando el tiempo en tu explotación...
                  </div>
                ) : weather ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      <HomeWeatherIcon icon={weather.current.icon} className="w-12 h-12 shrink-0" />
                      <div>
                        <p className="text-xs font-extrabold text-[#4A1942] inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {weather.location_label}
                        </p>
                        <div className="flex items-baseline gap-2.5">
                          <span className="text-3xl sm:text-4xl font-black text-stone-950 tracking-tight">
                            {weather.current.temp_c} °C
                          </span>
                          <span className="text-sm sm:text-base font-extrabold text-stone-700">
                            {weather.current.description}
                          </span>
                        </div>
                        {todayForecast && (
                          <p className="text-xs font-bold text-stone-600">
                            Hoy: {todayForecast.temp_min}° / {todayForecast.temp_max}° ·{" "}
                            {weather.spray_window.label}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold text-stone-700">
                      <span className="inline-flex items-center gap-1 bg-[#FAF8F5] border border-[#DFD6CC] rounded-xl px-2.5 py-1.5">
                        <Wind className="w-4 h-4 text-[#4A1942]" />
                        {weather.current.wind_kmh} km/h
                      </span>
                      <span className="inline-flex items-center gap-1 bg-[#FAF8F5] border border-[#DFD6CC] rounded-xl px-2.5 py-1.5">
                        <Droplets className="w-4 h-4 text-sky-700" />
                        {weather.current.humidity_pct}%
                      </span>
                      <span className="inline-flex items-center gap-1 bg-[#FAF8F5] border border-[#DFD6CC] rounded-xl px-2.5 py-1.5">
                        Lluvia 7d: <strong>{weather.summary_7d.total_rain_mm} mm</strong>
                      </span>
                      <span className="text-sm font-extrabold text-stone-700">
                        {formatNumber(totalHa)} ha
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between w-full">
                    <p className="text-sm font-bold text-stone-600">
                      Previsión climatológica no disponible en este momento.
                    </p>
                    <span className="text-base font-extrabold text-stone-700 shrink-0">
                      {formatNumber(totalHa)} ha
                    </span>
                  </div>
                )}
              </div>

              {/* Botón principal "Cuéntame..." justo debajo del tiempo + desplegables de Cultivo, Labor, Finca y Horas */}
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={recording ? stopRecording : startRecording}
                  disabled={Boolean(voiceBusy) || savingDirect}
                  className={`w-full min-h-[76px] px-5 py-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 shadow-sm cursor-pointer disabled:opacity-60 ${
                    recording
                      ? "bg-[#B91C1C] text-white border-red-900 animate-pulse"
                      : "bg-[#4A1942] hover:bg-[#381132] text-white border-[#4A1942]"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-full bg-[#F2C94C] text-[#381132] flex items-center justify-center shrink-0">
                      {recording ? (
                        <Square className="w-5 h-5 fill-[#381132]" />
                      ) : (
                        <Mic className="w-6 h-6" />
                      )}
                    </div>
                    <div>
                      <p className="text-lg font-extrabold leading-tight">
                        {recording ? "Enviar voz" : "Dime.."}
                      </p>
                      <p className="text-xs font-semibold text-purple-100">
                        {recording
                          ? "Pulsa para terminar y procesar"
                          : `Apunta una labor (${selectedCropLabel}) o pregunta cualquier dato`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold bg-white/15 px-3 py-1 rounded-full shrink-0">
                    {recording ? `${recordSeconds}s · Parar` : "Dictar"}
                  </span>
                </button>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
                  {/* Cultivo (recordado entre sesiones) */}
                  <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-3 flex flex-col justify-between gap-1.5">
                    <label
                      htmlFor="home-voice-crop"
                      className="text-xs font-extrabold uppercase tracking-wide text-[#1E6B43] inline-flex items-center gap-1"
                    >
                      <Sprout className="w-3.5 h-3.5 shrink-0" />
                      Cultivo
                    </label>
                    <select
                      id="home-voice-crop"
                      value={selectedCrop}
                      onChange={(e) => handleSelectCrop(e.target.value as HomeCropKey)}
                      disabled={Boolean(voiceBusy)}
                      className="w-full min-h-[46px] px-2.5 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#1E6B43] focus:outline-none cursor-pointer disabled:opacity-60"
                    >
                      {HOME_CROPS.map((crop) => (
                        <option key={crop.key} value={crop.key}>
                          {crop.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Labores habituales del cultivo elegido (de más a menos frecuentes) */}
                  <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-3 flex flex-col justify-between gap-1.5">
                    <label
                      htmlFor="home-voice-labor"
                      className="text-xs font-extrabold uppercase tracking-wide text-[#4A1942] inline-flex items-center gap-1"
                    >
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      Labor ({selectedCropLabel})
                    </label>
                    <select
                      id="home-voice-labor"
                      value={selectedLabor}
                      onChange={(e) => setSelectedLabor(e.target.value)}
                      disabled={Boolean(voiceBusy)}
                      className="w-full min-h-[46px] px-2.5 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer disabled:opacity-60"
                    >
                      <option value="">Automática</option>
                      {cropLabors.map((labor) => (
                        <option key={labor.label} value={labor.label}>
                          {labor.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Fincas rústicas (agrupadas en una sola entrada) */}
                  <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-3 flex flex-col justify-between gap-1.5">
                    <label
                      htmlFor="home-voice-farm"
                      className="text-xs font-extrabold uppercase tracking-wide text-[#4A1942] inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      Finca
                    </label>
                    <select
                      id="home-voice-farm"
                      value={selectedFarmKey}
                      onChange={(e) => setSelectedFarmKey(e.target.value)}
                      disabled={Boolean(voiceBusy)}
                      className="w-full min-h-[46px] px-2.5 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer disabled:opacity-60"
                    >
                      <option value="">Todas / auto</option>
                      {farmOptions.map((farm) => (
                        <option key={farm.key} value={farm.key}>
                          {farm.count > 1
                            ? `${farm.name} (${farm.count} parc. · ${formatNumber(farm.totalHa, 2)} ha)`
                            : `${farm.name} (${formatNumber(farm.totalHa, 2)} ha)`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Duración de la labor en tramos de media hora */}
                  <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-3 flex flex-col justify-between gap-1.5">
                    <label
                      htmlFor="home-voice-hours"
                      className="text-xs font-extrabold uppercase tracking-wide text-[#4A1942] inline-flex items-center gap-1"
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      Horas
                    </label>
                    <select
                      id="home-voice-hours"
                      value={selectedHours}
                      onChange={(e) => setSelectedHours(e.target.value)}
                      disabled={Boolean(voiceBusy)}
                      className="w-full min-h-[46px] px-2.5 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer disabled:opacity-60"
                    >
                      <option value="">Auto</option>
                      {HALF_HOUR_OPTIONS.map((h) => (
                        <option key={h} value={String(h)}>
                          {formatHalfHourOption(h)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {canDirectSave && (
                  <button
                    type="button"
                    onClick={handleDirectSave}
                    disabled={savingDirect || Boolean(voiceBusy) || recording}
                    className="w-full min-h-[56px] px-5 py-3 rounded-2xl bg-[#1E6B43] hover:bg-[#165334] text-white border-2 border-[#14472D] font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {savingDirect ? (
                      <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                    ) : (
                      <Check className="w-5 h-5 shrink-0" />
                    )}
                    <span>
                      {savingDirect
                        ? "Guardando registro..."
                        : `Guardar registro directamente (${directSaveLabel})`}
                    </span>
                  </button>
                )}

                {hasVoiceHints && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#FEF9E7] border border-[#E5C158] text-xs font-bold text-stone-800">
                    <span>
                      Refuerzo activo:{" "}
                      <strong className="text-[#4A1942]">{directSaveLabel}</strong>{" "}
                      {canDirectSave
                        ? "(puedes guardarlo directamente o dictar más detalles)."
                        : "(prevalecerá si el audio no se entiende bien)."}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLabor("");
                        setSelectedFarmKey("");
                        setSelectedHours("");
                      }}
                      className="font-black text-[#4A1942] hover:underline cursor-pointer shrink-0"
                    >
                      Limpiar
                    </button>
                  </div>
                )}

                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleAudioFileUpload}
                />

                {voiceBusy && (
                  <div className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-3.5 flex items-center gap-2.5 text-sm font-extrabold text-[#4A1942]">
                    <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                    <span>{voiceBusy}</span>
                  </div>
                )}

                {queryAnswer && (
                  <VoiceQueryAnswerCard
                    answer={queryAnswer}
                    onClose={() => setQueryAnswer(null)}
                  />
                )}

                {voiceFeedback && (
                  <div
                    className={`rounded-2xl p-3.5 border-2 text-sm font-bold flex flex-wrap items-center justify-between gap-2 ${
                      voiceFeedback.type === "success"
                        ? "bg-emerald-50 border-[#1E6B43] text-emerald-950"
                        : voiceFeedback.type === "warning"
                        ? "bg-[#FEF9E7] border-[#E5C158] text-stone-950"
                        : "bg-red-50 border-red-400 text-[#B91C1C]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {voiceFeedback.type === "success" ? (
                        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#1E6B43]" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 shrink-0" />
                      )}
                      {voiceFeedback.text}
                    </span>
                    {voiceFeedback.type !== "error" && !voiceFeedback.noMessage && (
                      voiceFeedback.confirmed ? (
                        <Link
                          href="/cuaderno"
                          className="text-xs font-black text-[#1E6B43] underline shrink-0"
                        >
                          Ver en Cuaderno →
                        </Link>
                      ) : (
                        <Link
                          href="/cuentas?tab=pendientes"
                          className="text-xs font-black text-[#4A1942] underline shrink-0"
                        >
                          Ver pendientes en Cuentas →
                        </Link>
                      )
                    )}
                  </div>
                )}

                {/* Confirmación directa inline en Inicio tras dictar con «Dime..» */}
                {inlinePendingTxs.length > 0 && (
                  <div className="space-y-3 pt-1">
                    {inlinePendingTxs.map((tx) => (
                      <QuickConfirmCard
                        key={tx.id}
                        tx={tx}
                        parcels={parcels}
                        onConfirm={handleConfirmInline}
                        onDiscard={handleDiscardInline}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Barra siempre accesible de pregunta en lenguaje natural (solo si Decisiones está habilitada) */}
      {canSeeDecisions && (
        <section className="space-y-2.5">
          <form
            onSubmit={handleAskSubmit}
            className="bg-[#4A1942] rounded-full p-2 pl-5 flex items-center gap-2 shadow-lg border-2 border-[#381132]"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="¿Qué estás pensando hacer?"
              className="flex-1 bg-transparent text-white placeholder:text-purple-200 text-base sm:text-lg font-semibold focus:outline-none min-w-0"
            />
            {question.trim() ? (
              <button
                type="submit"
                className="w-12 h-12 rounded-full bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Preguntar decisión"
              >
                <Send className="w-5 h-5" />
              </button>
            ) : (
              <Link
                href="/cuentas?tab=nuevo"
                className="w-12 h-12 rounded-full bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] flex items-center justify-center shrink-0"
                aria-label="Añadir gasto o factura en Cuentas"
                title="Añadir ingreso, gasto o foto en Cuentas"
              >
                <Mic className="w-6 h-6" />
              </Link>
            )}
          </form>

          <div className="flex flex-wrap gap-2 justify-center">
            {[
              firstParcelName
                ? `Quiero preparar ${firstParcelName} para recolectarla a máquina. ¿Me compensa?`
                : "Quiero mecanizar la recolección en 4 hectáreas. ¿Me compensa?",
              "¿Me compensa comprar tractor de 65.000 € o seguir alquilando?",
              "¿Merece la pena modernizar el riego con subvención del 40%?",
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => router.push(`/simuladores?q=${encodeURIComponent(prompt)}`)}
                className="text-xs sm:text-sm font-bold px-3.5 py-2 rounded-full bg-white hover:bg-[#FEF9E7] text-stone-800 border border-[#DFD6CC] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#4A1942] shrink-0" />
                {prompt}
              </button>
            ))}
          </div>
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
