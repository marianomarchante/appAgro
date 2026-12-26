"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  ExternalLink,
  FlaskConical,
  Inbox,
  Leaf,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Scissors,
  Sparkles,
  Sprout,
  Tractor,
  Trash2,
  Wheat,
  Wrench,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import { formatEuro, formatNumber } from "@/lib/format";
import type {
  Parcel,
  PlannedTask,
  PlannedTaskKind,
  PlanningOverviewResponse,
} from "@/types/agro";

const MONTHS_ES = [
  { num: 1, short: "Ene", full: "Enero" },
  { num: 2, short: "Feb", full: "Febrero" },
  { num: 3, short: "Mar", full: "Marzo" },
  { num: 4, short: "Abr", full: "Abril" },
  { num: 5, short: "May", full: "Mayo" },
  { num: 6, short: "Jun", full: "Junio" },
  { num: 7, short: "Jul", full: "Julio" },
  { num: 8, short: "Ago", full: "Agosto" },
  { num: 9, short: "Sep", full: "Septiembre" },
  { num: 10, short: "Oct", full: "Octubre" },
  { num: 11, short: "Nov", full: "Noviembre" },
  { num: 12, short: "Dic", full: "Diciembre" },
];

const WEEKDAYS_SHORT_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const WEEKDAYS_FULL_ES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];

const HALF_HOUR_OPTIONS: number[] = Array.from({ length: 32 }, (_, idx) => (idx + 1) * 0.5);

function formatHalfHour(hours: number): string {
  return Number.isInteger(hours)
    ? `${hours} h`
    : `${hours.toFixed(1).replace(".", ",")} h`;
}

type LaborColorKey =
  | "arado"
  | "poda"
  | "tratamiento"
  | "abonado"
  | "riego"
  | "cosecha"
  | "siembra"
  | "labor";

interface LaborColorMeta {
  key: LaborColorKey;
  label: string;
  chipCls: string;
  barCls: string;
  dotCls: string;
  badgeCls: string;
  icon: React.ComponentType<{ className?: string }>;
}

const LABOR_COLOR_PALETTE: Record<LaborColorKey, LaborColorMeta> = {
  arado: {
    key: "arado",
    label: "Arado / Laboreo",
    chipCls: "bg-amber-100 text-amber-950 border-amber-400",
    barCls: "bg-amber-700",
    dotCls: "bg-amber-700",
    badgeCls: "bg-amber-100 text-amber-950 border-amber-400",
    icon: Tractor,
  },
  poda: {
    key: "poda",
    label: "Poda / Restos",
    chipCls: "bg-purple-100 text-[#4A1942] border-purple-400",
    barCls: "bg-[#4A1942]",
    dotCls: "bg-[#4A1942]",
    badgeCls: "bg-purple-100 text-[#4A1942] border-purple-400",
    icon: Scissors,
  },
  tratamiento: {
    key: "tratamiento",
    label: "Tratamiento",
    chipCls: "bg-rose-100 text-rose-950 border-rose-400",
    barCls: "bg-rose-600",
    dotCls: "bg-rose-600",
    badgeCls: "bg-rose-100 text-rose-950 border-rose-400",
    icon: FlaskConical,
  },
  abonado: {
    key: "abonado",
    label: "Abonado",
    chipCls: "bg-emerald-100 text-[#1E6B43] border-emerald-400",
    barCls: "bg-[#1E6B43]",
    dotCls: "bg-[#1E6B43]",
    badgeCls: "bg-emerald-100 text-[#1E6B43] border-emerald-400",
    icon: Leaf,
  },
  riego: {
    key: "riego",
    label: "Riego",
    chipCls: "bg-sky-100 text-sky-950 border-sky-400",
    barCls: "bg-sky-600",
    dotCls: "bg-sky-600",
    badgeCls: "bg-sky-100 text-sky-950 border-sky-400",
    icon: Droplets,
  },
  cosecha: {
    key: "cosecha",
    label: "Cosecha",
    chipCls: "bg-orange-100 text-orange-950 border-orange-400",
    barCls: "bg-orange-500",
    dotCls: "bg-orange-500",
    badgeCls: "bg-orange-100 text-orange-950 border-orange-400",
    icon: Wheat,
  },
  siembra: {
    key: "siembra",
    label: "Siembra / Injerto",
    chipCls: "bg-teal-100 text-teal-950 border-teal-400",
    barCls: "bg-teal-600",
    dotCls: "bg-teal-600",
    badgeCls: "bg-teal-100 text-teal-950 border-teal-400",
    icon: Sprout,
  },
  labor: {
    key: "labor",
    label: "Otra labor",
    chipCls: "bg-indigo-100 text-indigo-950 border-indigo-400",
    barCls: "bg-indigo-600",
    dotCls: "bg-indigo-600",
    badgeCls: "bg-indigo-100 text-indigo-950 border-indigo-400",
    icon: Wrench,
  },
};

const LEGEND_ORDER: LaborColorKey[] = [
  "arado",
  "poda",
  "tratamiento",
  "abonado",
  "riego",
  "cosecha",
  "siembra",
  "labor",
];

function getTaskColorMeta(task: PlannedTask): LaborColorMeta {
  if (task.task_kind === "tratamiento") return LABOR_COLOR_PALETTE.tratamiento;
  if (task.task_kind === "abonado") return LABOR_COLOR_PALETTE.abonado;
  if (task.task_kind === "riego") return LABOR_COLOR_PALETTE.riego;
  if (task.task_kind === "cosecha") return LABOR_COLOR_PALETTE.cosecha;

  const norm = `${task.title || ""} ${task.product_or_detail || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    norm.includes("arad") ||
    norm.includes("arand") ||
    norm.includes("laboreo") ||
    norm.includes("cultivador") ||
    norm.includes("chisel") ||
    norm.includes("vertedera") ||
    norm.includes("rulado") ||
    norm.includes("empac") ||
    norm.includes("suelo")
  ) {
    return LABOR_COLOR_PALETTE.arado;
  }
  if (
    norm.includes("poda") ||
    norm.includes("sarment") ||
    norm.includes("ramon") ||
    norm.includes("restos") ||
    norm.includes("desbrote") ||
    norm.includes("desvaret") ||
    norm.includes("chupon") ||
    norm.includes("rebrot") ||
    norm.includes("atado") ||
    norm.includes("emparrad")
  ) {
    return LABOR_COLOR_PALETTE.poda;
  }
  if (
    norm.includes("siembr") ||
    norm.includes("sementer") ||
    norm.includes("plantac") ||
    norm.includes("injert") ||
    norm.includes("marras") ||
    norm.includes("reposic")
  ) {
    return LABOR_COLOR_PALETTE.siembra;
  }
  return LABOR_COLOR_PALETTE.labor;
}

const QUICK_TASK_PRESETS: Array<{ label: string; kind: PlannedTaskKind }> = [
  { label: "Arado", kind: "labor" },
  { label: "Tratamiento", kind: "tratamiento" },
  { label: "Poda", kind: "labor" },
  { label: "Recogida de restos de poda", kind: "labor" },
  { label: "Sarmentar", kind: "labor" },
  { label: "Recolectar", kind: "cosecha" },
  { label: "Abonado", kind: "abonado" },
  { label: "Riego", kind: "riego" },
];

interface GroupedFarm {
  key: string;
  name: string;
  parcelId: number;
  count: number;
  totalHa: number;
  crops: string[];
}

export default function PlaningMensualPage() {
  const { user, activeCompany } = useAuth();
  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;
  const currentDay = today.getDate();

  const [campaignYear, setCampaignYear] = useState<number>(currentYear);
  const [activeMonth, setActiveMonth] = useState<number>(currentMonth);
  const [selectedFarmKey, setSelectedFarmKey] = useState<string>("todas"); // "todas" | "__global__" | farm.key
  const [includeGlobalInFarm, setIncludeGlobalInFarm] = useState<boolean>(true);
  const [filterKind, setFilterKind] = useState<string>("todos");
  const [sourceFilter, setSourceFilter] = useState<string>("todos");

  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [planning, setPlanning] = useState<PlanningOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState<boolean>(false);

  // Modal de detalle de un día (o tareas sin día concreto del mes: "undated")
  const [selectedDayModal, setSelectedDayModal] = useState<number | "undated" | null>(null);

  // Gesto táctil de desplazamiento izquierda/derecha para cambiar de mes
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeAxisRef = useRef<"x" | "y" | null>(null);
  const [swipeOffsetX, setSwipeOffsetX] = useState<number>(0);

  // Modal crear / editar tarea planificada
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<PlannedTask | null>(null);
  const [formMonth, setFormMonth] = useState<number>(currentMonth);
  const [formDay, setFormDay] = useState<string>("");
  const [formKind, setFormKind] = useState<PlannedTaskKind>("labor");
  const [formTitle, setFormTitle] = useState<string>("");
  const [formFarmKey, setFormFarmKey] = useState<string>("todas");
  const [formHours, setFormHours] = useState<string>("");
  const [formDetail, setFormDetail] = useState<string>("");
  const [formNotes, setFormNotes] = useState<string>("");
  const [savingTask, setSavingTask] = useState<boolean>(false);

  const groupedFarms = useMemo<GroupedFarm[]>(() => {
    const map = new Map<string, GroupedFarm>();
    for (const p of parcels) {
      const cleanName = p.name.trim();
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalHa += p.hectares;
        if (!existing.crops.includes(p.crop_type)) existing.crops.push(p.crop_type);
      } else {
        map.set(key, {
          key,
          name: cleanName,
          parcelId: p.id,
          count: 1,
          totalHa: p.hectares,
          crops: [p.crop_type],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [parcels]);

  const selectedFarm = useMemo(
    () => groupedFarms.find((f) => f.key === selectedFarmKey) || null,
    [groupedFarms, selectedFarmKey]
  );

  async function loadData(opts?: {
    year?: number;
    farmKey?: string;
    includeGlobal?: boolean;
    kind?: string;
    srcFilter?: string;
  }) {
    setLoading(true);
    setError(null);
    const yr = opts?.year ?? campaignYear;
    const fk = opts?.farmKey ?? selectedFarmKey;
    const incG = opts?.includeGlobal ?? includeGlobalInFarm;
    const kd = opts?.kind ?? filterKind;
    const sf = opts?.srcFilter ?? sourceFilter;

    try {
      const farmObj = groupedFarms.find((f) => f.key === fk);
      const parcelGroupParam =
        fk === "todas" ? undefined : fk === "__global__" ? "__global__" : farmObj?.name ?? fk;

      const [pList, plData] = await Promise.all([
        api.listParcels(),
        api.planningOverview({
          year: yr,
          parcel_group: parcelGroupParam,
          include_global: incG,
          task_kind: kd,
          source_filter: sf,
        }),
      ]);
      setParcels(pList);
      setPlanning(plData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el planing mensual.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    setSelectedFarmKey("todas");
    setNotice(null);
    void loadData({ farmKey: "todas" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, activeCompany?.id]);

  useEffect(() => {
    if (!user) return;
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignYear, selectedFarmKey, includeGlobalInFarm, filterKind, sourceFilter]);

  const goToPrevMonth = useCallback(() => {
    setSelectedDayModal(null);
    if (activeMonth === 1) {
      setCampaignYear((y) => Math.max(2020, y - 1));
      setActiveMonth(12);
    } else {
      setActiveMonth((m) => m - 1);
    }
  }, [activeMonth]);

  const goToNextMonth = useCallback(() => {
    setSelectedDayModal(null);
    if (activeMonth === 12) {
      setCampaignYear((y) => Math.min(2040, y + 1));
      setActiveMonth(1);
    } else {
      setActiveMonth((m) => m + 1);
    }
  }, [activeMonth]);

  const goToToday = useCallback(() => {
    setSelectedDayModal(null);
    setCampaignYear(currentYear);
    setActiveMonth(currentMonth);
  }, [currentMonth, currentYear]);

  // Atajos de teclado (Escape cierra modales; flechas cambian de mes cuando no hay modal abierto)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (modalOpen && !savingTask) {
          setModalOpen(false);
        } else if (selectedDayModal !== null) {
          setSelectedDayModal(null);
        }
        return;
      }
      if (modalOpen || selectedDayModal !== null) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") goToPrevMonth();
      if (e.key === "ArrowRight") goToNextMonth();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToNextMonth, goToPrevMonth, modalOpen, savingTask, selectedDayModal]);

  // Gestos táctiles (deslizar con el dedo izquierda / derecha para cambiar de mes)
  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (e.touches.length !== 1) return;
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    swipeAxisRef.current = null;
    setSwipeOffsetX(0);
  }

  function handleTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (!touchStartRef.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStartRef.current.x;
    const dy = e.touches[0].clientY - touchStartRef.current.y;

    if (!swipeAxisRef.current) {
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
        swipeAxisRef.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      }
    }
    if (swipeAxisRef.current === "x") {
      setSwipeOffsetX(Math.max(-90, Math.min(90, dx * 0.65)));
    }
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (!touchStartRef.current) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartRef.current.x;
    const dx = endX - touchStartRef.current.x;
    const wasHorizontal = swipeAxisRef.current === "x";

    touchStartRef.current = null;
    swipeAxisRef.current = null;
    setSwipeOffsetX(0);

    if (wasHorizontal && Math.abs(dx) >= 48) {
      if (dx < 0) {
        goToNextMonth();
      } else {
        goToPrevMonth();
      }
    }
  }

  function openNewTaskModal(monthOverride?: number, dayOverride?: number | null) {
    setEditingTask(null);
    setFormMonth(monthOverride ?? activeMonth);
    setFormDay(dayOverride ? String(dayOverride) : "");
    setFormKind(filterKind !== "todos" ? (filterKind as PlannedTaskKind) : "labor");
    setFormTitle("");
    setFormFarmKey(
      selectedFarmKey === "todas" || selectedFarmKey === "__global__" ? "todas" : selectedFarmKey
    );
    setFormHours("");
    setFormDetail("");
    setFormNotes("");
    setModalOpen(true);
  }

  function openEditTaskModal(task: PlannedTask) {
    setEditingTask(task);
    setFormMonth(task.month);
    setFormDay(task.planned_day ? String(task.planned_day) : "");
    setFormKind(task.task_kind);
    setFormTitle(task.title);
    setFormFarmKey(task.parcel_group_name ? task.parcel_group_name.trim().toLowerCase() : "todas");
    setFormHours(task.estimated_hours ? String(task.estimated_hours) : "");
    setFormDetail(task.product_or_detail || "");
    setFormNotes(task.notes || "");
    setModalOpen(true);
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSavingTask(true);
    setError(null);
    setNotice(null);

    const dayVal = formDay.trim() ? Number(formDay) : null;
    const validDay = dayVal && Number.isInteger(dayVal) && dayVal >= 1 && dayVal <= 31 ? dayVal : null;
    const hoursVal = formHours ? Number(formHours) : null;
    const validHours = hoursVal && Number.isFinite(hoursVal) && hoursVal > 0 ? hoursVal : null;
    const chosenFarm = groupedFarms.find((f) => f.key === formFarmKey) || null;

    try {
      if (editingTask) {
        await api.planningUpdate(editingTask.id, {
          campaign_year: campaignYear,
          month: formMonth,
          planned_day: validDay,
          task_kind: formKind,
          title: formTitle.trim(),
          parcel_id: chosenFarm ? chosenFarm.parcelId : null,
          parcel_group_name: chosenFarm ? chosenFarm.name : null,
          clear_parcel: !chosenFarm,
          estimated_hours: validHours,
          product_or_detail: formDetail.trim() || null,
          notes: formNotes.trim() || null,
        });
        setNotice(`Actualizado: «${formTitle.trim()}» en ${MONTHS_ES[formMonth - 1].full}.`);
      } else {
        await api.planningCreate({
          campaign_year: campaignYear,
          month: formMonth,
          planned_day: validDay,
          task_kind: formKind,
          title: formTitle.trim(),
          parcel_id: chosenFarm ? chosenFarm.parcelId : null,
          parcel_group_name: chosenFarm ? chosenFarm.name : null,
          estimated_hours: validHours,
          product_or_detail: formDetail.trim() || null,
          notes: formNotes.trim() || null,
        });
        setNotice(`Añadido al planing: «${formTitle.trim()}» en ${MONTHS_ES[formMonth - 1].full}.`);
      }
      setModalOpen(false);
      setActiveMonth(formMonth);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar en el planing.");
    } finally {
      setSavingTask(false);
    }
  }

  async function handleToggleDone(task: PlannedTask) {
    const nextStatus = task.status === "hecha" ? "pendiente" : "hecha";
    try {
      await api.planningUpdate(task.id, { status: nextStatus });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo actualizar el estado.");
    }
  }

  async function handleDeleteTask(task: PlannedTask) {
    if (!window.confirm(`¿Eliminar «${task.title}» del planing?`)) return;
    try {
      await api.planningDelete(task.id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar la tarea.");
    }
  }

  async function handleGenerateSuggestions() {
    setSuggesting(true);
    setError(null);
    setNotice(null);
    try {
      const targetName = selectedFarm ? selectedFarm.name : null;
      const res = await api.planningSuggest({
        campaign_year: campaignYear,
        parcel_group_name: targetName,
      });
      setNotice(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron generar sugerencias.");
    } finally {
      setSuggesting(false);
    }
  }

  const activeMonthMeta = MONTHS_ES[activeMonth - 1];
  const isCurrentMonthView = campaignYear === currentYear && activeMonth === currentMonth;

  // Tareas del mes visible separadas por día del mes y sin día asignado
  const activeMonthTasks = useMemo(
    () => (planning?.tasks ?? []).filter((t) => t.month === activeMonth && t.status !== "cancelada"),
    [planning?.tasks, activeMonth]
  );

  const { tasksByDay, undatedTasks, monthStats } = useMemo(() => {
    const byDay = new Map<number, PlannedTask[]>();
    const undated: PlannedTask[] = [];
    let done = 0;
    let pending = 0;
    let hours = 0;
    let incorporated = 0;
    let planned = 0;

    for (const t of activeMonthTasks) {
      if (t.status === "hecha") done += 1;
      else pending += 1;
      if (t.source_type === "planing") planned += 1;
      else incorporated += 1;
      if (t.estimated_hours) hours += t.estimated_hours;

      if (t.planned_day && t.planned_day >= 1 && t.planned_day <= 31) {
        const list = byDay.get(t.planned_day);
        if (list) list.push(t);
        else byDay.set(t.planned_day, [t]);
      } else {
        undated.push(t);
      }
    }

    return {
      tasksByDay: byDay,
      undatedTasks: undated,
      monthStats: {
        total: activeMonthTasks.length,
        done,
        pending,
        incorporated,
        planned,
        hours: Math.round(hours * 10) / 10,
      },
    };
  }, [activeMonthTasks]);

  // Celdas del calendario mensual (Lunes a Domingo)
  const calendarCells = useMemo(() => {
    const firstDayJs = new Date(campaignYear, activeMonth - 1, 1).getDay(); // 0=Dom..6=Sáb
    const leadingBlanks = (firstDayJs + 6) % 7; // 0=Lun..6=Dom
    const daysInMonth = new Date(campaignYear, activeMonth, 0).getDate();
    const totalSlots = Math.ceil((leadingBlanks + daysInMonth) / 7) * 7;

    const cells: Array<number | null> = [];
    for (let i = 0; i < leadingBlanks; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length < totalSlots) cells.push(null);
    return cells;
  }, [campaignYear, activeMonth]);

  const modalDayTasks = useMemo(() => {
    if (selectedDayModal === null) return [];
    if (selectedDayModal === "undated") return undatedTasks;
    return tasksByDay.get(selectedDayModal) ?? [];
  }, [selectedDayModal, tasksByDay, undatedTasks]);

  const modalDayTitle = useMemo(() => {
    if (selectedDayModal === null) return "";
    if (selectedDayModal === "undated") {
      return `Sin día concreto · ${activeMonthMeta.full} ${campaignYear}`;
    }
    const dt = new Date(campaignYear, activeMonth - 1, selectedDayModal);
    const weekday = WEEKDAYS_FULL_ES[dt.getDay()];
    return `${weekday}, ${selectedDayModal} de ${activeMonthMeta.full} de ${campaignYear}`;
  }, [activeMonth, activeMonthMeta.full, campaignYear, selectedDayModal]);

  const modalDayHours = useMemo(
    () =>
      Math.round(
        modalDayTasks.reduce((acc, t) => acc + (t.estimated_hours || 0), 0) * 10
      ) / 10,
    [modalDayTasks]
  );

  const scopeTitle =
    selectedFarmKey === "todas"
      ? "Todas las fincas"
      : selectedFarmKey === "__global__"
      ? "Tareas generales (todas las fincas)"
      : selectedFarm?.name ?? "Finca seleccionada";

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Cabecera */}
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
            <CalendarDays className="w-8 h-8 text-[#4A1942]" />
            Planing mensual
          </h2>
          <p className="text-sm sm:text-base text-stone-700 font-semibold mt-1">
            Desliza el calendario a izquierda o derecha para cambiar de mes y pulsa cualquier día para ver el detalle de sus labores.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={suggesting}
            onClick={handleGenerateSuggestions}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FEF9E7] hover:bg-[#F2C94C]/40 border-2 border-[#E5C158] text-[#381132] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            title="Añade labores y tratamientos orientativos según los cultivos de tus fincas"
          >
            {suggesting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#4A1942]" />
            )}
            Sugerir
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] text-stone-800 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#4A1942]" />
            Imprimir
          </button>

          <button
            type="button"
            onClick={() => openNewTaskModal(activeMonth, isCurrentMonthView ? currentDay : null)}
            className="min-h-[42px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#F2C94C]" />
            Añadir labor
          </button>
        </div>
      </section>

      {/* Cabecera solo para impresión */}
      <div className="hidden print:block border-b-2 border-stone-900 pb-3 mb-4">
        <h1 className="text-2xl font-black text-stone-950">
          Planing · {activeMonthMeta.full} {campaignYear} · {activeCompany?.name}
        </h1>
        <p className="text-sm font-bold text-stone-700">Alcance: {scopeTitle}</p>
      </div>

      {/* Filtros: Finca + Tipo + Origen */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-4 space-y-3 shadow-sm no-print">
        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-stone-600 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#4A1942]" />
            Ver calendario de:
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedFarmKey("todas")}
              className={`min-h-[38px] px-3.5 rounded-full text-xs sm:text-sm font-extrabold border-2 cursor-pointer transition-colors ${
                selectedFarmKey === "todas"
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              Todas las fincas
            </button>
            {groupedFarms.map((farm) => {
              const active = selectedFarmKey === farm.key;
              return (
                <button
                  key={farm.key}
                  type="button"
                  onClick={() => setSelectedFarmKey(farm.key)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs sm:text-sm font-extrabold border-2 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-[#4A1942] text-white border-[#4A1942]"
                      : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-[#FEF9E7]"
                  }`}
                >
                  <span>{farm.name}</span>
                  <span
                    className={`text-[11px] font-bold ${
                      active ? "text-[#F2C94C]" : "text-stone-500"
                    }`}
                  >
                    {formatNumber(farm.totalHa, 1)} ha
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setSelectedFarmKey("__global__")}
              className={`min-h-[38px] px-3 rounded-full text-xs sm:text-sm font-extrabold border-2 cursor-pointer transition-colors ${
                selectedFarmKey === "__global__"
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-[#FAF8F5] text-stone-700 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              Solo generales
            </button>
          </div>

          {selectedFarm && (
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 pt-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGlobalInFarm}
                onChange={(e) => setIncludeGlobalInFarm(e.target.checked)}
                className="accent-[#4A1942] w-4 h-4"
              />
              Incluir tareas generales («Todas las fincas»)
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#EFEAE3]">
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: "todos", label: "Todo" },
              { key: "labor", label: "Labores" },
              { key: "tratamiento", label: "Tratamientos" },
              { key: "abonado", label: "Abonados" },
              { key: "riego", label: "Riegos" },
              { key: "cosecha", label: "Cosechas" },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilterKind(item.key)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                  filterKind === item.key
                    ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                    : "bg-[#FAF8F5] text-stone-700 border-[#DFD6CC] hover:bg-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "todos", label: "Todos" },
              { key: "cuaderno", label: "CUE" },
              { key: "registro", label: "Registros" },
              { key: "planing", label: "Planing" },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSourceFilter(item.key)}
                className={`min-h-[30px] px-2.5 rounded-full text-[11px] font-extrabold border cursor-pointer transition-colors ${
                  sourceFilter === item.key
                    ? "bg-[#4A1942] text-white border-[#4A1942]"
                    : "bg-white text-stone-700 border-[#DFD6CC] hover:bg-[#FEF9E7]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && (
        <div className="bg-red-50 border-2 border-red-300 rounded-2xl p-4 text-sm font-bold text-[#B91C1C] no-print">
          {error}
        </div>
      )}

      {notice && (
        <div className="bg-emerald-50 border-2 border-[#1E6B43] rounded-2xl p-3.5 text-sm font-extrabold text-[#1E6B43] flex items-center justify-between gap-2 no-print">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-black underline cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* CALENDARIO MENSUAL DESLIZABLE (ÚNICO MES EN PANTALLA) */}
      <section
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-sm select-none touch-pan-y"
      >
        {/* Cabecera del mes con flechas + botón Hoy */}
        <div className="bg-[#4A1942] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Mes anterior"
            className="w-11 h-11 rounded-2xl bg-[#381132] hover:bg-[#5E2355] border border-[#F2C94C]/40 flex items-center justify-center cursor-pointer shrink-0 no-print"
          >
            <ChevronLeft className="w-6 h-6 text-[#F2C94C]" />
          </button>

          <div className="text-center min-w-0 flex-1">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight">
                {activeMonthMeta.full} {campaignYear}
              </h3>
              {isCurrentMonthView ? (
                <span className="px-2.5 py-0.5 rounded-full bg-[#F2C94C] text-[#381132] text-[11px] font-black">
                  Mes actual
                </span>
              ) : (
                <button
                  type="button"
                  onClick={goToToday}
                  className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-[#F2C94C] hover:text-[#381132] text-white text-[11px] font-black cursor-pointer transition-colors no-print"
                >
                  Ir a hoy
                </button>
              )}
            </div>
            <p className="text-xs font-bold text-purple-100 mt-0.5">
              {monthStats.total === 0
                ? "Sin apuntes este mes"
                : `${monthStats.total} apunte(s) · ${monthStats.done} hechas · ${formatNumber(
                    monthStats.hours,
                    1
                  )} h`}
            </p>
          </div>

          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Mes siguiente"
            className="w-11 h-11 rounded-2xl bg-[#381132] hover:bg-[#5E2355] border border-[#F2C94C]/40 flex items-center justify-center cursor-pointer shrink-0 no-print"
          >
            <ChevronRight className="w-6 h-6 text-[#F2C94C]" />
          </button>
        </div>

        {/* Leyenda de colores por labor */}
        <div className="px-3 sm:px-5 py-2.5 bg-[#FAF8F5] border-b border-[#EFEAE3] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {LEGEND_ORDER.map((k) => {
              const meta = LABOR_COLOR_PALETTE[k];
              return (
                <span
                  key={k}
                  className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-stone-700"
                >
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotCls}`} />
                  {meta.label}
                </span>
              );
            })}
          </div>
          <span className="text-[11px] font-bold text-stone-500 sm:hidden">
            ← Desliza para cambiar de mes →
          </span>
        </div>

        {/* Cuadrícula del calendario (Lunes a Domingo) */}
        <div
          style={{
            transform: swipeOffsetX ? `translateX(${swipeOffsetX}px)` : undefined,
            transition: swipeOffsetX ? "none" : "transform 180ms ease-out",
          }}
        >
          {/* Cabecera días de la semana */}
          <div className="grid grid-cols-7 border-b-2 border-[#EFEAE3] bg-[#F3EFEA]/70">
            {WEEKDAYS_SHORT_ES.map((wd, idx) => (
              <div
                key={wd}
                className={`py-2 text-center text-xs font-black uppercase tracking-wide ${
                  idx >= 5 ? "text-[#4A1942]" : "text-stone-700"
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          {loading && !planning ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-stone-700">
              <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
              <p className="font-extrabold">Cargando calendario...</p>
            </div>
          ) : (
            <div className="grid grid-cols-7 divide-x divide-y divide-[#EFEAE3] border-b border-[#EFEAE3]">
              {calendarCells.map((dayNum, idx) => {
                if (dayNum === null) {
                  return (
                    <div
                      key={`blank-${idx}`}
                      className="min-h-[76px] sm:min-h-[112px] bg-[#FAF8F5]/60"
                    />
                  );
                }

                const dayTasks = tasksByDay.get(dayNum) ?? [];
                const isToday =
                  campaignYear === currentYear &&
                  activeMonth === currentMonth &&
                  dayNum === currentDay;
                const isWeekend = idx % 7 >= 5;
                const hasTasks = dayTasks.length > 0;

                return (
                  <button
                    key={`day-${dayNum}`}
                    type="button"
                    onClick={() => setSelectedDayModal(dayNum)}
                    aria-label={`${dayNum} de ${activeMonthMeta.full}, ${dayTasks.length} labores`}
                    className={`min-h-[76px] sm:min-h-[112px] p-1.5 sm:p-2 text-left flex flex-col justify-between gap-1 cursor-pointer transition-colors relative focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#4A1942] ${
                      isToday
                        ? "bg-[#FEF9E7]/85 hover:bg-[#FEF9E7]"
                        : hasTasks
                        ? "bg-white hover:bg-[#FAF8F5]"
                        : isWeekend
                        ? "bg-[#FAF8F5]/40 hover:bg-[#FAF8F5]"
                        : "bg-white hover:bg-[#FAF8F5]"
                    }`}
                  >
                    {/* Número de día + contador móvil */}
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs sm:text-sm font-black shrink-0 ${
                          isToday
                            ? "bg-[#4A1942] text-[#F2C94C] shadow-sm"
                            : isWeekend
                            ? "text-[#4A1942]"
                            : "text-stone-900"
                        }`}
                      >
                        {dayNum}
                      </span>
                      {hasTasks && (
                        <span className="text-[10px] font-black text-stone-500 sm:hidden">
                          {dayTasks.length}
                        </span>
                      )}
                    </div>

                    {/* Indicadores de labores por color */}
                    {hasTasks && (
                      <>
                        {/* Vista móvil: barras de color compactas */}
                        <div className="flex flex-col gap-1 w-full sm:hidden">
                          {dayTasks.slice(0, 3).map((t) => {
                            const cm = getTaskColorMeta(t);
                            return (
                              <div
                                key={t.uid || `${t.source_type}-${t.id}`}
                                className={`h-2 rounded-full w-full ${cm.barCls}`}
                                title={t.title}
                              />
                            );
                          })}
                          {dayTasks.length > 3 && (
                            <span className="text-[9px] font-black text-stone-600 leading-none text-right">
                              +{dayTasks.length - 3}
                            </span>
                          )}
                        </div>

                        {/* Vista tablet/escritorio: píldoras de color con el nombre de la labor */}
                        <div className="hidden sm:flex flex-col gap-1 w-full min-w-0">
                          {dayTasks.slice(0, 3).map((t) => {
                            const cm = getTaskColorMeta(t);
                            return (
                              <div
                                key={t.uid || `${t.source_type}-${t.id}`}
                                className={`px-1.5 py-0.5 rounded-md border text-[10px] leading-tight font-black truncate flex items-center gap-1 ${cm.chipCls}`}
                                title={`${t.title}${
                                  t.parcel_group_name ? ` · ${t.parcel_group_name}` : ""
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${cm.dotCls}`}
                                />
                                <span className="truncate">{t.title}</span>
                              </div>
                            );
                          })}
                          {dayTasks.length > 3 && (
                            <span className="text-[10px] font-black text-[#4A1942] px-1">
                              +{dayTasks.length - 3} más
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Tareas del mes sin día concreto (si las hay) */}
        {undatedTasks.length > 0 && (
          <div className="p-3.5 sm:p-4 bg-[#FAF8F5] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-xs font-black text-stone-700 mr-1">
                Sin día concreto en {activeMonthMeta.full} ({undatedTasks.length}):
              </span>
              {undatedTasks.slice(0, 5).map((t) => {
                const cm = getTaskColorMeta(t);
                return (
                  <button
                    key={t.uid || `${t.source_type}-${t.id}`}
                    type="button"
                    onClick={() => setSelectedDayModal("undated")}
                    className={`px-2.5 py-1 rounded-full border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${cm.chipCls}`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${cm.dotCls}`} />
                    <span className="truncate max-w-[180px]">{t.title}</span>
                  </button>
                );
              })}
              {undatedTasks.length > 5 && (
                <button
                  type="button"
                  onClick={() => setSelectedDayModal("undated")}
                  className="text-xs font-black text-[#4A1942] underline cursor-pointer"
                >
                  +{undatedTasks.length - 5} más
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedDayModal("undated")}
              className="text-xs font-black text-[#4A1942] hover:underline cursor-pointer shrink-0 no-print"
            >
              Ver detalle →
            </button>
          </div>
        )}
      </section>

      {/* Tarjetas resumen del mes visible */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3 text-center">
          <p className="text-[11px] font-extrabold uppercase text-stone-600">
            {activeMonthMeta.full} {campaignYear}
          </p>
          <p className="text-2xl font-black text-stone-950 mt-0.5">{monthStats.total}</p>
          <p className="text-[11px] font-bold text-stone-500">
            {monthStats.incorporated} incorporados · {monthStats.planned} planing
          </p>
        </div>
        <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3 text-center">
          <p className="text-[11px] font-extrabold uppercase text-amber-800">Pendientes</p>
          <p className="text-2xl font-black text-amber-700 mt-0.5">{monthStats.pending}</p>
          <p className="text-[11px] font-bold text-stone-500 truncate">{scopeTitle}</p>
        </div>
        <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3 text-center">
          <p className="text-[11px] font-extrabold uppercase text-[#1E6B43]">Realizadas</p>
          <p className="text-2xl font-black text-[#1E6B43] mt-0.5">{monthStats.done}</p>
          <p className="text-[11px] font-bold text-stone-500">En este mes</p>
        </div>
        <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3 text-center">
          <p className="text-[11px] font-extrabold uppercase text-[#4A1942]">Horas del mes</p>
          <p className="text-2xl font-black text-[#4A1942] mt-0.5">
            {formatNumber(monthStats.hours, 1)} h
          </p>
          <p className="text-[11px] font-bold text-stone-500">Registradas + previstas</p>
        </div>
      </section>

      {/* =================================================================== */}
      {/* VENTANA MODAL DE DETALLE DEL DÍA SELECCIONADO                        */}
      {/* =================================================================== */}
      {selectedDayModal !== null && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-3 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label={modalDayTitle}
          onClick={() => setSelectedDayModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#4A1942] rounded-3xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Cabecera del modal */}
            <div className="px-5 py-4 bg-[#4A1942] text-white flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#F2C94C]">
                  Labores y tratamientos del día
                </p>
                <h3 className="text-lg sm:text-xl font-black mt-0.5">{modalDayTitle}</h3>
                <p className="text-xs font-bold text-purple-100 mt-0.5">
                  {modalDayTasks.length === 0
                    ? "Ninguna labor registrada todavía"
                    : `${modalDayTasks.length} apunte(s) · ${formatNumber(modalDayHours, 1)} h totales`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDayModal(null)}
                aria-label="Cerrar ventana del día"
                className="w-10 h-10 rounded-xl bg-[#381132] hover:bg-[#5E2355] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Lista detallada de labores del día */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {modalDayTasks.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-base font-extrabold text-stone-700">
                    No hay labores ni tratamientos este día.
                  </p>
                  <p className="text-xs font-semibold text-stone-500">
                    Pulsa el botón inferior para programar una labor o tratamiento en esta fecha.
                  </p>
                </div>
              ) : (
                modalDayTasks.map((t) => {
                  const cm = getTaskColorMeta(t);
                  const Icon = cm.icon;
                  const isDone = t.status === "hecha";
                  const isPlanned = t.editable;

                  return (
                    <div
                      key={t.uid || `${t.source_type}-${t.id}`}
                      className="rounded-2xl border-2 border-[#EFEAE3] bg-[#FAF8F5] p-3.5 sm:p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {isPlanned ? (
                            <button
                              type="button"
                              onClick={() => handleToggleDone(t)}
                              className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer ${
                                isDone
                                  ? "bg-[#1E6B43] border-[#1E6B43] text-white"
                                  : "bg-white border-stone-400 text-transparent hover:border-[#4A1942]"
                              }`}
                              title={isDone ? "Marcar como pendiente" : "Marcar como hecha"}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <div
                              className={`mt-0.5 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                t.pending_confirmation
                                  ? "bg-amber-100 border-amber-500 text-amber-900"
                                  : "bg-[#1E6B43] border-[#1E6B43] text-white"
                              }`}
                              title={
                                t.pending_confirmation
                                  ? "Pendiente de confirmar en Contar"
                                  : `Incorporado desde ${t.source_label}`
                              }
                            >
                              {t.pending_confirmation ? (
                                <Inbox className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            <p
                              className={`text-base font-black leading-snug ${
                                isPlanned && isDone
                                  ? "line-through text-stone-500"
                                  : "text-stone-950"
                              }`}
                            >
                              {t.title}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-black border inline-flex items-center gap-1 ${cm.badgeCls}`}
                              >
                                <Icon className="w-3 h-3" />
                                {cm.label}
                              </span>

                              <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-white border border-[#DFD6CC] text-[#4A1942]">
                                {t.parcel_group_name || "Todas las fincas"}
                              </span>

                              {t.source_type === "cuaderno" ? (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-black border bg-emerald-100 text-[#1E6B43] border-emerald-300 inline-flex items-center gap-1">
                                  <BookOpen className="w-3 h-3" />
                                  Cuaderno CUE
                                </span>
                              ) : t.source_type === "registro" ? (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-black border ${
                                    t.pending_confirmation
                                      ? "bg-amber-100 text-amber-950 border-amber-300"
                                      : "bg-sky-100 text-sky-900 border-sky-300"
                                  }`}
                                >
                                  {t.pending_confirmation ? "Pendiente en Contar" : t.source_label}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold border bg-stone-100 text-stone-700 border-stone-300">
                                  Planing
                                </span>
                              )}

                              {t.estimated_hours ? (
                                <span className="text-xs font-extrabold text-[#4A1942] inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" />
                                  {formatHalfHour(t.estimated_hours)}
                                </span>
                              ) : null}

                              {t.amount_eur && t.amount_eur > 0 ? (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-xs font-black border bg-white ${
                                    t.tx_type === "ingreso"
                                      ? "text-[#1E6B43] border-emerald-300"
                                      : "text-stone-800 border-[#DFD6CC]"
                                  }`}
                                >
                                  {t.tx_type === "ingreso" ? "+" : ""}
                                  {formatEuro(t.amount_eur, Number.isInteger(t.amount_eur) ? 0 : 2)}
                                </span>
                              ) : null}
                            </div>

                            {t.product_or_detail && (
                              <p className="text-xs sm:text-sm font-bold text-stone-700 pt-0.5">
                                {t.product_or_detail}
                              </p>
                            )}
                            {t.notes && (
                              <p className="text-xs font-semibold text-stone-600">{t.notes}</p>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Acciones de la tarea */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-[#EFEAE3]">
                        {isPlanned ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditTaskModal(t)}
                              className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t)}
                              className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#B91C1C] hover:text-white border border-red-300 text-[#B91C1C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Eliminar
                            </button>
                          </>
                        ) : (
                          <Link
                            href={t.source_type === "cuaderno" ? "/cuaderno" : "/buzon"}
                            className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-[#4A1942] text-xs font-extrabold inline-flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {t.source_type === "cuaderno"
                              ? "Ver en Cuaderno"
                              : t.pending_confirmation
                              ? "Confirmar en Contar"
                              : "Ver en Contar"}
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Pie del modal del día */}
            <div className="p-4 bg-[#FAF8F5] border-t-2 border-[#EFEAE3] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  openNewTaskModal(
                    activeMonth,
                    selectedDayModal === "undated" ? null : selectedDayModal
                  )
                }
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {selectedDayModal === "undated"
                  ? `Añadir tarea en ${activeMonthMeta.full}`
                  : `Añadir labor el ${selectedDayModal} de ${activeMonthMeta.full}`}
              </button>
              <button
                type="button"
                onClick={() => setSelectedDayModal(null)}
                className="min-h-[46px] px-4 rounded-xl border-2 border-[#DFD6CC] bg-white font-extrabold text-sm text-stone-800 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL AÑADIR / EDITAR TAREA DEL PLANING                              */}
      {/* =================================================================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-stone-950/60 flex items-center justify-center p-4 no-print"
          onClick={() => {
            if (!savingTask) setModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveTask}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 sm:p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-black text-stone-950">
                {editingTask ? "Editar tarea del planing" : "Programar labor o tratamiento"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-xl border border-[#DFD6CC] flex items-center justify-center text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingTask && (
              <div className="space-y-1.5">
                <p className="text-xs font-extrabold text-stone-600">Atajos rápidos:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TASK_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setFormTitle(p.label);
                        setFormKind(p.kind);
                      }}
                      className="px-3 py-1.5 rounded-full bg-[#FAF8F5] hover:bg-[#FEF9E7] border border-[#DFD6CC] text-xs font-extrabold text-[#4A1942] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">Tipo *</label>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value as PlannedTaskKind)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  <option value="labor">Labor (arado, poda, sarmentar...)</option>
                  <option value="tratamiento">Tratamiento fitosanitario</option>
                  <option value="abonado">Abonado / fertilización</option>
                  <option value="riego">Riego</option>
                  <option value="cosecha">Cosecha / recolección</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">Finca *</label>
                <select
                  value={formFarmKey}
                  onChange={(e) => setFormFarmKey(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  <option value="todas">Todas las fincas</option>
                  {groupedFarms.map((farm) => (
                    <option key={farm.key} value={farm.key}>
                      {farm.name} ({formatNumber(farm.totalHa, 1)} ha)
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Labor o tratamiento *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej.: Arado con cultivador, Tratamiento azufre oídio..."
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">Mes *</label>
                <select
                  value={formMonth}
                  onChange={(e) => setFormMonth(Number(e.target.value))}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  {MONTHS_ES.map((m) => (
                    <option key={m.num} value={m.num}>
                      {m.full} {campaignYear}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Día del mes (opcional)
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  placeholder="Ej: 15"
                  value={formDay}
                  onChange={(e) => setFormDay(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Horas estimadas
                </label>
                <select
                  value={formHours}
                  onChange={(e) => setFormHours(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                >
                  <option value="">Sin especificar</option>
                  {HALF_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={String(h)}>
                      {formatHalfHour(h)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Producto / apero (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej.: Azufre 80%, Cobre, Cultivador..."
                  value={formDetail}
                  onChange={(e) => setFormDetail(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Notas (opcional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Observaciones, dosis prevista o momento ideal..."
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#DFD6CC] font-semibold text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="submit"
                disabled={savingTask}
                className="flex-1 min-h-[50px] rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {savingTask ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Check className="w-5 h-5" />
                )}
                {editingTask ? "Guardar cambios" : "Añadir al planing"}
              </button>
              <button
                type="button"
                disabled={savingTask}
                onClick={() => setModalOpen(false)}
                className="min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] font-bold text-stone-800 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
