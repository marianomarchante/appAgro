"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Droplets,
  ExternalLink,
  FlaskConical,
  Inbox,
  LayoutGrid,
  Leaf,
  List,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Sparkles,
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

const HALF_HOUR_OPTIONS: number[] = Array.from({ length: 32 }, (_, idx) => (idx + 1) * 0.5);

function formatHalfHour(hours: number): string {
  return Number.isInteger(hours)
    ? `${hours} h`
    : `${hours.toFixed(1).replace(".", ",")} h`;
}

const KIND_META: Record<
  PlannedTaskKind,
  {
    label: string;
    badgeCls: string;
    dotCls: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  labor: {
    label: "Labor",
    badgeCls: "bg-purple-100 text-[#4A1942] border-purple-300",
    dotCls: "bg-[#4A1942]",
    icon: Wrench,
  },
  tratamiento: {
    label: "Tratamiento",
    badgeCls: "bg-amber-100 text-amber-950 border-amber-300",
    dotCls: "bg-amber-600",
    icon: FlaskConical,
  },
  abonado: {
    label: "Abonado",
    badgeCls: "bg-emerald-100 text-[#1E6B43] border-emerald-300",
    dotCls: "bg-[#1E6B43]",
    icon: Leaf,
  },
  riego: {
    label: "Riego",
    badgeCls: "bg-sky-100 text-sky-900 border-sky-300",
    dotCls: "bg-sky-600",
    icon: Droplets,
  },
  cosecha: {
    label: "Cosecha",
    badgeCls: "bg-orange-100 text-orange-950 border-orange-300",
    dotCls: "bg-orange-600",
    icon: Wheat,
  },
};

const QUICK_TASK_PRESETS: Array<{ label: string; kind: PlannedTaskKind }> = [
  { label: "Arado", kind: "labor" },
  { label: "Tratamiento", kind: "tratamiento" },
  { label: "Poda", kind: "labor" },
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
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  const [campaignYear, setCampaignYear] = useState<number>(currentYear);
  const [selectedFarmKey, setSelectedFarmKey] = useState<string>("todas"); // "todas" | "__global__" | farm.key
  const [includeGlobalInFarm, setIncludeGlobalInFarm] = useState<boolean>(true);
  const [filterKind, setFilterKind] = useState<string>("todos");
  const [sourceFilter, setSourceFilter] = useState<string>("todos");
  const [viewMode, setViewMode] = useState<"anual" | "mensual">("anual");
  const [activeMonth, setActiveMonth] = useState<number>(currentMonth);

  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [planning, setPlanning] = useState<PlanningOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [suggesting, setSuggesting] = useState<boolean>(false);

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

  function openNewTaskModal(monthOverride?: number) {
    setEditingTask(null);
    setFormMonth(monthOverride ?? activeMonth);
    setFormDay("");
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

  const tasks = planning?.tasks ?? [];
  const tasksByMonth = useMemo(() => {
    const map = new Map<number, PlannedTask[]>();
    for (let m = 1; m <= 12; m++) map.set(m, []);
    for (const t of tasks) {
      const list = map.get(t.month);
      if (list) list.push(t);
    }
    return map;
  }, [tasks]);

  const activeMonthMeta = MONTHS_ES[activeMonth - 1];
  const activeMonthTasks = tasksByMonth.get(activeMonth) ?? [];
  const activeMonthSummary = planning?.monthly_summary?.[activeMonth - 1];

  const scopeTitle =
    selectedFarmKey === "todas"
      ? "Todas las fincas"
      : selectedFarmKey === "__global__"
      ? "Tareas generales (todas las fincas)"
      : selectedFarm?.name ?? "Finca seleccionada";

  return (
    <div className="max-w-5xl mx-auto space-y-6">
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
            Muestra en un solo calendario todas las labores, tratamientos, abonados, riegos y cosechas incorporados desde Inicio, Contar y el Cuaderno CUE, junto con tus tareas planificadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Año del planing"
            value={campaignYear}
            onChange={(e) => setCampaignYear(Number(e.target.value))}
            className="min-h-[44px] px-3 rounded-xl border-2 border-[#4A1942] bg-white font-black text-sm text-[#4A1942]"
          >
            {(planning?.available_years ?? [currentYear - 1, currentYear, currentYear + 1]).map(
              (yr) => (
                <option key={yr} value={yr}>
                  Año {yr}
                </option>
              )
            )}
          </select>

          <button
            type="button"
            disabled={suggesting}
            onClick={handleGenerateSuggestions}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#FEF9E7] hover:bg-[#F2C94C]/40 border-2 border-[#E5C158] text-[#381132] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            title="Añade labores y tratamientos orientativos según los cultivos de tus fincas"
          >
            {suggesting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#4A1942]" />
            )}
            Sugerir planing
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-3.5 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#DFD6CC] text-stone-800 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#4A1942]" />
            Imprimir
          </button>

          <button
            type="button"
            onClick={() => openNewTaskModal()}
            className="min-h-[44px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#F2C94C]" />
            Añadir labor / tratamiento
          </button>
        </div>
      </section>

      {/* Cabecera solo para impresión */}
      <div className="hidden print:block border-b-2 border-stone-900 pb-3 mb-4">
        <h1 className="text-2xl font-black text-stone-950">
          Planing mensual {campaignYear} · {activeCompany?.name}
        </h1>
        <p className="text-sm font-bold text-stone-700">Alcance: {scopeTitle}</p>
      </div>

      {/* Selector de finca (Totalidad de fincas vs finca agrupada) + Tipo + Vista */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-4 sm:p-5 space-y-4 shadow-sm no-print">
        {/* Selector de fincas */}
        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-stone-600 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#4A1942]" />
            Ver planing de:
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedFarmKey("todas")}
              className={`min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-extrabold border-2 cursor-pointer transition-colors ${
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
                  className={`min-h-[40px] px-4 rounded-full text-xs sm:text-sm font-extrabold border-2 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
              className={`min-h-[40px] px-3.5 rounded-full text-xs sm:text-sm font-extrabold border-2 cursor-pointer transition-colors ${
                selectedFarmKey === "__global__"
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-[#FAF8F5] text-stone-700 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              Solo tareas generales
            </button>
          </div>

          {selectedFarm && (
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={includeGlobalInFarm}
                onChange={(e) => setIncludeGlobalInFarm(e.target.checked)}
                className="accent-[#4A1942] w-4 h-4"
              />
              Mostrar también las tareas programadas para «Todas las fincas»
            </label>
          )}
        </div>

        {/* Filtros de tipo + Origen + Cambio de vista (12 meses / Detalle mensual) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFEAE3]">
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
                className={`min-h-[36px] px-3 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                  filterKind === item.key
                    ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                    : "bg-[#FAF8F5] text-stone-700 border-[#DFD6CC] hover:bg-white"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border-2 border-[#DFD6CC] bg-[#FAF8F5] p-1 gap-1">
            <button
              type="button"
              onClick={() => setViewMode("anual")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === "anual"
                  ? "bg-[#4A1942] text-white"
                  : "text-stone-700 hover:bg-white"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              12 meses
            </button>
            <button
              type="button"
              onClick={() => setViewMode("mensual")}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === "mensual"
                  ? "bg-[#4A1942] text-white"
                  : "text-stone-700 hover:bg-white"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Mes a mes
            </button>
          </div>
        </div>

        {/* Filtro de origen de los datos */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-stone-500 mr-1">
            Origen:
          </span>
          {[
            { key: "todos", label: "Todos los datos" },
            { key: "incorporados", label: "Incorporados (CUE + Registros)" },
            { key: "cuaderno", label: "Cuaderno CUE" },
            { key: "registro", label: "Inicio / Contar" },
            { key: "planing", label: "Solo planificados" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSourceFilter(item.key)}
              className={`min-h-[32px] px-3 rounded-full text-[11px] font-extrabold border cursor-pointer transition-colors ${
                sourceFilter === item.key
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-white text-stone-700 border-[#DFD6CC] hover:bg-[#FEF9E7]"
              }`}
            >
              {item.label}
            </button>
          ))}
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

      {/* Tarjetas resumen del año */}
      {planning && (
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 text-center">
            <p className="text-[11px] font-extrabold uppercase text-stone-600">
              Total {campaignYear}
            </p>
            <p className="text-2xl font-black text-stone-950 mt-0.5">{planning.totals.total}</p>
            <p className="text-[11px] font-bold text-stone-500">
              {planning.totals.incorporated_count} incorporados · {planning.totals.planned_count} planing
            </p>
          </div>
          <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 text-center">
            <p className="text-[11px] font-extrabold uppercase text-amber-800">Pendientes</p>
            <p className="text-2xl font-black text-amber-700 mt-0.5">{planning.totals.pending}</p>
            <p className="text-[11px] font-bold text-stone-500">{scopeTitle}</p>
          </div>
          <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 text-center">
            <p className="text-[11px] font-extrabold uppercase text-[#1E6B43]">Realizadas</p>
            <p className="text-2xl font-black text-[#1E6B43] mt-0.5">{planning.totals.done}</p>
            <p className="text-[11px] font-bold text-stone-500">
              {planning.totals.cuaderno_count} CUE · {planning.totals.registro_count} registros
            </p>
          </div>
          <div className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 text-center">
            <p className="text-[11px] font-extrabold uppercase text-[#4A1942]">Horas totales</p>
            <p className="text-2xl font-black text-[#4A1942] mt-0.5">
              {formatNumber(planning.totals.estimated_hours, 1)} h
            </p>
            <p className="text-[11px] font-bold text-stone-500">Registradas + previstas</p>
          </div>
        </section>
      )}

      {loading && !planning ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-stone-700">
          <Loader2 className="w-9 h-9 animate-spin text-[#4A1942]" />
          <p className="font-extrabold">Cargando planing mensual...</p>
        </div>
      ) : viewMode === "anual" ? (
        /* VISTA ANUAL: CUADRÍCULA DE 12 MESES */
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {MONTHS_ES.map((m) => {
            const mTasks = tasksByMonth.get(m.num) ?? [];
            const mSum = planning?.monthly_summary?.[m.num - 1];
            const isCurrent = campaignYear === currentYear && m.num === currentMonth;
            return (
              <div
                key={m.num}
                className={`bg-white border-2 rounded-3xl p-4 flex flex-col justify-between gap-3 shadow-sm ${
                  isCurrent ? "border-[#4A1942] ring-2 ring-[#F2C94C]/50" : "border-[#DFD6CC]"
                }`}
              >
                <div className="space-y-3">
                  {/* Cabecera del mes */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#EFEAE3]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveMonth(m.num);
                        setViewMode("mensual");
                      }}
                      className="text-left group cursor-pointer"
                    >
                      <h3 className="text-base font-black text-stone-950 group-hover:text-[#4A1942] inline-flex items-center gap-1.5">
                        {m.full}
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-full bg-[#F2C94C] text-[#381132] text-[10px] font-black">
                            Mes actual
                          </span>
                        )}
                      </h3>
                      <p className="text-[11px] font-bold text-stone-500">
                        {mTasks.length === 0
                          ? "Sin apuntes"
                          : `${mTasks.length} apunte(s) · ${formatNumber(
                              mSum?.estimated_hours ?? 0,
                              1
                            )} h`}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => openNewTaskModal(m.num)}
                      className="w-8 h-8 rounded-xl bg-[#FAF8F5] hover:bg-[#4A1942] text-[#4A1942] hover:text-white border border-[#DFD6CC] flex items-center justify-center cursor-pointer transition-colors no-print shrink-0"
                      title={`Añadir tarea en ${m.full}`}
                      aria-label={`Añadir tarea en ${m.full}`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Lista de tareas del mes */}
                  {mTasks.length === 0 ? (
                    <p className="text-xs font-semibold text-stone-400 italic py-2">
                      Nada programado todavía.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {mTasks.map((t) => {
                        const meta = KIND_META[t.task_kind] || KIND_META.labor;
                        const isDone = t.status === "hecha";
                        const isPlanned = t.editable;
                        const cardToneCls = isPlanned
                          ? isDone
                            ? "bg-emerald-50/60 border-emerald-200 opacity-80"
                            : "bg-[#FAF8F5] border-[#EFEAE3]"
                          : t.source_type === "cuaderno"
                          ? "bg-emerald-50/45 border-emerald-200"
                          : t.pending_confirmation
                          ? "bg-[#FEF9E7] border-[#E5C158]"
                          : "bg-sky-50/45 border-sky-200";
                        return (
                          <div
                            key={t.uid || `${t.source_type}-${t.id}`}
                            className={`rounded-2xl border p-2.5 space-y-1 transition-colors ${cardToneCls}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              {isPlanned ? (
                                <button
                                  type="button"
                                  onClick={() => handleToggleDone(t)}
                                  className="flex items-start gap-2 text-left cursor-pointer min-w-0 flex-1"
                                  title={isDone ? "Marcar como pendiente" : "Marcar como hecha"}
                                >
                                  {isDone ? (
                                    <CheckCircle2 className="w-4 h-4 text-[#1E6B43] shrink-0 mt-0.5" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
                                  )}
                                  <span
                                    className={`text-xs sm:text-sm font-black leading-snug ${
                                      isDone ? "line-through text-stone-500" : "text-stone-950"
                                    }`}
                                  >
                                    {t.planned_day ? `${t.planned_day}/${m.num} · ` : ""}
                                    {t.title}
                                  </span>
                                </button>
                              ) : (
                                <div className="flex items-start gap-2 text-left min-w-0 flex-1">
                                  {t.pending_confirmation ? (
                                    <Inbox className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                                  ) : (
                                    <CheckCircle2 className="w-4 h-4 text-[#1E6B43] shrink-0 mt-0.5" />
                                  )}
                                  <span className="text-xs sm:text-sm font-black leading-snug text-stone-950">
                                    {t.planned_day ? `${t.planned_day}/${m.num} · ` : ""}
                                    {t.title}
                                  </span>
                                </div>
                              )}

                              <div className="flex items-center gap-1 shrink-0 no-print">
                                {isPlanned ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditTaskModal(t)}
                                      className="p-1 text-stone-500 hover:text-[#4A1942] cursor-pointer"
                                      title="Editar"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTask(t)}
                                      className="p-1 text-stone-500 hover:text-[#B91C1C] cursor-pointer"
                                      title="Eliminar"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                ) : (
                                  <Link
                                    href={t.source_type === "cuaderno" ? "/cuaderno" : "/buzon"}
                                    className="p-1 text-stone-500 hover:text-[#4A1942]"
                                    title={
                                      t.source_type === "cuaderno"
                                        ? "Ver en Cuaderno CUE"
                                        : t.pending_confirmation
                                        ? "Confirmar en Contar"
                                        : "Ver en Contar"
                                    }
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </Link>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pl-6">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${meta.badgeCls}`}
                              >
                                {meta.label}
                              </span>
                              {t.source_type === "cuaderno" && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black border bg-emerald-100 text-[#1E6B43] border-emerald-300 inline-flex items-center gap-0.5">
                                  <BookOpen className="w-2.5 h-2.5" />
                                  CUE
                                </span>
                              )}
                              {t.source_type === "registro" && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                                    t.pending_confirmation
                                      ? "bg-amber-100 text-amber-950 border-amber-300"
                                      : "bg-sky-100 text-sky-900 border-sky-300"
                                  }`}
                                >
                                  {t.pending_confirmation ? "Pendiente confirmar" : t.source_label}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white border border-[#DFD6CC] text-stone-700">
                                {t.parcel_group_name || "Todas las fincas"}
                              </span>
                              {t.estimated_hours ? (
                                <span className="text-[10px] font-extrabold text-[#4A1942] inline-flex items-center gap-0.5">
                                  <Clock className="w-3 h-3" />
                                  {formatHalfHour(t.estimated_hours)}
                                </span>
                              ) : null}
                              {t.amount_eur && t.amount_eur > 0 ? (
                                <span
                                  className={`text-[10px] font-black ${
                                    t.tx_type === "ingreso" ? "text-[#1E6B43]" : "text-stone-700"
                                  }`}
                                >
                                  {t.tx_type === "ingreso" ? "+" : ""}
                                  {formatEuro(t.amount_eur, Number.isInteger(t.amount_eur) ? 0 : 2)}
                                </span>
                              ) : null}
                            </div>

                            {t.product_or_detail && (
                              <p className="text-[11px] font-semibold text-stone-600 pl-6">
                                {t.product_or_detail}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        /* VISTA MENSUAL DETALLADA */
        <section className="space-y-4">
          {/* Selector de mes (12 botones) */}
          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 no-print">
            {MONTHS_ES.map((m) => {
              const cnt = (tasksByMonth.get(m.num) ?? []).length;
              const isSelected = activeMonth === m.num;
              return (
                <button
                  key={m.num}
                  type="button"
                  onClick={() => setActiveMonth(m.num)}
                  className={`min-h-[46px] px-2 rounded-2xl border-2 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    isSelected
                      ? "bg-[#4A1942] text-white border-[#4A1942]"
                      : "bg-white text-stone-800 border-[#DFD6CC] hover:bg-[#FEF9E7]"
                  }`}
                >
                  <span className="text-xs font-black">{m.short}</span>
                  <span
                    className={`text-[10px] font-extrabold ${
                      isSelected ? "text-[#F2C94C]" : "text-stone-500"
                    }`}
                  >
                    {cnt > 0 ? `${cnt} ap.` : "—"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#EFEAE3]">
              <div>
                <h3 className="text-2xl font-black text-stone-950">
                  {activeMonthMeta.full} {campaignYear}
                </h3>
                <p className="text-xs sm:text-sm font-bold text-stone-600">
                  {scopeTitle} · {activeMonthTasks.length} apunte(s) ·{" "}
                  {formatNumber(activeMonthSummary?.estimated_hours ?? 0, 1)} h totales
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewTaskModal(activeMonth)}
                className="min-h-[44px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white text-xs sm:text-sm font-black inline-flex items-center gap-1.5 cursor-pointer no-print"
              >
                <Plus className="w-4 h-4 text-[#F2C94C]" />
                Añadir en {activeMonthMeta.full}
              </button>
            </div>

            {activeMonthTasks.length === 0 ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-base font-bold text-stone-600">
                  No hay labores ni tratamientos incorporados ni programados para{" "}
                  {activeMonthMeta.full} de {campaignYear}.
                </p>
                <button
                  type="button"
                  onClick={() => openNewTaskModal(activeMonth)}
                  className="min-h-[44px] px-5 rounded-xl bg-[#F2C94C] text-[#381132] border-2 border-[#D4A72C] font-black text-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Programar primera tarea en {activeMonthMeta.full}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {activeMonthTasks.map((t) => {
                  const meta = KIND_META[t.task_kind] || KIND_META.labor;
                  const Icon = meta.icon;
                  const isDone = t.status === "hecha";
                  const isPlanned = t.editable;
                  const rowToneCls = isPlanned
                    ? isDone
                      ? "bg-emerald-50/60 border-emerald-300"
                      : "bg-[#FAF8F5] border-[#EFEAE3]"
                    : t.source_type === "cuaderno"
                    ? "bg-emerald-50/45 border-emerald-300"
                    : t.pending_confirmation
                    ? "bg-[#FEF9E7] border-[#E5C158]"
                    : "bg-sky-50/45 border-sky-300";
                  return (
                    <div
                      key={t.uid || `${t.source_type}-${t.id}`}
                      className={`rounded-2xl border-2 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${rowToneCls}`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {isPlanned ? (
                          <button
                            type="button"
                            onClick={() => handleToggleDone(t)}
                            className={`mt-0.5 w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 cursor-pointer ${
                              isDone
                                ? "bg-[#1E6B43] border-[#1E6B43] text-white"
                                : "bg-white border-stone-400 text-transparent hover:border-[#4A1942]"
                            }`}
                            title={isDone ? "Marcar pendiente" : "Marcar como hecha"}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        ) : (
                          <div
                            className={`mt-0.5 w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 ${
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
                              <Check className="w-4 h-4" />
                            )}
                          </div>
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-black border inline-flex items-center gap-1 ${meta.badgeCls}`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              {meta.label}
                            </span>
                            {t.source_type === "cuaderno" ? (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-black border bg-emerald-100 text-[#1E6B43] border-emerald-300 inline-flex items-center gap-1">
                                <BookOpen className="w-3.5 h-3.5" />
                                Cuaderno CUE
                              </span>
                            ) : t.source_type === "registro" ? (
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-black border ${
                                  t.pending_confirmation
                                    ? "bg-amber-100 text-amber-950 border-amber-300"
                                    : "bg-sky-100 text-sky-900 border-sky-300"
                                }`}
                              >
                                {t.pending_confirmation
                                  ? "Pendiente en Contar"
                                  : t.source_label}
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-stone-100 text-stone-700 border-stone-300">
                                Planing
                              </span>
                            )}
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-white border border-[#DFD6CC] text-[#4A1942]">
                              {t.parcel_group_name || "Todas las fincas"}
                            </span>
                            {t.planned_day && (
                              <span className="text-xs font-black text-stone-700">
                                Día {t.planned_day}
                              </span>
                            )}
                            {t.estimated_hours ? (
                              <span className="text-xs font-extrabold text-stone-700 inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-[#4A1942]" />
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
                          <p
                            className={`text-base font-black ${
                              isPlanned && isDone ? "line-through text-stone-500" : "text-stone-950"
                            }`}
                          >
                            {t.title}
                          </p>
                          {t.product_or_detail && (
                            <p className="text-sm font-bold text-stone-700">
                              Detalle: {t.product_or_detail}
                            </p>
                          )}
                          {t.notes && (
                            <p className="text-xs font-semibold text-stone-600">{t.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 no-print">
                        {isPlanned ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditTaskModal(t)}
                              className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t)}
                              className="min-h-[38px] px-3 rounded-xl bg-white hover:bg-[#B91C1C] hover:text-white border border-red-300 text-[#B91C1C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Eliminar
                            </button>
                          </>
                        ) : (
                          <Link
                            href={t.source_type === "cuaderno" ? "/cuaderno" : "/buzon"}
                            className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-[#4A1942] text-xs font-extrabold inline-flex items-center gap-1.5"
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
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modal Añadir / Editar tarea del planing */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4 no-print"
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

            {/* Atajos rápidos */}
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
                  Día orientativo (opcional)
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
