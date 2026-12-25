"use client";

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  FileText,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
} from "lucide-react";

export interface HelpSectionInfo {
  key: string;
  title: string;
  script: string;
}

const HELP_BY_ROUTE: Record<string, HelpSectionInfo> = {
  "/": {
    key: "inicio",
    title: "Inicio",
    script:
      "Bienvenido a la pantalla de Inicio de AgroCopiloto. Aquí ves de un vistazo el tiempo actual en tu explotación, el semáforo para saber si es buen momento para sulfatar y las hectáreas totales. En el centro tienes el botón Cuéntame, acompañado de los desplegables de labor, finca y horas en tramos de media hora: selecciónalos antes de dictar para asegurar que el apunte se guarda exactamente en la labor y la finca correctas, o si eliges al menos dos desplegables, pulsa el botón verde para guardar el registro directamente sin confirmación. Debajo tienes accesos rápidos a todas las secciones y la barra inferior para preguntar cualquier duda sobre tu explotación.",
  },
  "/buzon": {
    key: "buzon",
    title: "Contar",
    script:
      "En la sección Contar puedes apuntar cualquier gasto, cobro o parte de trabajo como te resulte más cómodo: escribiendo una frase sencilla, dictando una nota de voz, haciendo una foto a una factura o ticket en PDF, o subiendo una hoja de Excel o CSV. AgroCopiloto lee los datos automáticamente y te los muestra como pendientes para que siempre los revises y confirmes antes de sumarlos a tus cuentas. También puedes consultar y corregir aquí tus últimos apuntes confirmados.",
  },
  "/radiografia": {
    key: "radiografia",
    title: "Tu explotación",
    script:
      "En Tu explotación ves cuánto dinero limpio te deja cada finca y el total de ingresos y gastos de la campaña. Puedes importar tus recintos tocando directamente sobre el mapa satélite del SIGPAC o buscándolos por polígono y parcela, y agrupar bajo un mismo nombre varias parcelas que trabajes juntas. También tienes la previsión del tiempo a siete días, el histórico de precipitaciones por año en cada finca, tu gráfica de horas de trabajo mes a mes, el reparto de gastos y los botones para exportar o borrar tus datos.",
  },
  "/cuaderno": {
    key: "cuaderno",
    title: "Cuaderno de explotación",
    script:
      "En el Cuaderno puedes llevar al día todas las labores del campo: tratamientos fitosanitarios, abonado, riegos, cosechas y podas. Puedes rellenar cada parte dictando por voz, haciendo una foto a la etiqueta del envase o con el formulario rápido, y si indicas el coste se apunta automáticamente en tus cuentas económicas. La aplicación controla los plazos de seguridad activos antes de recolectar, calcula el balance de nitrógeno, fósforo, potasio y agua por parcela, vigila la caducidad de carnés ROPO y revisiones ITEAF, y te permite imprimir en PDF o exportar a Excel y JSON.",
  },
  "/planing": {
    key: "planing",
    title: "Planing mensual",
    script:
      "En Planing mensual puedes organizar de enero a diciembre todas las labores, tratamientos fitosanitarios, abonados, riegos y cosechas, tanto para una finca concreta como para la totalidad de tu explotación. Puedes ver los doce meses de un vistazo o entrar al detalle de un mes, añadir tareas indicando horas estimadas y producto, marcarlas como hechas con un toque, pedir sugerencias automáticas según tus cultivos e imprimir el calendario en papel o PDF.",
  },
  "/estudios": {
    key: "estudios",
    title: "Estudio de cultivos",
    script:
      "En Estudio de cultivos puedes analizar qué cultivos encajan mejor y resultan más rentables en cualquiera de tus parcelas. Al elegir una finca, AgroCopiloto consulta automáticamente su clima histórico real y el tipo de suelo, te hace unas pocas preguntas prácticas sobre heladas, encharcamientos o agua disponible, y te presenta un ranking de cultivos recomendados con la inversión necesaria, los años para recuperarla, las horas de trabajo y un informe claro que puedes guardar o imprimir.",
  },
  "/simuladores": {
    key: "simuladores",
    title: "Tus decisiones",
    script:
      "En Tus decisiones puedes simular con tus propios números cuatro grandes decisiones del campo antes de comprometer dinero: mecanizar la recolección frente a cuadrilla, comprar maquinaria frente a alquilar, instalar o modernizar el riego con subvención, o cambiar y ampliar cultivo. Puedes escribir tu duda arriba con tus palabras o elegir directamente el simulador, ajustar las cifras y ver una comparación honesta con pros, riesgos y alternativas más conservadoras.",
  },
  "/precios": {
    key: "precios",
    title: "Precios agrarios",
    script:
      "En Precios agrarios puedes consultar la evolución histórica de los precios oficiales en origen de los principales productos agrícolas españoles, obtenidos de la Comisión Europea y Eurostat, como aceite de oliva, vino, trigo, cebada, maíz, almendra o pistacho. Puedes elegir el rango de años, comparar el precio actual frente a la media histórica y leer un resumen claro sobre la tendencia del mercado para ayudarte a decidir cuándo vender.",
  },
  "/admin": {
    key: "admin",
    title: "Administración",
    script:
      "En el panel de Administración puedes dar de alta, editar o eliminar empresas agrícolas y usuarios, asignar permisos de administrador o usuario normal, y cambiar rápidamente de empresa activa desde la barra superior para consultar o gestionar cada explotación por separado con sus datos completamente aislados.",
  },
};

export function getHelpSectionForPath(pathname: string): HelpSectionInfo {
  if (HELP_BY_ROUTE[pathname]) {
    return HELP_BY_ROUTE[pathname];
  }
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (HELP_BY_ROUTE[clean]) {
    return HELP_BY_ROUTE[clean];
  }
  return HELP_BY_ROUTE["/"];
}

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export interface SectionAudioHelpHandle {
  playNow: () => void;
  stop: () => void;
}

interface SectionAudioHelpProps {
  pathname: string;
  open: boolean;
  onClose: () => void;
  onPlayingChange?: (playing: boolean) => void;
}

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");

export const SectionAudioHelpBar = forwardRef<SectionAudioHelpHandle, SectionAudioHelpProps>(
  function SectionAudioHelpBar({ pathname, open, onClose, onPlayingChange }, ref) {
  const section = getHelpSectionForPath(pathname);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [usingSpeechFallback, setUsingSpeechFallback] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<1 | 1.25>(1);
  const [showText, setShowText] = useState(false);

  function stopBrowserSpeech() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function stopAllAudio() {
    stopBrowserSpeech();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlaying(false);
    setLoading(false);
    setUsingSpeechFallback(false);
    setCurrentTime(0);
  }

  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);

  // Al cambiar de sección o cerrar el panel, detener cualquier audio en curso
  useEffect(() => {
    stopAllAudio();
    setDuration(0);
    setShowText(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section.key]);

  useEffect(() => {
    return () => {
      stopAllAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startSpeechFallback() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setPlaying(false);
      setLoading(false);
      setShowText(true);
      return;
    }
    stopBrowserSpeech();
    const utter = new SpeechSynthesisUtterance(section.script);
    utter.lang = "es-ES";
    utter.rate = speed;
    const voices = window.speechSynthesis.getVoices();
    const esVoice =
      voices.find((v) => v.lang.toLowerCase() === "es-es") ||
      voices.find((v) => v.lang.toLowerCase().startsWith("es"));
    if (esVoice) utter.voice = esVoice;
    utter.onstart = () => {
      setLoading(false);
      setPlaying(true);
    };
    utter.onend = () => {
      setPlaying(false);
      setUsingSpeechFallback(false);
    };
    utter.onerror = () => {
      setPlaying(false);
      setLoading(false);
      setShowText(true);
    };
    setUsingSpeechFallback(true);
    setLoading(false);
    setPlaying(true);
    window.speechSynthesis.speak(utter);
  }

  function startAudioPlayback(fromStart = false) {
    stopBrowserSpeech();
    setUsingSpeechFallback(false);
    const el = audioRef.current;
    if (!el) {
      startSpeechFallback();
      return;
    }
    const targetSrc = `${API_BASE}/api/help/audio/${section.key}`;
    if (!el.src || !el.src.endsWith(`/api/help/audio/${section.key}`)) {
      el.src = targetSrc;
      setDuration(0);
      setCurrentTime(0);
    }
    if (fromStart) {
      el.currentTime = 0;
      setCurrentTime(0);
    }
    el.playbackRate = speed;
    setLoading(true);
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err: unknown) => {
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError") {
          setLoading(false);
          setPlaying(false);
          return;
        }
        startSpeechFallback();
      });
    }
  }

  useImperativeHandle(ref, () => ({
    playNow: () => startAudioPlayback(true),
    stop: () => stopAllAudio(),
  }));

  // Si se cierra desde fuera, detener cualquier audio en curso
  useEffect(() => {
    if (!open) {
      stopAllAudio();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleTogglePlay() {
    if (usingSpeechFallback) {
      if (playing) {
        stopAllAudio();
      } else {
        startSpeechFallback();
      }
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      startAudioPlayback(false);
    }
  }

  function handleRestart() {
    if (usingSpeechFallback) {
      startSpeechFallback();
      return;
    }
    startAudioPlayback(true);
  }

  function handleToggleSpeed() {
    const nextSpeed: 1 | 1.25 = speed === 1 ? 1.25 : 1;
    setSpeed(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const val = Number(e.target.value);
    if (audioRef.current && Number.isFinite(val)) {
      audioRef.current.currentTime = val;
      setCurrentTime(val);
    }
  }

  function handleClose() {
    stopAllAudio();
    onClose();
  }

  return (
    <>
      <audio
        ref={audioRef}
        preload="none"
        onPlaying={() => {
          setLoading(false);
          setPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTime(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onError={() => {
          if (open) {
            startSpeechFallback();
          }
        }}
      />

      {open && (
        <div className="bg-[#FEF9E7] border-b-2 border-[#E5C158] shadow-sm no-print">
          <div className="max-w-5xl mx-auto px-4 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={loading}
                  aria-label={playing ? "Pausar audio de ayuda" : "Reproducir audio de ayuda"}
                  className="w-10 h-10 rounded-full bg-[#4A1942] hover:bg-[#381132] text-[#F2C94C] flex items-center justify-center shrink-0 cursor-pointer shadow-sm disabled:opacity-70"
                >
                  {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : playing ? (
                    usingSpeechFallback ? (
                      <Square className="w-4 h-4 fill-[#F2C94C]" />
                    ) : (
                      <Pause className="w-5 h-5" />
                    )
                  ) : (
                    <Play className="w-5 h-5 ml-0.5 fill-[#F2C94C]" />
                  )}
                </button>

                <div className="min-w-0">
                  <p className="text-sm font-black text-[#381132] flex items-center gap-1.5 truncate">
                    <Volume2 className="w-4 h-4 text-[#4A1942] shrink-0" />
                    Ayuda por audio · {section.title}
                  </p>
                  <p className="text-xs font-bold text-stone-700">
                    {loading
                      ? "Preparando explicación en voz..."
                      : playing
                      ? usingSpeechFallback
                        ? "Reproduciendo explicación (voz del dispositivo)"
                        : "Reproduciendo explicación de esta pantalla"
                      : "Pulsa reproducir para escuchar qué puedes hacer aquí"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="min-h-[34px] px-2.5 rounded-xl bg-white hover:bg-[#F3EFEA] border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                  title="Volver a empezar"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Repetir
                </button>
                {!usingSpeechFallback && (
                  <button
                    type="button"
                    onClick={handleToggleSpeed}
                    className="min-h-[34px] px-2.5 rounded-xl bg-white hover:bg-[#F3EFEA] border border-[#DFD6CC] text-[#4A1942] text-xs font-black cursor-pointer"
                    title="Cambiar velocidad de voz"
                  >
                    {speed === 1 ? "1x" : "1,25x"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowText((v) => !v)}
                  className={`min-h-[34px] px-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                    showText
                      ? "bg-[#4A1942] text-white border-[#4A1942]"
                      : "bg-white hover:bg-[#F3EFEA] text-stone-800 border-[#DFD6CC]"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  {showText ? "Ocultar texto" : "Ver texto"}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Cerrar ayuda por audio"
                  className="w-8 h-8 rounded-xl bg-white hover:bg-red-50 border border-[#DFD6CC] text-stone-700 hover:text-[#B91C1C] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!usingSpeechFallback && duration > 0 && (
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-black text-[#4A1942] tabular-nums w-9">
                  {formatSec(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={0.1}
                  value={Math.min(currentTime, duration)}
                  onChange={handleSeek}
                  aria-label="Progreso del audio de ayuda"
                  className="flex-1 accent-[#4A1942] cursor-pointer h-1.5"
                />
                <span className="text-[11px] font-bold text-stone-600 tabular-nums w-9 text-right">
                  {formatSec(duration)}
                </span>
              </div>
            )}

            {showText && (
              <p className="bg-white/90 border border-[#E5C158] rounded-2xl p-3 text-xs sm:text-sm font-semibold text-stone-800 leading-relaxed">
                {section.script}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
});
