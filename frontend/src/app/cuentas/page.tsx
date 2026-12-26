"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  Inbox,
  Loader2,
  Mic,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type { CategoryKey, Parcel, Transaction } from "@/types/agro";
import {
  CATEGORY_LABELS,
  SOURCE_LABELS,
  formatDateShort,
  formatEuro,
  formatNumber,
} from "@/lib/format";
import { QuickConfirmCard } from "@/components/QuickConfirmCard";
import {
  ConfirmationModal,
  type ConfirmationModalData,
} from "@/components/ConfirmationModal";

type ActiveTab = "movimientos" | "nuevo" | "pendientes";

const EXPENSE_CATEGORIES: CategoryKey[] = [
  "abono",
  "fitosanitarios",
  "gasoil",
  "mano_de_obra",
  "maquinaria",
  "agua",
  "semillas",
  "arrendamiento",
  "seguro_agrario",
  "otros_gastos",
];

const INCOME_CATEGORIES: CategoryKey[] = [
  "venta_cosecha",
  "subvencion_pac",
  "otros_ingresos",
];

const MONTH_SHORT_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

const MONTH_FULL_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

interface GroupedFarm {
  key: string;
  name: string;
  primaryParcelId: number;
  parcelIds: number[];
  totalHa: number;
}

function roundStr(val: number | string | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || val === "") return "";
  const num = typeof val === "number" ? val : Number(String(val).trim().replace(",", "."));
  if (!Number.isFinite(num)) return "";
  const factor = Math.pow(10, decimals);
  return String(Math.round((num + Number.EPSILON) * factor) / factor);
}

export default function CuentasPage() {
  const { user, activeCompany } = useAuth();
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [confirmedTxs, setConfirmedTxs] = useState<Transaction[]>([]);
  const [pendingTxs, setPendingTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("movimientos");
  const initialTabResolvedRef = useRef(false);

  // Filtros globales (barra superior)
  const [yearFilter, setYearFilter] = useState<string>(String(new Date().getFullYear()));
  const [farmFilter, setFarmFilter] = useState<string>("todas");

  // Filtros de la lista de movimientos
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState<"todos" | "ingreso" | "gasto">("todos");
  const [categoryFilter, setCategoryFilter] = useState<string>("todas");
  const [monthFilter, setMonthFilter] = useState<string>("todos");

  // Estado de carga de facturas/Excel y mensajes
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmationModalData | null>(null);

  const docInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  // Formulario manual rápido (+ Añadir ingreso / gasto)
  const [formType, setFormType] = useState<"gasto" | "ingreso">("gasto");
  const [formAmount, setFormAmount] = useState("");
  const [formConcept, setFormConcept] = useState("");
  const [formCategory, setFormCategory] = useState<CategoryKey>("abono");
  const [formParcelId, setFormParcelId] = useState<string>("");
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [formEstimated, setFormEstimated] = useState(false);
  const [formHours, setFormHours] = useState("");
  const [savingForm, setSavingForm] = useState(false);

  // Modal de edición de movimiento
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editType, setEditType] = useState<"gasto" | "ingreso">("gasto");
  const [editAmount, setEditAmount] = useState("");
  const [editConcept, setEditConcept] = useState("");
  const [editCategory, setEditCategory] = useState<CategoryKey>("abono");
  const [editParcelId, setEditParcelId] = useState<string>("");
  const [editDate, setEditDate] = useState("");
  const [editEstimated, setEditEstimated] = useState(false);
  const [editHours, setEditHours] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  async function loadData(autoPickYear = false) {
    setLoading(true);
    try {
      const [pList, conf, pend] = await Promise.all([
        api.listParcels(),
        api.listTransactions({ status: "confirmado" }),
        api.listTransactions({ status: "pendiente" }),
      ]);
      setParcels(pList);
      setConfirmedTxs(conf);
      setPendingTxs(pend);

      if (autoPickYear) {
        const currentYear = String(new Date().getFullYear());
        const hasCurrentYear = conf.some((t) => t.tx_date.slice(0, 4) === currentYear);
        if (!hasCurrentYear && conf.length > 0) {
          setYearFilter("todos");
        } else {
          setYearFilter(currentYear);
        }
      }

      if (!initialTabResolvedRef.current && typeof window !== "undefined") {
        initialTabResolvedRef.current = true;
        const urlTab = new URLSearchParams(window.location.search).get("tab");
        if (urlTab === "pendientes" || urlTab === "nuevo" || urlTab === "movimientos") {
          setActiveTab(urlTab);
        } else if (pend.length > 0 && conf.length === 0) {
          setActiveTab("pendientes");
        }
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudieron cargar tus cuentas.",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    setFarmFilter("todas");
    void loadData(true);
  }, [user, activeCompany?.id]);

  // Agrupación de parcelas por nombre de finca
  const farmGroups = useMemo<GroupedFarm[]>(() => {
    const map = new Map<string, GroupedFarm>();
    for (const p of parcels) {
      const cleanName = p.name.trim();
      const key = cleanName.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.parcelIds.push(p.id);
        existing.totalHa += p.hectares;
      } else {
        map.set(key, {
          key,
          name: cleanName,
          primaryParcelId: p.id,
          parcelIds: [p.id],
          totalHa: p.hectares,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [parcels]);

  const availableYears = useMemo<string[]>(() => {
    const set = new Set<string>([String(new Date().getFullYear())]);
    for (const tx of confirmedTxs) {
      const yr = tx.tx_date?.slice(0, 4);
      if (yr && /^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [confirmedTxs]);

  const selectedFarmGroup = useMemo(
    () => farmGroups.find((g) => g.key === farmFilter) || null,
    [farmGroups, farmFilter]
  );

  const scopedHectares = useMemo(() => {
    if (selectedFarmGroup) return selectedFarmGroup.totalHa;
    return parcels.reduce((acc, p) => acc + (p.hectares || 0), 0);
  }, [parcels, selectedFarmGroup]);

  // Movimientos confirmados filtrados por Año y Finca (base para KPIs y gráficos)
  const scopedConfirmed = useMemo(() => {
    return confirmedTxs.filter((tx) => {
      if (yearFilter !== "todos" && tx.tx_date.slice(0, 4) !== yearFilter) {
        return false;
      }
      if (farmFilter === "generales") {
        return tx.parcel_id === null;
      }
      if (selectedFarmGroup) {
        return tx.parcel_id !== null && selectedFarmGroup.parcelIds.includes(tx.parcel_id);
      }
      return true;
    });
  }, [confirmedTxs, yearFilter, farmFilter, selectedFarmGroup]);

  // KPIs deterministas
  const kpis = useMemo(() => {
    let ingresos = 0;
    let ingresosCount = 0;
    let gastos = 0;
    let gastosCount = 0;
    for (const tx of scopedConfirmed) {
      if (tx.tx_type === "ingreso") {
        ingresos += tx.amount || 0;
        ingresosCount += 1;
      } else {
        gastos += tx.amount || 0;
        gastosCount += 1;
      }
    }
    const beneficio = ingresos - gastos;
    const margenPct = ingresos > 0 ? (beneficio / ingresos) * 100 : 0;
    const gastosPorHa = scopedHectares > 0 ? gastos / scopedHectares : 0;
    const beneficioPorHa = scopedHectares > 0 ? beneficio / scopedHectares : 0;
    return {
      ingresos,
      ingresosCount,
      gastos,
      gastosCount,
      beneficio,
      margenPct,
      gastosPorHa,
      beneficioPorHa,
    };
  }, [scopedConfirmed, scopedHectares]);

  // Evolución mensual (12 meses) para el ámbito elegido
  const monthlyChart = useMemo(() => {
    const buckets = MONTH_SHORT_ES.map((label, idx) => ({
      monthNum: String(idx + 1).padStart(2, "0"),
      label,
      fullLabel: MONTH_FULL_ES[idx],
      ingresos: 0,
      gastos: 0,
    }));
    for (const tx of scopedConfirmed) {
      const mStr = tx.tx_date?.slice(5, 7);
      const mIdx = Number(mStr) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        if (tx.tx_type === "ingreso") buckets[mIdx].ingresos += tx.amount || 0;
        else buckets[mIdx].gastos += tx.amount || 0;
      }
    }
    const maxVal = Math.max(1, ...buckets.map((b) => Math.max(b.ingresos, b.gastos)));
    return { buckets, maxVal };
  }, [scopedConfirmed]);

  // Desglose por categoría de gasto ("¿En qué se va el dinero?")
  const expenseCategoriesBreakdown = useMemo(() => {
    const map = new Map<CategoryKey, { total: number; count: number }>();
    let totalGasto = 0;
    for (const tx of scopedConfirmed) {
      if (tx.tx_type !== "gasto" || (tx.amount || 0) <= 0) continue;
      totalGasto += tx.amount;
      const cur = map.get(tx.category) || { total: 0, count: 0 };
      cur.total += tx.amount;
      cur.count += 1;
      map.set(tx.category, cur);
    }
    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        label: CATEGORY_LABELS[category] || category,
        total: info.total,
        count: info.count,
        sharePct: totalGasto > 0 ? (info.total / totalGasto) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [scopedConfirmed]);

  // Lista final de movimientos tras búsqueda y filtros secundarios
  const filteredMovements = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return scopedConfirmed.filter((tx) => {
      if (typeFilter !== "todos" && tx.tx_type !== typeFilter) return false;
      if (categoryFilter !== "todas" && tx.category !== categoryFilter) return false;
      if (monthFilter !== "todos" && tx.tx_date.slice(5, 7) !== monthFilter) return false;
      if (q) {
        const catLabel = (CATEGORY_LABELS[tx.category] || tx.category).toLowerCase();
        const parcelLabel = (tx.parcel_name || "para todas").toLowerCase();
        if (
          !tx.concept.toLowerCase().includes(q) &&
          !catLabel.includes(q) &&
          !parcelLabel.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [scopedConfirmed, typeFilter, categoryFilter, monthFilter, searchText]);

  const hasSecondaryFilters =
    typeFilter !== "todos" ||
    categoryFilter !== "todas" ||
    monthFilter !== "todos" ||
    searchText.trim() !== "";

  function handleFormTypeChange(nextType: "gasto" | "ingreso") {
    setFormType(nextType);
    const allowed = nextType === "ingreso" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(formCategory)) {
      setFormCategory(allowed[0]);
    }
  }

  function handleEditTypeChange(nextType: "gasto" | "ingreso") {
    setEditType(nextType);
    const allowed = nextType === "ingreso" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!allowed.includes(editCategory)) {
      setEditCategory(allowed[0]);
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = Number((formAmount || "0").replace(",", "."));
    const parsedHours = formHours.trim() ? Number(formHours.replace(",", ".")) : null;
    if (!formConcept.trim()) {
      setFeedback({ type: "error", text: "Escribe un concepto para guardar el movimiento." });
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setFeedback({ type: "error", text: "Indica un importe válido (0 o mayor)." });
      return;
    }
    if (parsedAmount === 0 && (!parsedHours || parsedHours <= 0)) {
      setFeedback({
        type: "error",
        text: "Indica un importe en euros o las horas de trabajo.",
      });
      return;
    }

    setSavingForm(true);
    setFeedback(null);
    try {
      await api.createTransaction({
        tx_date: formDate,
        concept: formConcept.trim(),
        tx_type: formType,
        category: formCategory,
        amount: Math.round(parsedAmount * 100) / 100,
        parcel_id: formParcelId ? Number(formParcelId) : null,
        status: "confirmado",
        source: "manual",
        is_estimated: formEstimated,
        labor_hours:
          parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0
            ? Math.round(parsedHours * 100) / 100
            : null,
      });

      const typeWord = formType === "ingreso" ? "Ingreso" : "Gasto";
      setFeedback({
        type: "success",
        text: `${typeWord} guardado y confirmado: «${formConcept.trim()}» (${formatEuro(
          parsedAmount,
          Number.isInteger(parsedAmount) ? 0 : 2
        )}). Si corresponde a labor, tratamiento, abono, riego o cosecha, también aparece en Cuaderno y Planing.`,
      });
      setFormAmount("");
      setFormConcept("");
      setFormHours("");
      setFormEstimated(false);
      await loadData(false);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo guardar el movimiento.",
      });
    } finally {
      setSavingForm(false);
    }
  }

  async function handleDocumentFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusyMessage(`Leyendo factura o documento «${file.name}» con IA...`);
    setFeedback(null);
    try {
      const res = await api.ingestDocument(file);
      setFeedback({ type: res.warning ? "warning" : "success", text: res.summary });
      setConfirmModal({
        id: Date.now(),
        kind: "photo",
        title: "Documento leído · Listo para confirmar",
        message: res.summary,
      });
      await loadData(false);
      setActiveTab("pendientes");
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
    setBusyMessage(`Importando hoja «${file.name}»...`);
    setFeedback(null);
    try {
      const res = await api.ingestSpreadsheet(file);
      setFeedback({
        type: res.warning ? "warning" : "success",
        text: res.warning ? `${res.summary} ${res.warning}` : res.summary,
      });
      await loadData(false);
      setActiveTab("pendientes");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo importar el Excel/CSV.",
      });
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleConfirmPending(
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
      text: "Confirmado y guardado en tus cuentas. Las labores y tratamientos se incorporan también al Cuaderno Digital y al Planing.",
    });
    await loadData(false);
  }

  async function handleDiscardPending(id: number) {
    await api.deleteTransaction(id);
    await loadData(false);
  }

  function openEditModal(tx: Transaction) {
    setEditError(null);
    setEditingTx(tx);
    setEditType(tx.tx_type);
    setEditAmount(roundStr(tx.amount, 2));
    setEditConcept(tx.concept);
    setEditCategory(tx.category);
    if (tx.parcel_id !== null) {
      const matchedGroup = farmGroups.find((g) => g.parcelIds.includes(tx.parcel_id as number));
      setEditParcelId(String(matchedGroup ? matchedGroup.primaryParcelId : tx.parcel_id));
    } else {
      setEditParcelId("");
    }
    setEditDate(tx.tx_date.slice(0, 10));
    setEditEstimated(Boolean(tx.is_estimated));
    setEditHours(tx.labor_hours ? roundStr(tx.labor_hours, 2) : "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingTx) return;
    const parsedAmount = Number((editAmount || "0").replace(",", "."));
    const parsedHours = editHours.trim() ? Number(editHours.replace(",", ".")) : null;
    if (!editConcept.trim() || !Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setEditError("Revisa el concepto y el importe antes de guardar.");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      await api.updateTransaction(editingTx.id, {
        tx_date: editDate,
        concept: editConcept.trim(),
        tx_type: editType,
        category: editCategory,
        amount: Math.round(parsedAmount * 100) / 100,
        parcel_id: editParcelId ? Number(editParcelId) : null,
        is_estimated: editEstimated,
        labor_hours:
          parsedHours !== null && Number.isFinite(parsedHours) && parsedHours > 0
            ? Math.round(parsedHours * 100) / 100
            : null,
      });
      setEditingTx(null);
      setFeedback({ type: "success", text: "Movimiento actualizado correctamente." });
      await loadData(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "No se pudieron guardar los cambios.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteConfirmed(tx: Transaction) {
    if (!window.confirm(`¿Eliminar el movimiento «${tx.concept}»?`)) return;
    try {
      await api.deleteTransaction(tx.id);
      setFeedback({ type: "success", text: `Movimiento «${tx.concept}» eliminado.` });
      await loadData(false);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "No se pudo eliminar el movimiento.",
      });
    }
  }

  function handleExportCsv() {
    const rows = activeTab === "movimientos" ? filteredMovements : scopedConfirmed;
    const headers = [
      "Fecha",
      "Tipo",
      "Concepto",
      "Categoría",
      "Finca",
      "Importe (€)",
      "Horas",
      "Dato",
      "Origen",
    ];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      headers.map(esc).join(";"),
      ...rows.map((tx) =>
        [
          formatDateShort(tx.tx_date),
          tx.tx_type === "ingreso" ? "Ingreso" : "Gasto",
          tx.concept,
          CATEGORY_LABELS[tx.category] || tx.category,
          tx.parcel_name || "Todas las fincas",
          String(tx.tx_type === "ingreso" ? tx.amount : -tx.amount).replace(".", ","),
          tx.labor_hours ? String(tx.labor_hours).replace(".", ",") : "",
          tx.is_estimated ? "Estimado" : "Dato real",
          SOURCE_LABELS[tx.source] || tx.source,
        ]
          .map(esc)
          .join(";")
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const suffix = yearFilter === "todos" ? "historico" : yearFilter;
    a.download = `cuentas_agrocopiloto_${suffix}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  }

  const formAllowedCategories =
    formType === "ingreso" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const editAllowedCategories =
    editType === "ingreso" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Cabecera */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-sm font-extrabold text-[#4A1942] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Inicio
          </Link>
          <h2 className="text-3xl font-black text-stone-950 flex items-center gap-2 mt-0.5">
            <Wallet className="w-8 h-8 text-[#4A1942]" />
            Cuentas (Ingresos y Gastos)
          </h2>
          <p className="text-sm sm:text-base text-stone-700 font-semibold">
            Introduce y sigue todo el dinero que entra y sale de tu explotación en un único sitio.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("nuevo")}
            className="min-h-[46px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4 text-[#F2C94C]" />
            Añadir ingreso / gasto
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={scopedConfirmed.length === 0}
            className="min-h-[46px] px-4 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Descargar Excel (.csv) listo para tu gestoría"
          >
            <Download className="w-4 h-4" />
            Exportar Excel
          </button>
        </div>
      </section>

      {/* Barra superior de filtros por Año y Finca */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="flex items-center gap-2">
            <label htmlFor="cuentas-year" className="text-xs font-extrabold uppercase text-stone-600">
              Campaña
            </label>
            <select
              id="cuentas-year"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setMonthFilter("todos");
              }}
              className="min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-[#FAF8F5] font-extrabold text-sm text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer"
            >
              <option value="todos">Todos los años</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Año {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="cuentas-farm" className="text-xs font-extrabold uppercase text-stone-600">
              Finca
            </label>
            <select
              id="cuentas-farm"
              value={farmFilter}
              onChange={(e) => setFarmFilter(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-[#FAF8F5] font-extrabold text-sm text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer max-w-[230px]"
            >
              <option value="todas">Todas las fincas</option>
              <option value="generales">Generales (sin finca)</option>
              {farmGroups.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name} ({formatNumber(g.totalHa, 2)} ha)
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-xs font-bold text-stone-600">
          {scopedConfirmed.length} apunte(s) confirmado(s)
          {scopedHectares > 0 ? ` · ${formatNumber(scopedHectares, 2)} ha` : ""}
        </p>
      </section>

      {/* 4 Tarjetas KPI */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setActiveTab("movimientos");
            setTypeFilter("ingreso");
          }}
          className="bg-white hover:bg-emerald-50/70 border-2 border-[#DFD6CC] rounded-2xl p-4 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#1E6B43] flex items-center gap-1">
            <ArrowUpCircle className="w-4 h-4" />
            Ingresos
          </p>
          <p className="text-2xl sm:text-3xl font-black text-stone-950 mt-1">
            {formatEuro(kpis.ingresos)}
          </p>
          <p className="text-xs font-bold text-stone-600 mt-1">
            {kpis.ingresosCount} {kpis.ingresosCount === 1 ? "cobro" : "cobros"}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("movimientos");
            setTypeFilter("gasto");
          }}
          className="bg-white hover:bg-red-50/70 border-2 border-[#DFD6CC] rounded-2xl p-4 text-left cursor-pointer transition-colors"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#B91C1C] flex items-center gap-1">
            <ArrowDownCircle className="w-4 h-4" />
            Gastos
          </p>
          <p className="text-2xl sm:text-3xl font-black text-stone-950 mt-1">
            {formatEuro(kpis.gastos)}
          </p>
          <p className="text-xs font-bold text-stone-600 mt-1">
            {scopedHectares > 0
              ? `${formatEuro(kpis.gastosPorHa)}/ha · ${kpis.gastosCount} apuntes`
              : `${kpis.gastosCount} apuntes`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab("movimientos");
            setTypeFilter("todos");
          }}
          className="bg-[#4A1942] hover:bg-[#381132] text-white rounded-2xl p-4 text-left cursor-pointer shadow-sm transition-colors"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#F2C94C] flex items-center gap-1">
            <TrendingUp className="w-4 h-4" />
            Beneficio limpio
          </p>
          <p
            className={`text-2xl sm:text-3xl font-black mt-1 ${
              kpis.beneficio < 0 ? "text-red-200" : "text-white"
            }`}
          >
            {formatEuro(kpis.beneficio)}
          </p>
          <p className="text-xs font-bold text-purple-100 mt-1">
            {scopedHectares > 0 ? `${formatEuro(kpis.beneficioPorHa)}/ha` : "Total filtrado"}
            {kpis.ingresos > 0 ? ` · Margen ${formatNumber(kpis.margenPct, 0)}%` : ""}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("pendientes")}
          className={`rounded-2xl p-4 text-left cursor-pointer border-2 transition-colors ${
            pendingTxs.length > 0
              ? "bg-[#FEF9E7] hover:bg-[#FDF2C8] border-[#E5C158]"
              : "bg-white hover:bg-[#FAF8F5] border-[#DFD6CC]"
          }`}
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#4A1942] flex items-center gap-1">
            <Inbox className="w-4 h-4" />
            Pendientes
          </p>
          <p className="text-2xl sm:text-3xl font-black text-stone-950 mt-1">
            {pendingTxs.length}
          </p>
          <p className="text-xs font-bold text-stone-600 mt-1">
            {pendingTxs.length > 0 ? "Pulsa para confirmar →" : "Todo al día"}
          </p>
        </button>
      </section>

      {/* Mensajes de estado */}
      {busyMessage && (
        <div className="bg-[#F3EFEA] border-2 border-[#4A1942] rounded-2xl p-4 flex items-center gap-3 text-[#4A1942] font-extrabold">
          <Loader2 className="w-6 h-6 animate-spin shrink-0" />
          <span>{busyMessage}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl p-4 border-2 flex items-start justify-between gap-3 font-bold text-sm sm:text-base ${
            feedback.type === "error"
              ? "bg-red-50 border-red-400 text-red-950"
              : feedback.type === "warning"
              ? "bg-[#FEF9E7] border-[#E5C158] text-stone-950"
              : "bg-emerald-50 border-[#1E6B43] text-emerald-950"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 text-[#1E6B43] mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 shrink-0 text-[#B91C1C] mt-0.5" />
            )}
            <p>{feedback.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar aviso"
            className="text-xs font-black underline shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* 3 Pestañas internas */}
      <div className="flex flex-wrap gap-2 bg-white border-2 border-[#DFD6CC] rounded-2xl p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("movimientos")}
          className={`flex-1 min-w-[140px] min-h-[46px] px-4 rounded-xl font-black text-sm transition-colors cursor-pointer ${
            activeTab === "movimientos"
              ? "bg-[#4A1942] text-white shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          Movimientos ({scopedConfirmed.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("nuevo")}
          className={`flex-1 min-w-[160px] min-h-[46px] px-4 rounded-xl font-black text-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
            activeTab === "nuevo"
              ? "bg-[#1E6B43] text-white shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          <Plus className="w-4 h-4" />
          Añadir ingreso / gasto
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("pendientes")}
          className={`flex-1 min-w-[150px] min-h-[46px] px-4 rounded-xl font-black text-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
            activeTab === "pendientes"
              ? "bg-[#F2C94C] text-[#381132] shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          <Inbox className="w-4 h-4" />
          Pendientes ({pendingTxs.length})
        </button>
      </div>

      {/* ===================================================================== */}
      {/* PESTAÑA 1: MOVIMIENTOS (SEGUIMIENTO)                                   */}
      {/* ===================================================================== */}
      {activeTab === "movimientos" && (
        <div className="space-y-6">
          {/* Buscador y filtros secundarios */}
          <section className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Buscar concepto o finca..."
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border-2 border-[#DFD6CC] bg-[#FAF8F5] text-sm font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filtrar por tipo"
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as "todos" | "ingreso" | "gasto")
                }
                className="min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer"
              >
                <option value="todos">Todos (Ingresos y Gastos)</option>
                <option value="ingreso">Solo Ingresos</option>
                <option value="gasto">Solo Gastos</option>
              </select>

              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer"
              >
                <option value="todas">Todas las categorías</option>
                {(Object.entries(CATEGORY_LABELS) as [CategoryKey, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  )
                )}
              </select>

              <select
                aria-label="Filtrar por mes"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-extrabold text-stone-900 focus:border-[#4A1942] focus:outline-none cursor-pointer"
              >
                <option value="todos">Todos los meses</option>
                {MONTH_FULL_ES.map((mName, idx) => {
                  const val = String(idx + 1).padStart(2, "0");
                  return (
                    <option key={val} value={val}>
                      {mName}
                    </option>
                  );
                })}
              </select>
            </div>

            {hasSecondaryFilters && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-stone-700 pt-1">
                <span className="inline-flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5 text-[#4A1942]" />
                  Mostrando {filteredMovements.length} de {scopedConfirmed.length} movimientos
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchText("");
                    setTypeFilter("todos");
                    setCategoryFilter("todas");
                    setMonthFilter("todos");
                  }}
                  className="font-black text-[#4A1942] hover:underline cursor-pointer"
                >
                  Limpiar filtros
                </button>
              </div>
            )}
          </section>

          {/* Listado de movimientos */}
          <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-sm">
            {loading ? (
              <div className="p-10 flex items-center justify-center gap-2.5 text-stone-700 font-bold">
                <Loader2 className="w-6 h-6 animate-spin text-[#4A1942]" />
                Cargando movimientos...
              </div>
            ) : filteredMovements.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-base font-extrabold text-stone-700">
                  No hay movimientos con los filtros seleccionados.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("nuevo")}
                  className="min-h-[46px] px-5 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#F2C94C]" />
                  Añadir primer ingreso o gasto
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEAE3]">
                {filteredMovements.map((tx) => (
                  <div
                    key={tx.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F5]/70 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-stone-700 bg-[#FAF8F5] border border-[#DFD6CC] px-2 py-0.5 rounded-md">
                          {formatDateShort(tx.tx_date)}
                        </span>
                        <span
                          className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                            tx.tx_type === "ingreso"
                              ? "bg-emerald-100 text-[#1E6B43]"
                              : "bg-red-50 text-[#B91C1C]"
                          }`}
                        >
                          {tx.tx_type === "ingreso" ? "Ingreso" : "Gasto"}
                        </span>
                        <span
                          className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                            tx.is_estimated
                              ? "bg-[#FEF9E7] text-amber-900 border border-[#E5C158]"
                              : "bg-stone-100 text-stone-700"
                          }`}
                        >
                          {tx.is_estimated ? "Estimado" : "Dato real"}
                        </span>
                      </div>
                      <p className="font-black text-stone-950 text-base break-words">
                        {tx.concept}
                      </p>
                      <p className="text-xs sm:text-sm text-stone-600 font-semibold">
                        {CATEGORY_LABELS[tx.category] || tx.category} ·{" "}
                        {tx.parcel_name || "Todas las fincas"}
                        {tx.labor_hours ? ` · ${formatNumber(tx.labor_hours, 1)} h` : ""} ·{" "}
                        {SOURCE_LABELS[tx.source] || tx.source}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={`text-lg sm:text-xl font-black tabular-nums ${
                          tx.amount === 0
                            ? "text-[#4A1942]"
                            : tx.tx_type === "ingreso"
                            ? "text-[#1E6B43]"
                            : "text-[#B91C1C]"
                        }`}
                      >
                        {tx.amount > 0
                          ? `${tx.tx_type === "ingreso" ? "+" : "-"}${formatEuro(
                              tx.amount,
                              Number.isInteger(tx.amount) ? 0 : 2
                            )}`
                          : `${formatNumber(tx.labor_hours || 0, 1)} h`}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(tx)}
                          title="Editar movimiento"
                          className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConfirmed(tx)}
                          title="Eliminar movimiento"
                          className="min-h-[36px] px-2.5 rounded-lg bg-white hover:bg-[#B91C1C] hover:text-white border border-red-200 text-[#B91C1C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Evolución mensual: Ingresos vs Gastos */}
          {scopedConfirmed.length > 0 && (
            <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-stone-950">
                    Evolución mensual ({yearFilter === "todos" ? "Todos los años" : `Año ${yearFilter}`})
                  </h3>
                  <p className="text-xs sm:text-sm font-semibold text-stone-600">
                    Pulsa en cualquier mes para filtrar la lista de movimientos de arriba.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs font-extrabold">
                  <span className="inline-flex items-center gap-1.5 text-[#1E6B43]">
                    <span className="w-3 h-3 rounded-sm bg-[#1E6B43] inline-block" />
                    Ingresos
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#B91C1C]">
                    <span className="w-3 h-3 rounded-sm bg-[#B91C1C] inline-block" />
                    Gastos
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-1 sm:gap-2 items-end h-40 pt-3">
                {monthlyChart.buckets.map((b) => {
                  const ingH =
                    b.ingresos > 0
                      ? Math.max(8, Math.round((b.ingresos / monthlyChart.maxVal) * 100))
                      : 0;
                  const gasH =
                    b.gastos > 0
                      ? Math.max(8, Math.round((b.gastos / monthlyChart.maxVal) * 100))
                      : 0;
                  const isActive = monthFilter === b.monthNum;
                  return (
                    <button
                      key={b.monthNum}
                      type="button"
                      onClick={() =>
                        setMonthFilter((prev) => (prev === b.monthNum ? "todos" : b.monthNum))
                      }
                      title={`${b.fullLabel}: Ingresos ${formatEuro(b.ingresos)} · Gastos ${formatEuro(b.gastos)}`}
                      className={`flex flex-col items-center justify-end h-full gap-1 rounded-xl p-1 cursor-pointer transition-colors ${
                        isActive ? "bg-[#FEF9E7] ring-2 ring-[#4A1942]" : "hover:bg-[#FAF8F5]"
                      }`}
                    >
                      <div className="flex items-end justify-center gap-0.5 w-full flex-1">
                        <div
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#1E6B43] transition-all"
                          style={{ height: `${ingH}%` }}
                        />
                        <div
                          className="w-2.5 sm:w-3.5 rounded-t bg-[#B91C1C] transition-all"
                          style={{ height: `${gasH}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-extrabold text-stone-700">
                        {b.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* ¿En qué se va el dinero? (Desglose por categoría de gasto) */}
          {expenseCategoriesBreakdown.length > 0 && (
            <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-stone-950">
                    ¿En qué se va el dinero?
                  </h3>
                  <p className="text-xs sm:text-sm font-semibold text-stone-600">
                    Pulsa cualquier partida para filtrar sus apuntes.
                  </p>
                </div>
                {categoryFilter !== "todas" && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("todas")}
                    className="text-xs font-black text-[#4A1942] hover:underline cursor-pointer"
                  >
                    Ver todas las partidas
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {expenseCategoriesBreakdown.map((cat) => {
                  const selected = categoryFilter === cat.category;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => {
                        if (selected) {
                          setCategoryFilter("todas");
                        } else {
                          setTypeFilter("gasto");
                          setCategoryFilter(cat.category);
                        }
                      }}
                      className={`p-3.5 rounded-2xl border-2 text-left space-y-2 cursor-pointer transition-colors ${
                        selected
                          ? "border-[#4A1942] bg-[#FEF9E7]"
                          : "border-[#EFEAE3] hover:border-[#4A1942] bg-[#FAF8F5]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-stone-950">{cat.label}</span>
                        <span className="font-black text-[#B91C1C]">
                          {formatEuro(cat.total)}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-[#E7E0D8] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#4A1942] rounded-full"
                          style={{ width: `${Math.min(100, Math.max(5, cat.sharePct))}%` }}
                        />
                      </div>
                      <p className="text-xs font-bold text-stone-600">
                        {cat.count} {cat.count === 1 ? "apunte" : "apuntes"} ·{" "}
                        {formatNumber(cat.sharePct, 1)}% del gasto
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 2: + AÑADIR INGRESO / GASTO                                   */}
      {/* ===================================================================== */}
      {activeTab === "nuevo" && (
        <div className="space-y-6">
          {/* Formulario manual rápido */}
          <form
            onSubmit={handleManualSubmit}
            className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm"
          >
            <div>
              <h3 className="text-xl font-black text-stone-950">
                Nuevo movimiento manual
              </h3>
              <p className="text-sm font-semibold text-stone-600">
                Elige si es gasto o ingreso, pon el importe y guarda al instante.
              </p>
            </div>

            {/* Selector grande Gasto / Ingreso */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleFormTypeChange("gasto")}
                className={`min-h-[58px] rounded-2xl border-2 font-black text-base flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  formType === "gasto"
                    ? "bg-[#B91C1C] text-white border-[#991B1B] shadow-sm"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-red-50"
                }`}
              >
                <ArrowDownCircle className="w-5 h-5" />
                Gasto (sale dinero)
              </button>
              <button
                type="button"
                onClick={() => handleFormTypeChange("ingreso")}
                className={`min-h-[58px] rounded-2xl border-2 font-black text-base flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  formType === "ingreso"
                    ? "bg-[#1E6B43] text-white border-[#14532D] shadow-sm"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC] hover:bg-emerald-50"
                }`}
              >
                <ArrowUpCircle className="w-5 h-5" />
                Ingreso (entra dinero)
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Importe (€) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="Ej: 480,50"
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  onBlur={() => setFormAmount((v) => roundStr(v, 2))}
                  className="w-full min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] text-xl font-black text-stone-950 focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Fecha *
                </label>
                <input
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full min-h-[50px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Concepto *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  placeholder={
                    formType === "ingreso"
                      ? "Ej: Entrega de pistacho en cooperativa / Pago PAC"
                      : "Ej: Factura abono NPK / Gasoil tractor / Jornales poda"
                  }
                  value={formConcept}
                  onChange={(e) => setFormConcept(e.target.value)}
                  className="w-full min-h-[50px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Categoría
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as CategoryKey)}
                  className="w-full min-h-[50px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                >
                  {formAllowedCategories.map((catKey) => (
                    <option key={catKey} value={catKey}>
                      {CATEGORY_LABELS[catKey]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Finca
                </label>
                <select
                  value={formParcelId}
                  onChange={(e) => setFormParcelId(e.target.value)}
                  className="w-full min-h-[50px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                >
                  <option value="">Para todas las fincas</option>
                  {farmGroups.map((g) => (
                    <option key={g.primaryParcelId} value={String(g.primaryParcelId)}>
                      {g.name} ({formatNumber(g.totalHa, 2)} ha)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#4A1942]" />
                  Horas de trabajo (opcional)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="Ej: 4"
                  value={formHours}
                  onChange={(e) => setFormHours(e.target.value)}
                  className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-base font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-extrabold text-stone-800 mb-1">
                  Fiabilidad del dato
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormEstimated(false)}
                    className={`min-h-[48px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
                      !formEstimated
                        ? "bg-[#1E6B43] text-white border-[#1E6B43]"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    Dato real
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormEstimated(true)}
                    className={`min-h-[48px] rounded-xl font-extrabold text-sm border-2 cursor-pointer ${
                      formEstimated
                        ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C]"
                        : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                    }`}
                  >
                    Estimado
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingForm}
              className="w-full min-h-[56px] px-6 rounded-2xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {savingForm ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Check className="w-6 h-6" />
              )}
              {savingForm
                ? "Guardando..."
                : formType === "ingreso"
                ? "Guardar ingreso"
                : "Guardar gasto"}
            </button>
          </form>

          {/* Captura automática de documentos (sin duplicar micrófono de Inicio) */}
          <section className="space-y-3">
            <h3 className="text-lg font-black text-stone-950">
              O importa tus facturas automáticamente
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <div className="mt-2">
                  <p className="text-lg font-extrabold">Foto o PDF de factura</p>
                  <p className="text-xs font-semibold text-stone-600">
                    La IA lee importe, fecha y concepto para que solo tengas que confirmar.
                  </p>
                </div>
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
                <div className="mt-2">
                  <p className="text-lg font-extrabold">Subir Excel o CSV</p>
                  <p className="text-xs font-semibold text-stone-700">
                    Importa varias filas a la vez desde tu hoja de cálculo sin formato fijo.
                  </p>
                </div>
              </button>
            </div>

            <div className="bg-[#FAF8F5] border border-[#DFD6CC] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-stone-700">
              <span className="inline-flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#4A1942] shrink-0" />
                ¿Prefieres dictarlo por voz? Hazlo directamente con el botón «Dime..» en Inicio.
              </span>
              <Link href="/" className="font-black text-[#4A1942] hover:underline shrink-0">
                Ir a Inicio →
              </Link>
            </div>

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
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 3: PENDIENTES DE CONFIRMAR                                    */}
      {/* ===================================================================== */}
      {activeTab === "pendientes" && (
        <section className="space-y-4">
          {pendingTxs.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-[#DFD6CC] rounded-3xl p-8 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-[#1E6B43] mx-auto" />
              <p className="text-lg font-black text-stone-950">
                No tienes nada pendiente de confirmar
              </p>
              <p className="text-sm font-semibold text-stone-600">
                Cuando subas una factura, un Excel o dictes una nota, aparecerá aquí para que la revises antes de guardarla.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("nuevo")}
                className="min-h-[46px] px-5 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#F2C94C]" />
                Añadir ingreso / gasto o subir factura
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingTxs.map((tx) => (
                <QuickConfirmCard
                  key={tx.id}
                  tx={tx}
                  parcels={parcels}
                  onConfirm={handleConfirmPending}
                  onDiscard={handleDiscardPending}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal de edición de movimiento */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!savingEdit) setEditingTx(null);
          }}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 max-w-lg w-full max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-[#4A1942]" />
                Editar movimiento
              </h3>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingTx(null)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-xl bg-[#FAF8F5] hover:bg-stone-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleEditTypeChange("gasto")}
                className={`min-h-[46px] rounded-xl font-black text-sm border-2 cursor-pointer ${
                  editType === "gasto"
                    ? "bg-[#B91C1C] text-white border-[#991B1B]"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                }`}
              >
                Gasto
              </button>
              <button
                type="button"
                onClick={() => handleEditTypeChange("ingreso")}
                className={`min-h-[46px] rounded-xl font-black text-sm border-2 cursor-pointer ${
                  editType === "ingreso"
                    ? "bg-[#1E6B43] text-white border-[#14532D]"
                    : "bg-[#FAF8F5] text-stone-800 border-[#DFD6CC]"
                }`}
              >
                Ingreso
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Concepto *
                </label>
                <input
                  type="text"
                  required
                  value={editConcept}
                  onChange={(e) => setEditConcept(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Importe (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-black"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Fecha
                </label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Categoría
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as CategoryKey)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                >
                  {editAllowedCategories.map((catKey) => (
                    <option key={catKey} value={catKey}>
                      {CATEGORY_LABELS[catKey]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Finca
                </label>
                <select
                  value={editParcelId}
                  onChange={(e) => setEditParcelId(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                >
                  <option value="">Todas las fincas</option>
                  {farmGroups.map((g) => (
                    <option key={g.primaryParcelId} value={String(g.primaryParcelId)}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Horas (opcional)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={editHours}
                  onChange={(e) => setEditHours(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-stone-700 mb-1">
                  Tipo de dato
                </label>
                <select
                  value={editEstimated ? "estimado" : "real"}
                  onChange={(e) => setEditEstimated(e.target.value === "estimado")}
                  className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                >
                  <option value="real">Dato real</option>
                  <option value="estimado">Estimado</option>
                </select>
              </div>
            </div>

            {editError && (
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                {editError}
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={savingEdit}
                className="flex-1 min-h-[50px] rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {savingEdit ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                {savingEdit ? "Guardando..." : "Guardar cambios"}
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingTx(null)}
                className="min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-stone-800 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationModal
        modal={confirmModal}
        durationMs={2000}
        onClose={() => setConfirmModal(null)}
      />
    </div>
  );
}
