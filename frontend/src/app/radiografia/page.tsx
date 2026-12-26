"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudSun,
  Download,
  Layers,
  Loader2,
  MapPinned,
  Pencil,
  Plus,
  RotateCcw,
  Settings2,
  Sprout,
  Trash2,
  Wallet,
  Wrench,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type {
  FarmOverviewResponse,
  FarmProfile,
  ParcelActivitiesSummary,
  ParcelOverview,
  PlannedTask,
  SigpacRecinto,
  Transaction,
} from "@/types/agro";
import { formatEuro, formatNumber } from "@/lib/format";
import { TraceabilityDrawer } from "@/components/TraceabilityDrawer";
import { ParcelActivitiesDrawer } from "@/components/ParcelActivitiesDrawer";
import { SigpacMap } from "@/components/SigpacMap";
import { SigpacImportPanel } from "@/components/SigpacImportPanel";
import { ParcelWeatherCard } from "@/components/ParcelWeatherCard";

interface ParcelGroup {
  key: string;
  name: string;
  parcels: ParcelOverview[];
  hectares: number;
  dinero_limpio: number;
  dinero_limpio_por_ha: number;
  data_quality: "real" | "estimado";
  crop_types: string[];
  transaction_ids: number[];
}

type RenameTarget =
  | { mode: "single"; parcel: ParcelOverview }
  | { mode: "group"; groupName: string; parcels: ParcelOverview[] };

type FincasTab = "parcelas" | "horas" | "tiempo";

export default function TuExplotacionPage() {
  const { user, activeCompany } = useAuth();
  const [overview, setOverview] = useState<FarmOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FincasTab>("parcelas");
  const [showAdvancedData, setShowAdvancedData] = useState(false);

  // Previsión del tiempo agrícola y parcela(s) seleccionada(s) en el visor SIGPAC
  const [weatherParcelId, setWeatherParcelId] = useState<number | null>(null);
  const [selectedParcelIds, setSelectedParcelIds] = useState<number[]>([]);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  // Vista agrupada por nombre identificativo y grupos desplegados
  const [groupByName, setGroupByName] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  // Modal de renombrar / denominar parcela o grupo
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameCrop, setRenameCrop] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  // Modal para agrupar varias parcelas bajo el mismo nombre
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupCandidateIds, setGroupCandidateIds] = useState<number[]>([]);
  const [groupNewName, setGroupNewName] = useState("");
  const [groupingSaving, setGroupingSaving] = useState(false);
  const [groupingError, setGroupingError] = useState<string | null>(null);

  // Integración SIGPAC + Mapa satélite PNOA (selección por toque activa desde el primer momento)
  const [showSigpacPanel, setShowSigpacPanel] = useState(false);
  const [sigpacPickMode, setSigpacPickMode] = useState(true);
  const [sigpacRecintos, setSigpacRecintos] = useState<SigpacRecinto[]>([]);
  const [sigpacPointLoading, setSigpacPointLoading] = useState(false);
  const [sigpacPointError, setSigpacPointError] = useState<string | null>(null);

  // Trazabilidad (cuentas)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState("");
  const [drawerSubtitle, setDrawerSubtitle] = useState("");
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTxs, setDrawerTxs] = useState<Transaction[]>([]);

  // Labores y tratamientos por parcela (Cuaderno + Planing)
  const [activitiesDrawerOpen, setActivitiesDrawerOpen] = useState(false);
  const [activitiesTitle, setActivitiesTitle] = useState("");
  const [activitiesSubtitle, setActivitiesSubtitle] = useState("");
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesItems, setActivitiesItems] = useState<PlannedTask[]>([]);
  const [activitiesSummary, setActivitiesSummary] = useState<ParcelActivitiesSummary | null>(null);

  // Nueva parcela
  const [showParcelForm, setShowParcelForm] = useState(false);
  const [newParcel, setNewParcel] = useState({
    name: "",
    crop_type: "",
    hectares: "4",
    irrigation_type: "secano",
  });

  // Edición de perfil económico y horas libres
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileDraft, setProfileDraft] = useState<Partial<FarmProfile>>({});
  const [profileSaving, setProfileSaving] = useState(false);

  // Eliminación de parcela con confirmación
  const [parcelToDelete, setParcelToDelete] = useState<ParcelOverview | null>(null);
  const [deletingParcel, setDeletingParcel] = useState(false);
  const [deleteParcelError, setDeleteParcelError] = useState<string | null>(null);
  const [parcelNotice, setParcelNotice] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const ov = await api.getOverview();
      setOverview(ov);
      setProfileDraft(ov.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron cargar tus cuentas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;
    setSelectedParcelIds([]);
    setWeatherParcelId(null);
    refresh();
  }, [user, activeCompany?.id]);

  useEffect(() => {
    if (!parcelToDelete && !renameTarget && !showGroupModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (parcelToDelete && !deletingParcel) setParcelToDelete(null);
        if (renameTarget && !renaming) setRenameTarget(null);
        if (showGroupModal && !groupingSaving) setShowGroupModal(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [parcelToDelete, deletingParcel, renameTarget, renaming, showGroupModal, groupingSaving]);

  async function handleMapPointSelected(lat: number, lon: number) {
    setSigpacPointLoading(true);
    setSigpacPointError(null);
    try {
      const found = await api.sigpacByPoint(lat, lon);
      setSigpacRecintos(found);
    } catch (err) {
      setSigpacPointError(
        err instanceof Error ? err.message : "No se encontró ningún recinto SIGPAC en ese punto."
      );
      setSigpacRecintos([]);
    } finally {
      setSigpacPointLoading(false);
    }
  }

  function handleSelectParcelInMap(p: ParcelOverview | null, scrollToMap = false) {
    if (!p) {
      setSelectedParcelIds([]);
      return;
    }
    setSigpacRecintos([]);
    setSigpacPointError(null);
    setSelectedParcelIds([p.parcel_id]);
    setWeatherParcelId(p.parcel_id);
    if (scrollToMap && mapSectionRef.current) {
      mapSectionRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function handleSelectGroupInMap(parcelsInGroup: ParcelOverview[], scrollToMap = false) {
    if (parcelsInGroup.length === 0) {
      setSelectedParcelIds([]);
      return;
    }
    setSigpacRecintos([]);
    setSigpacPointError(null);
    setSelectedParcelIds(parcelsInGroup.map((item) => item.parcel_id));
    setWeatherParcelId(parcelsInGroup[0].parcel_id);
    if (scrollToMap && mapSectionRef.current) {
      mapSectionRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function handleOpenParcelAccounts(p: ParcelOverview) {
    openTraceability(
      p.name,
      `${p.crop_type} · ${p.hectares} ha · ${p.sigpac_ref ? `SIGPAC ${p.sigpac_ref}` : ""}`,
      p.transaction_ids
    );
  }

  function handleOpenGroupAccounts(groupName: string, parcelsInGroup: ParcelOverview[]) {
    const totalHa = parcelsInGroup.reduce((acc, item) => acc + item.hectares, 0);
    const allIds = Array.from(
      new Set(parcelsInGroup.flatMap((item) => item.transaction_ids))
    );
    openTraceability(
      `${groupName} (${parcelsInGroup.length} parcelas agrupadas)`,
      `${formatNumber(totalHa, 2)} ha totales`,
      allIds
    );
  }

  async function openParcelActivitiesDrawer(
    title: string,
    subtitle: string,
    parcelIds: number[],
    parcelGroup?: string
  ) {
    setActivitiesTitle(title);
    setActivitiesSubtitle(subtitle);
    setActivitiesDrawerOpen(true);
    setActivitiesLoading(true);
    try {
      const res = await api.parcelActivities({
        parcel_ids: parcelIds,
        parcel_group: parcelGroup,
      });
      setActivitiesItems(res.items);
      setActivitiesSummary(res.summary);
    } catch {
      setActivitiesItems([]);
      setActivitiesSummary(null);
    } finally {
      setActivitiesLoading(false);
    }
  }

  function handleOpenParcelActivities(p: ParcelOverview) {
    void openParcelActivitiesDrawer(
      p.name,
      `${p.crop_type} · ${formatNumber(p.hectares, 2)} ha${p.sigpac_ref ? ` · SIGPAC ${p.sigpac_ref}` : ""}`,
      [p.parcel_id],
      p.name
    );
  }

  function handleOpenGroupActivities(groupName: string, parcelsInGroup: ParcelOverview[]) {
    const totalHa = parcelsInGroup.reduce((acc, item) => acc + item.hectares, 0);
    const ids = parcelsInGroup.map((item) => item.parcel_id);
    void openParcelActivitiesDrawer(
      `${groupName} (${parcelsInGroup.length} parcelas agrupadas)`,
      `${formatNumber(totalHa, 2)} ha totales`,
      ids,
      groupName
    );
  }

  function openRenameSingle(parcel: ParcelOverview) {
    setRenameError(null);
    setParcelNotice(null);
    setRenameName(parcel.name);
    setRenameCrop(parcel.crop_type);
    setRenameTarget({ mode: "single", parcel });
  }

  function openRenameGroup(groupName: string, parcelsInGroup: ParcelOverview[]) {
    setRenameError(null);
    setParcelNotice(null);
    setRenameName(groupName);
    setRenameCrop("");
    setRenameTarget({ mode: "group", groupName, parcels: parcelsInGroup });
  }

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    const cleanName = renameName.trim();
    if (!cleanName) {
      setRenameError("Escribe un nombre identificativo para la parcela.");
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      if (renameTarget.mode === "single") {
        await api.updateParcel(renameTarget.parcel.parcel_id, {
          name: cleanName,
          crop_type: renameCrop.trim() || renameTarget.parcel.crop_type,
        });
        setParcelNotice(`Parcela denominada como «${cleanName}».`);
      } else {
        const ids = renameTarget.parcels.map((p) => p.parcel_id);
        await api.renameParcelGroup(ids, cleanName);
        setParcelNotice(
          `${ids.length} parcelas renombradas bajo el nombre común «${cleanName}».`
        );
      }
      setRenameTarget(null);
      await refresh();
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : "No se pudo guardar el nombre.");
    } finally {
      setRenaming(false);
    }
  }

  function openGroupParcelsModal() {
    setGroupingError(null);
    setParcelNotice(null);
    setGroupCandidateIds([]);
    setGroupNewName("");
    setShowGroupModal(true);
  }

  function toggleGroupCandidate(id: number) {
    setGroupCandidateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function submitGroupParcels(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = groupNewName.trim();
    if (groupCandidateIds.length < 2) {
      setGroupingError("Selecciona al menos 2 parcelas para agruparlas bajo el mismo nombre.");
      return;
    }
    if (!cleanName) {
      setGroupingError("Indica el nombre identificativo común para el grupo.");
      return;
    }
    setGroupingSaving(true);
    setGroupingError(null);
    try {
      await api.renameParcelGroup(groupCandidateIds, cleanName);
      setShowGroupModal(false);
      setGroupByName(true);
      setParcelNotice(
        `${groupCandidateIds.length} parcelas agrupadas con el nombre «${cleanName}».`
      );
      await refresh();
    } catch (err) {
      setGroupingError(
        err instanceof Error ? err.message : "No se pudieron agrupar las parcelas."
      );
    } finally {
      setGroupingSaving(false);
    }
  }

  async function openTraceability(title: string, subtitle: string, ids: number[]) {
    setDrawerTitle(title);
    setDrawerSubtitle(subtitle);
    setDrawerOpen(true);
    setDrawerLoading(true);
    try {
      const rows = ids.length > 0 ? await api.listTransactions({ ids }) : [];
      setDrawerTxs(rows);
    } catch {
      setDrawerTxs([]);
    } finally {
      setDrawerLoading(false);
    }
  }

  async function handleDeleteFromDrawer(id: number) {
    await api.deleteTransaction(id);
    setDrawerTxs((prev) => prev.filter((t) => t.id !== id));
    await refresh();
  }

  async function handleCreateParcel(e: React.FormEvent) {
    e.preventDefault();
    const ha = Number(newParcel.hectares.replace(",", "."));
    if (!newParcel.name.trim() || !newParcel.crop_type.trim() || !Number.isFinite(ha) || ha <= 0) {
      return;
    }
    await api.createParcel({
      name: newParcel.name.trim(),
      crop_type: newParcel.crop_type.trim(),
      hectares: ha,
      irrigation_type: newParcel.irrigation_type,
    });
    setNewParcel({ name: "", crop_type: "", hectares: "4", irrigation_type: "secano" });
    setShowParcelForm(false);
    await refresh();
  }

  function requestDeleteParcel(parcel: ParcelOverview) {
    setDeleteParcelError(null);
    setParcelNotice(null);
    setParcelToDelete(parcel);
  }

  async function confirmDeleteParcel() {
    if (!parcelToDelete) return;
    setDeletingParcel(true);
    setDeleteParcelError(null);
    const target = parcelToDelete;
    try {
      await api.deleteParcel(target.parcel_id);
      setSelectedParcelIds((prev) => prev.filter((id) => id !== target.parcel_id));
      if (weatherParcelId === target.parcel_id) {
        setWeatherParcelId(null);
      }
      setParcelToDelete(null);
      setParcelNotice(`Parcela «${target.name}» eliminada de tu explotación.`);
      await refresh();
    } catch (err) {
      setDeleteParcelError(
        err instanceof Error ? err.message : "No se pudo eliminar la parcela."
      );
    } finally {
      setDeletingParcel(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileSaving(true);
    try {
      await api.updateProfile({
        farmer_name: profileDraft.farmer_name,
        farm_name: profileDraft.farm_name,
        has_other_job: profileDraft.has_other_job,
        savings_eur: Number(profileDraft.savings_eur || 0),
        free_hours_per_month: Number(profileDraft.free_hours_per_month || 60),
        peak_month: profileDraft.peak_month,
        monthly_hours_json: profileDraft.monthly_hours_json,
      });
      setShowProfileForm(false);
      await refresh();
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleExportJson() {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `agrocopiloto-datos-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleResetDemo() {
    if (!window.confirm("¿Cargar una explotación de ejemplo? Sustituirá los datos actuales.")) {
      return;
    }
    await api.resetDemo();
    await refresh();
  }

  async function handleClearAllData() {
    if (!window.confirm("¿Seguro que quieres borrar todas tus parcelas, facturas y simulaciones para empezar desde cero?")) {
      return;
    }
    await api.clearAllData();
    await refresh();
  }

  const byParcelList = useMemo(() => overview?.by_parcel ?? [], [overview]);

  const parcelGroups = useMemo<ParcelGroup[]>(() => {
    const map = new Map<string, ParcelOverview[]>();
    for (const p of byParcelList) {
      const key = p.name.trim().toLowerCase();
      const list = map.get(key);
      if (list) {
        list.push(p);
      } else {
        map.set(key, [p]);
      }
    }
    const groups: ParcelGroup[] = [];
    for (const [key, list] of map.entries()) {
      const totalHa = list.reduce((acc, item) => acc + item.hectares, 0);
      const totalLimpio = list.reduce((acc, item) => acc + item.dinero_limpio, 0);
      const allTxIds = Array.from(new Set(list.flatMap((item) => item.transaction_ids)));
      const allReal = list.every((item) => item.data_quality === "real");
      const crops = Array.from(new Set(list.map((item) => item.crop_type)));
      groups.push({
        key,
        name: list[0].name.trim(),
        parcels: list,
        hectares: totalHa,
        dinero_limpio: totalLimpio,
        dinero_limpio_por_ha: totalHa > 0 ? totalLimpio / totalHa : 0,
        data_quality: allReal ? "real" : "estimado",
        crop_types: crops,
        transaction_ids: allTxIds,
      });
    }
    groups.sort((a, b) => b.dinero_limpio - a.dinero_limpio);
    return groups;
  }, [byParcelList]);

  const existingParcelNames = useMemo(
    () => parcelGroups.map((g) => g.name),
    [parcelGroups]
  );

  if (loading && !overview) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-stone-800">
        <Loader2 className="w-10 h-10 animate-spin text-[#4A1942]" />
        <p className="text-lg font-extrabold">Calculando lo que te deja cada parcela...</p>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="bg-red-50 border-2 border-red-400 rounded-2xl p-6 text-red-950 font-bold">
        {error || "No hay datos disponibles."}
      </div>
    );
  }

  const {
    summary,
    profile,
    by_parcel,
    monthly_hours,
    monthly_hours_source,
    monthly_hours_year,
    negative_parcel_alerts,
  } = overview;

  const maxAbsParcel = Math.max(
    1,
    ...(groupByName
      ? parcelGroups.map((g) => Math.abs(g.dinero_limpio))
      : by_parcel.map((p) => Math.abs(p.dinero_limpio)))
  );
  const groupedCount = parcelGroups.filter((g) => g.parcels.length > 1).length;
  const maxHour = Math.max(
    profile.free_hours_per_month * 1.2,
    ...monthly_hours.map((m) => m.hours)
  );
  const canShowDemoReset = by_parcel.length === 0 || user?.role === "admin";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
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
          <h2 className="text-3xl font-black text-stone-950 mt-0.5">Fincas</h2>
          <p className="text-base text-stone-700 font-semibold">
            Tus parcelas SIGPAC, mapa satélite, horas reales de trabajo y previsión del tiempo.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("parcelas");
              setShowSigpacPanel((v) => !v);
            }}
            className="min-h-[46px] px-4 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MapPinned className="w-4 h-4" />
            Importar de SIGPAC
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("parcelas");
              setShowParcelForm((v) => !v);
            }}
            className="min-h-[46px] px-4 rounded-xl bg-[#4A1942] text-white font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Parcela manual
          </button>
          <Link
            href="/cuentas"
            className="min-h-[46px] px-4 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-sm inline-flex items-center gap-1.5"
          >
            <Wallet className="w-4 h-4" />
            Ir a Cuentas
          </Link>
        </div>
      </section>

      {/* 3 Pestañas limpias (sin scroll infinito) */}
      <div className="flex flex-wrap gap-2 bg-white border-2 border-[#DFD6CC] rounded-2xl p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveTab("parcelas")}
          className={`flex-1 min-w-[140px] min-h-[46px] px-4 rounded-xl font-black text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            activeTab === "parcelas"
              ? "bg-[#4A1942] text-white shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          <MapPinned className="w-4 h-4" />
          Parcelas y Mapa ({parcelGroups.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("horas")}
          className={`flex-1 min-w-[140px] min-h-[46px] px-4 rounded-xl font-black text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            activeTab === "horas"
              ? "bg-[#4A1942] text-white shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          <Clock className="w-4 h-4" />
          Horas y Perfil
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tiempo")}
          className={`flex-1 min-w-[140px] min-h-[46px] px-4 rounded-xl font-black text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            activeTab === "tiempo"
              ? "bg-[#4A1942] text-white shadow-sm"
              : "text-stone-800 hover:bg-[#F3EFEA]"
          }`}
        >
          <CloudSun className="w-4 h-4" />
          Tiempo y Lluvias
        </button>
      </div>

      {/* ===================================================================== */}
      {/* PESTAÑA 1: PARCELAS Y MAPA                                            */}
      {/* ===================================================================== */}
      {activeTab === "parcelas" && (
        <div className="space-y-6">
          {/* Resumen clicable superior */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() =>
                openTraceability("Beneficio total", "Todos los apuntes confirmados", summary.all_transaction_ids)
              }
              className="bg-[#4A1942] hover:bg-[#381132] text-white rounded-2xl p-5 text-left cursor-pointer shadow-sm"
            >
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#F2C94C]">
                Beneficio
              </p>
              <p className="text-3xl font-black mt-1">{formatEuro(summary.dinero_limpio)}</p>
              <p className="text-xs font-bold text-purple-100 mt-1.5 flex items-center gap-1">
                {formatEuro(summary.dinero_limpio_por_ha)}/ha · {formatNumber(summary.superficie_total_ha)} ha{" "}
                <ChevronRight className="w-4 h-4" />
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                openTraceability("Ingresos", "Ventas de cosecha y ayudas confirmadas", summary.ingresos_transaction_ids)
              }
              className="bg-white hover:bg-emerald-50 border-2 border-[#DFD6CC] rounded-2xl p-5 text-left cursor-pointer"
            >
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#1E6B43]">Ingresos</p>
              <p className="text-3xl font-black text-stone-950 mt-1">{formatEuro(summary.total_ingresos)}</p>
              <p className="text-xs font-bold text-stone-600 mt-1.5 flex items-center gap-1">
                Ver {summary.ingresos_transaction_ids.length} cobros <ChevronRight className="w-4 h-4" />
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                openTraceability("Gastos", "Facturas, jornales y gastos confirmados", summary.gastos_transaction_ids)
              }
              className="bg-white hover:bg-red-50 border-2 border-[#DFD6CC] rounded-2xl p-5 text-left cursor-pointer"
            >
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B91C1C]">Gastos</p>
              <p className="text-3xl font-black text-stone-950 mt-1">{formatEuro(summary.total_gastos)}</p>
              <p className="text-xs font-bold text-stone-600 mt-1.5 flex items-center gap-1">
                Coste: {formatEuro(summary.coste_real_por_ha)}/ha <ChevronRight className="w-4 h-4" />
              </p>
            </button>
          </section>

          {/* Formulario nueva parcela */}
          {showParcelForm && (
            <form
              onSubmit={handleCreateParcel}
              className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Nombre (ej. La Vega)"
                value={newParcel.name}
                onChange={(e) => setNewParcel({ ...newParcel, name: e.target.value })}
                className="min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
              />
              <input
                type="text"
                required
                placeholder="Tipo de cultivo (ej. Pistacho, Olivar, Cereal...)"
                value={newParcel.crop_type}
                onChange={(e) => setNewParcel({ ...newParcel, crop_type: e.target.value })}
                className="min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
              />
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                placeholder="Hectáreas"
                value={newParcel.hectares}
                onChange={(e) => setNewParcel({ ...newParcel, hectares: e.target.value })}
                className="min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
              />
              <button
                type="submit"
                className="min-h-[46px] rounded-xl bg-[#4A1942] text-white font-black cursor-pointer"
              >
                Guardar parcela
              </button>
            </form>
          )}

          {/* MAPA SATÉLITE INTERACTIVO PNOA + LINDES CATASTRO + CONTORNOS SIGPAC */}
          <div ref={mapSectionRef}>
            <SigpacMap
              parcels={by_parcel}
              selectedParcelId={selectedParcelIds[0] ?? null}
              selectedParcelIds={selectedParcelIds}
              previewRecintos={sigpacRecintos}
              pickMode={sigpacPickMode}
              loadingPoint={sigpacPointLoading}
              pointError={sigpacPointError}
              onTogglePickMode={() => setSigpacPickMode((v) => !v)}
              onMapPointSelected={handleMapPointSelected}
              onClearPreview={() => {
                setSigpacRecintos([]);
                setSigpacPointError(null);
              }}
              onParcelSaved={async () => {
                await refresh();
              }}
              onSelectParcel={(p) => handleSelectParcelInMap(p, false)}
              onSelectParcelGroup={(grp) => handleSelectGroupInMap(grp, false)}
              onOpenParcelAccounts={handleOpenParcelAccounts}
              onOpenGroupAccounts={handleOpenGroupAccounts}
              onOpenParcelActivities={handleOpenParcelActivities}
              onOpenGroupActivities={handleOpenGroupActivities}
              onRenameParcel={openRenameSingle}
              onRenameGroup={openRenameGroup}
              onDeleteParcel={requestDeleteParcel}
            />
          </div>

          {/* PANEL DE BÚSQUEDA POR REFERENCIA SIGPAC (Polígono / Parcela / Recinto) */}
          {showSigpacPanel && (
            <SigpacImportPanel
              externalRecintos={sigpacRecintos}
              externalLoading={sigpacPointLoading}
              externalError={sigpacPointError}
              existingParcelNames={existingParcelNames}
              onRecintosFound={setSigpacRecintos}
              onParcelImported={async () => {
                await refresh();
              }}
            />
          )}

      {/* LISTA VISUAL DE PARCELAS CON DATO REAL / ESTIMADO Y AGRUPACIÓN POR NOMBRE */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[#EFEAE3]">
          <div>
            <h3 className="text-lg font-black text-stone-950">
              Tus parcelas ({by_parcel.length}
              {groupedCount > 0 ? ` recintos · ${parcelGroups.length} nombres` : ""})
            </h3>
            <p className="text-xs font-semibold text-stone-600">
              Pon el mismo nombre identificativo a parcelas separadas (por ejemplo, partidas por un camino) para verlas agrupadas.
            </p>
          </div>
          {by_parcel.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {by_parcel.length >= 2 && (
                <button
                  type="button"
                  onClick={openGroupParcelsModal}
                  className="min-h-[38px] px-3 rounded-xl bg-[#FAF8F5] hover:bg-[#4A1942] hover:text-white border-2 border-[#4A1942]/40 text-[#4A1942] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Agrupar parcelas
                </button>
              )}
              {groupedCount > 0 && (
                <div className="inline-flex rounded-xl border-2 border-[#DFD6CC] bg-[#FAF8F5] p-0.5 text-xs font-extrabold">
                  <button
                    type="button"
                    onClick={() => setGroupByName(true)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      groupByName ? "bg-[#4A1942] text-white" : "text-stone-700"
                    }`}
                  >
                    Agrupadas
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupByName(false)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      !groupByName ? "bg-[#4A1942] text-white" : "text-stone-700"
                    }`}
                  >
                    Por recinto
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {parcelNotice && (
          <div className="bg-emerald-50 border-2 border-emerald-300 text-[#1E6B43] rounded-2xl px-4 py-3 text-sm font-extrabold flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              {parcelNotice}
            </span>
            <button
              type="button"
              onClick={() => setParcelNotice(null)}
              className="text-xs font-black underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}
        <div className="divide-y divide-[#EFEAE3]">
          {by_parcel.length === 0 ? (
            <p className="py-6 text-center text-stone-600 font-semibold">
              Aún no has añadido parcelas. Pulsa «Parcela manual» o «Importar de SIGPAC».
            </p>
          ) : groupByName ? (
            parcelGroups.map((grp) => {
              const isMulti = grp.parcels.length > 1;
              const isLoss = grp.dinero_limpio < 0;
              const grpIds = grp.parcels.map((item) => item.parcel_id);
              const isSelected =
                grpIds.length > 0 && grpIds.some((id) => selectedParcelIds.includes(id));
              const isExpanded = Boolean(expandedGroups[grp.key]);
              const barWidth = Math.max(
                5,
                Math.round((Math.abs(grp.dinero_limpio) / maxAbsParcel) * 100)
              );

              if (!isMulti) {
                const p = grp.parcels[0];
                return (
                  <div
                    key={p.parcel_id}
                    onClick={() => handleSelectParcelInMap(p, true)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectParcelInMap(p, true);
                      }
                    }}
                    className={`w-full py-4 first:pt-2 last:pb-2 text-left transition-colors rounded-2xl px-3 -mx-1 cursor-pointer space-y-2 border-2 ${
                      isSelected
                        ? "bg-[#FEF9E7] border-[#E5C158] shadow-sm"
                        : "border-transparent hover:bg-[#FAF8F5]"
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-black text-stone-950">{p.name}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1">
                          <Sprout className="w-3.5 h-3.5" />
                          {p.crop_type}
                        </span>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded-md bg-[#4A1942] text-[#F2C94C] text-[11px] font-black">
                            En visor SIGPAC
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-xl font-black ${
                          isLoss ? "text-[#B91C1C]" : "text-stone-950"
                        }`}
                      >
                        {formatEuro(p.dinero_limpio)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-stone-600">
                        {p.crop_type} · {formatNumber(p.hectares, 2)} ha ·{" "}
                        {formatEuro(p.dinero_limpio_por_ha)}/ha
                        {p.sigpac_ref ? ` · SIGPAC ${p.sigpac_ref}` : ""}
                        {p.sigpac_slope_pct !== null && p.sigpac_slope_pct !== undefined
                          ? ` · Pend. ${p.sigpac_slope_pct}%`
                          : ""}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                            p.data_quality === "real"
                              ? "bg-emerald-100 text-[#1E6B43]"
                              : "bg-[#FEF9E7] text-amber-900 border border-[#E5C158]"
                          }`}
                        >
                          {p.data_quality === "real" ? "Dato real" : "Estimado"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenParcelAccounts(p);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-xs font-extrabold cursor-pointer transition-colors"
                        >
                          Ver cuentas
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenParcelActivities(p);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-[#1E6B43] hover:text-white border border-emerald-400 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title={`Ver labores y tratamientos de ${p.name}`}
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Labores y trat.
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRenameSingle(p);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title={`Cambiar nombre de ${p.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Renombrar
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteParcel(p);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#B91C1C] hover:text-white border border-red-300 text-[#B91C1C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          title={`Eliminar parcela ${p.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Eliminar
                        </button>
                      </div>
                    </div>

                    <div className="w-full h-2.5 bg-[#F3EFEA] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isLoss ? "bg-[#B91C1C]" : "bg-[#1E6B43]"
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              }

              // Tarjeta de grupo de parcelas con el mismo nombre (ej. partidas por un camino)
              return (
                <div
                  key={grp.key}
                  onClick={() => handleSelectGroupInMap(grp.parcels, true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectGroupInMap(grp.parcels, true);
                    }
                  }}
                  className={`w-full py-4 first:pt-2 last:pb-2 text-left transition-colors rounded-2xl px-3 -mx-1 cursor-pointer space-y-2.5 border-2 ${
                    isSelected
                      ? "bg-[#FEF9E7] border-[#E5C158] shadow-sm"
                      : "border-transparent hover:bg-[#FAF8F5]"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xl font-black text-stone-950">{grp.name}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1">
                        <Sprout className="w-3.5 h-3.5" />
                        {grp.crop_types.join(", ")}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#4A1942] text-white text-[11px] font-black inline-flex items-center gap-1">
                        <Layers className="w-3 h-3 text-[#F2C94C]" />
                        Agrupada · {grp.parcels.length} parcelas
                      </span>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-md bg-[#F2C94C] text-[#381132] text-[11px] font-black">
                          En visor SIGPAC
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xl font-black ${
                        isLoss ? "text-[#B91C1C]" : "text-stone-950"
                      }`}
                    >
                      {formatEuro(grp.dinero_limpio)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-stone-600">
                      {grp.crop_types.join(", ")} · {formatNumber(grp.hectares, 2)} ha totales ·{" "}
                      {formatEuro(grp.dinero_limpio_por_ha)}/ha
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                          grp.data_quality === "real"
                            ? "bg-emerald-100 text-[#1E6B43]"
                            : "bg-[#FEF9E7] text-amber-900 border border-[#E5C158]"
                        }`}
                      >
                        {grp.data_quality === "real" ? "Dato real" : "Estimado"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedGroups((prev) => ({
                            ...prev,
                            [grp.key]: !prev[grp.key],
                          }));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#F3EFEA] hover:bg-[#E7E0D8] border border-[#DFD6CC] text-stone-900 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        {isExpanded ? "Ocultar recintos" : `Ver ${grp.parcels.length} recintos`}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenGroupAccounts(grp.name, grp.parcels);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        Ver cuentas
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenGroupActivities(grp.name, grp.parcels);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-[#1E6B43] hover:text-white border border-emerald-400 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title={`Ver labores y tratamientos de ${grp.name}`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Labores y trat.
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRenameGroup(grp.name, grp.parcels);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Renombrar grupo
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-2.5 bg-[#F3EFEA] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isLoss ? "bg-[#B91C1C]" : "bg-[#1E6B43]"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  {isExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="mt-2 pt-2.5 border-t border-[#EFEAE3] space-y-2"
                    >
                      {grp.parcels.map((sub, idx) => (
                        <div
                          key={sub.parcel_id}
                          className="bg-[#FAF8F5] border border-[#DFD6CC] rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-extrabold text-stone-900">
                              Recinto {idx + 1}:{" "}
                              {sub.sigpac_ref ? `SIGPAC ${sub.sigpac_ref}` : `Parcela #${sub.parcel_id}`}
                            </p>
                            <p className="font-semibold text-stone-600">
                              {sub.crop_type} · {formatNumber(sub.hectares, 2)} ha · Beneficio:{" "}
                              <strong className={sub.dinero_limpio < 0 ? "text-[#B91C1C]" : "text-stone-900"}>
                                {formatEuro(sub.dinero_limpio)}
                              </strong>
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSelectParcelInMap(sub, true)}
                              className="px-2 py-1 rounded-lg bg-white border border-[#DFD6CC] hover:border-[#4A1942] text-stone-800 font-extrabold cursor-pointer"
                            >
                              Ver en mapa
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenParcelActivities(sub)}
                              className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-400 hover:bg-[#1E6B43] hover:text-white text-[#1E6B43] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Wrench className="w-3 h-3" />
                              Labores y trat.
                            </button>
                            <button
                              type="button"
                              onClick={() => openRenameSingle(sub)}
                              className="px-2 py-1 rounded-lg bg-white border border-[#DFD6CC] hover:bg-[#4A1942] hover:text-white text-stone-800 font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Renombrar / desagrupar
                            </button>
                            <button
                              type="button"
                              onClick={() => requestDeleteParcel(sub)}
                              className="px-2 py-1 rounded-lg bg-white border border-red-300 hover:bg-[#B91C1C] hover:text-white text-[#B91C1C] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Eliminar
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            by_parcel.map((p) => {
              const isLoss = p.dinero_limpio < 0;
              const isSelected = selectedParcelIds.includes(p.parcel_id);
              const barWidth = Math.max(5, Math.round((Math.abs(p.dinero_limpio) / maxAbsParcel) * 100));
              return (
                <div
                  key={p.parcel_id}
                  onClick={() => handleSelectParcelInMap(p, true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectParcelInMap(p, true);
                    }
                  }}
                  className={`w-full py-4 first:pt-2 last:pb-2 text-left transition-colors rounded-2xl px-3 -mx-1 cursor-pointer space-y-2 border-2 ${
                    isSelected
                      ? "bg-[#FEF9E7] border-[#E5C158] shadow-sm"
                      : "border-transparent hover:bg-[#FAF8F5]"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xl font-black text-stone-950">{p.name}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1">
                        <Sprout className="w-3.5 h-3.5" />
                        {p.crop_type}
                      </span>
                      {isSelected && (
                        <span className="px-2 py-0.5 rounded-md bg-[#4A1942] text-[#F2C94C] text-[11px] font-black">
                          En visor SIGPAC
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xl font-black ${
                        isLoss ? "text-[#B91C1C]" : "text-stone-950"
                      }`}
                    >
                      {formatEuro(p.dinero_limpio)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-stone-600">
                      {p.crop_type} · {formatNumber(p.hectares, 2)} ha · {formatEuro(p.dinero_limpio_por_ha)}/ha
                      {p.sigpac_ref ? ` · SIGPAC ${p.sigpac_ref}` : ""}
                      {p.sigpac_slope_pct !== null && p.sigpac_slope_pct !== undefined
                        ? ` · Pend. ${p.sigpac_slope_pct}%`
                        : ""}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                          p.data_quality === "real"
                            ? "bg-emerald-100 text-[#1E6B43]"
                            : "bg-[#FEF9E7] text-amber-900 border border-[#E5C158]"
                        }`}
                      >
                        {p.data_quality === "real" ? "Dato real" : "Estimado"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenParcelAccounts(p);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        Ver cuentas
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenParcelActivities(p);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-[#1E6B43] hover:text-white border border-emerald-400 text-[#1E6B43] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title={`Ver labores y tratamientos de ${p.name}`}
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Labores y trat.
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRenameSingle(p);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Renombrar
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          requestDeleteParcel(p);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#B91C1C] hover:text-white border border-red-300 text-[#B91C1C] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        title={`Eliminar parcela ${p.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Eliminar
                      </button>
                    </div>
                  </div>

                  <div className="w-full h-2.5 bg-[#F3EFEA] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isLoss ? "bg-[#B91C1C]" : "bg-[#1E6B43]"
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Explicación automática si alguna parcela pierde dinero */}
        {negative_parcel_alerts.map((alert) => (
          <div
            key={alert.parcel_id}
            className="bg-[#F3EFEA] border-2 border-[#DFD6CC] rounded-2xl p-4 space-y-1"
          >
            <p className="text-lg font-black text-[#B91C1C]">{alert.title}</p>
            <p className="text-base font-semibold text-stone-800">{alert.explanation}</p>
          </div>
        ))}
      </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 2: HORAS Y PERFIL                                             */}
      {/* ===================================================================== */}
      {activeTab === "horas" && (
        <div className="space-y-6">
          {/* TU TRABAJO MES A MES (HORAS REALES VS TUS HORAS LIBRES) */}
          <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
                  <Clock className="w-6 h-6 text-[#4A1942]" />
                  Tu trabajo mes a mes
                  {monthly_hours_source === "real" && (
                    <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1E6B43]">
                      Horas reales {monthly_hours_year || ""}
                    </span>
                  )}
                </h3>
                <p className="text-sm font-semibold text-stone-600">
                  {monthly_hours_source === "real"
                    ? `Suma real de horas registradas en ${monthly_hours_year || "esta campaña"} frente a tus ${profile.free_hours_per_month} h libres al mes.`
                    : `Tus horas libres al mes: ${profile.free_hours_per_month} h. Los meses en rojo superan lo que te da de sí.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileForm((v) => !v)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#F3EFEA] border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings2 className="w-4 h-4" />
                  {showProfileForm ? "Ocultar perfil" : "Editar ahorros y horas"}
                </button>
                {activeCompany?.enable_decisions && (
                  <Link
                    href="/simuladores?tab=mechanize"
                    className="text-xs sm:text-sm font-black text-[#4A1942] hover:underline"
                  >
                    Simular cómo bajar horas →
                  </Link>
                )}
              </div>
            </div>

            <div className="relative pt-8 pb-2">
              {/* Línea punteada de horas libres */}
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-[#4A1942] pointer-events-none"
                style={{
                  bottom: `${Math.min(92, (profile.free_hours_per_month / maxHour) * 100)}%`,
                }}
              >
                <span className="text-xs font-extrabold text-[#4A1942] bg-white px-1.5 -top-5 relative">
                  Tus horas libres: {profile.free_hours_per_month} h
                </span>
              </div>

              <div className="grid grid-cols-12 gap-1.5 sm:gap-2 items-end h-44">
                {monthly_hours.map((m) => {
                  const pct =
                    m.hours > 0 ? Math.max(8, Math.round((m.hours / maxHour) * 100)) : 3;
                  return (
                    <div key={m.key} className="flex flex-col items-center justify-end h-full gap-1">
                      <span
                        className={`text-[11px] font-black ${
                          m.overloaded ? "text-[#B91C1C]" : "text-stone-700"
                        }`}
                      >
                        {m.hours > 0 ? `${formatNumber(m.hours, 1)}h` : ""}
                      </span>
                      <div
                        className={`w-full max-w-[34px] rounded-t-md transition-all ${
                          m.overloaded
                            ? "bg-[#B91C1C]"
                            : m.hours > 0
                            ? "bg-[#4A1942]"
                            : "bg-[#E7E0D8]"
                        }`}
                        style={{ height: `${pct}%` }}
                        title={`${m.month_name}: ${m.hours} horas`}
                      />
                      <span className="text-xs font-extrabold text-stone-700">{m.key}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Formulario de ahorros y horas libres */}
          {showProfileForm && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 space-y-4 shadow-sm"
            >
              <h3 className="text-lg font-black text-stone-950">
                Tu economía familiar y tiempo disponible
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">Tu nombre</label>
                  <input
                    type="text"
                    value={profileDraft.farmer_name || ""}
                    onChange={(e) => setProfileDraft({ ...profileDraft, farmer_name: e.target.value })}
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Ahorros disponibles (€)
                  </label>
                  <input
                    type="number"
                    step="100"
                    min="0"
                    value={profileDraft.savings_eur ?? 0}
                    onChange={(e) =>
                      setProfileDraft({ ...profileDraft, savings_eur: Number(e.target.value) })
                    }
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    Tus horas libres al mes
                  </label>
                  <input
                    type="number"
                    step="5"
                    min="5"
                    value={profileDraft.free_hours_per_month ?? 60}
                    onChange={(e) =>
                      setProfileDraft({
                        ...profileDraft,
                        free_hours_per_month: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-stone-700 mb-1">
                    ¿Tienes otro empleo?
                  </label>
                  <select
                    value={profileDraft.has_other_job ? "si" : "no"}
                    onChange={(e) =>
                      setProfileDraft({ ...profileDraft, has_other_job: e.target.value === "si" })
                    }
                    className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold"
                  >
                    <option value="si">Sí, compagino con otro empleo</option>
                    <option value="no">No, dedicación exclusiva al campo</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="min-h-[48px] px-6 rounded-xl bg-[#F2C94C] text-[#381132] font-black border-2 border-[#D4A72C] cursor-pointer"
                >
                  {profileSaving ? "Guardando..." : "Guardar mis datos"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowProfileForm(false)}
                  className="min-h-[48px] px-4 rounded-xl border-2 border-[#DFD6CC] font-bold text-stone-700 cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </form>
          )}

          {/* PRINCIPIO DE SOBERANÍA: Exportación visible + Opciones avanzadas colapsadas */}
          <section className="bg-[#F3EFEA] border-2 border-[#DFD6CC] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-black text-stone-950 text-base">Tus datos son solo tuyos</p>
                <p className="text-sm font-semibold text-stone-700">
                  Ningún banco ni vendedor los ve. Puedes llevártelos en una copia de seguridad cuando quieras.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Exportar copia (.json)
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdvancedData((v) => !v)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-700 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {showAdvancedData ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                  Opciones avanzadas de datos
                </button>
              </div>
            </div>

            {showAdvancedData && (
              <div className="pt-3 border-t border-[#DFD6CC] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-bold text-stone-600">
                  Zona delicada: estas acciones sustituyen o eliminan los datos actuales de tu empresa.
                </p>
                <div className="flex flex-wrap gap-2">
                  {canShowDemoReset && (
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-800 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Cargar ejemplo de cultivo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearAllData}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white border-2 border-red-300 text-[#B91C1C] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    Borrar todos los datos
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 3: TIEMPO Y LLUVIAS                                           */}
      {/* ===================================================================== */}
      {activeTab === "tiempo" && (
        <div className="space-y-6">
          <ParcelWeatherCard
            parcels={by_parcel}
            selectedParcelId={weatherParcelId}
            onSelectParcel={(id, groupParcelIds) => {
              setWeatherParcelId(id);
              setSelectedParcelIds(
                groupParcelIds && groupParcelIds.length > 0
                  ? groupParcelIds
                  : id !== null
                  ? [id]
                  : []
              );
            }}
          />
        </div>
      )}

      {/* Modal de denominación / renombrado de parcela o grupo */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!renaming) setRenameTarget(null);
          }}
        >
          <form
            onSubmit={submitRename}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div>
              <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
                <Pencil className="w-5 h-5 text-[#4A1942]" />
                {renameTarget.mode === "single"
                  ? "Poner nombre a la parcela"
                  : `Renombrar grupo (${renameTarget.parcels.length} parcelas)`}
              </h3>
              <p className="text-sm font-semibold text-stone-600 mt-1">
                {renameTarget.mode === "single"
                  ? `${formatNumber(renameTarget.parcel.hectares, 2)} ha${
                      renameTarget.parcel.sigpac_ref
                        ? ` · SIGPAC ${renameTarget.parcel.sigpac_ref}`
                        : ""
                    }. Si usas el mismo nombre que otra parcela, se agruparán automáticamente.`
                  : "Todas las parcelas de este grupo pasarán a tener el nuevo nombre identificativo común."}
              </p>
            </div>

            <div>
              <label className="block text-sm font-extrabold text-stone-800 mb-1">
                Nombre identificativo *
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={120}
                placeholder="Ej: La Hoya, Parcela del Camino..."
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] focus:border-[#4A1942] focus:outline-none font-bold"
              />
            </div>

            {renameTarget.mode === "single" && (
              <>
                <div>
                  <label className="block text-sm font-extrabold text-stone-800 mb-1">
                    Cultivo
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={renameCrop}
                    onChange={(e) => setRenameCrop(e.target.value)}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] focus:border-[#4A1942] focus:outline-none font-bold"
                  />
                </div>

                {existingParcelNames.filter(
                  (n) => n.toLowerCase() !== renameTarget.parcel.name.trim().toLowerCase()
                ).length > 0 && (
                  <div className="bg-[#FAF8F5] border border-[#DFD6CC] rounded-xl p-3 space-y-2">
                    <p className="text-xs font-extrabold text-stone-700">
                      ¿Es parte de otra parcela (ej. partida por un camino)? Pulsa un nombre existente para agruparla:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {existingParcelNames
                        .filter(
                          (n) =>
                            n.toLowerCase() !== renameTarget.parcel.name.trim().toLowerCase()
                        )
                        .map((existing) => (
                          <button
                            key={existing}
                            type="button"
                            onClick={() => setRenameName(existing)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border cursor-pointer ${
                              renameName.trim().toLowerCase() === existing.toLowerCase()
                                ? "bg-[#4A1942] text-white border-[#4A1942]"
                                : "bg-white text-[#4A1942] border-[#4A1942]/40 hover:bg-[#F3EFEA]"
                            }`}
                          >
                            {existing}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {renameName.trim() &&
                  existingParcelNames.some(
                    (n) =>
                      n.toLowerCase() === renameName.trim().toLowerCase() &&
                      n.toLowerCase() !== renameTarget.parcel.name.trim().toLowerCase()
                  ) && (
                    <p className="text-xs font-extrabold text-[#1E6B43] bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2">
                      Al guardar, esta parcela se agrupará automáticamente con «{renameName.trim()}».
                    </p>
                  )}
              </>
            )}

            {renameError && (
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                {renameError}
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={renaming || !renameName.trim()}
                className="flex-1 min-h-[50px] rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {renaming ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                {renaming ? "Guardando..." : "Guardar nombre"}
              </button>
              <button
                type="button"
                disabled={renaming}
                onClick={() => setRenameTarget(null)}
                className="min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-stone-800 cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal para agrupar varias parcelas bajo el mismo nombre identificativo */}
      {showGroupModal && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!groupingSaving) setShowGroupModal(false);
          }}
        >
          <form
            onSubmit={submitGroupParcels}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 max-w-lg w-full max-h-[90vh] flex flex-col gap-4 shadow-2xl"
          >
            <div>
              <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#4A1942]" />
                Agrupar parcelas con el mismo nombre
              </h3>
              <p className="text-sm font-semibold text-stone-600 mt-1">
                Marca las parcelas que pertenecen a la misma finca (por ejemplo, separadas por un camino) y ponles un nombre identificativo común.
              </p>
            </div>

            <div className="overflow-y-auto space-y-2 pr-1 max-h-64">
              {by_parcel.map((p) => {
                const checked = groupCandidateIds.includes(p.parcel_id);
                return (
                  <label
                    key={p.parcel_id}
                    className={`flex items-start gap-3 p-3 rounded-xl border-2 cursor-pointer transition-colors ${
                      checked
                        ? "bg-[#FEF9E7] border-[#4A1942]"
                        : "bg-[#FAF8F5] border-[#DFD6CC] hover:border-[#4A1942]/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleGroupCandidate(p.parcel_id)}
                      className="w-5 h-5 mt-0.5 accent-[#4A1942] shrink-0"
                    />
                    <div className="text-sm">
                      <p className="font-black text-stone-950">{p.name}</p>
                      <p className="text-xs font-semibold text-stone-600">
                        {p.crop_type} · {formatNumber(p.hectares, 2)} ha
                        {p.sigpac_ref ? ` · SIGPAC ${p.sigpac_ref}` : ""}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-extrabold text-stone-800">
                Nombre identificativo común *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                placeholder="Ej: La Hoya"
                value={groupNewName}
                onChange={(e) => setGroupNewName(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border-2 border-[#DFD6CC] focus:border-[#4A1942] focus:outline-none font-bold"
              />
              {existingParcelNames.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-stone-600">Usar nombre existente:</span>
                  {existingParcelNames.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setGroupNewName(name)}
                      className="px-2 py-0.5 rounded-lg bg-[#FAF8F5] hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-[11px] font-extrabold cursor-pointer"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {groupingError && (
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                {groupingError}
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={groupingSaving || groupCandidateIds.length < 2 || !groupNewName.trim()}
                className="flex-1 min-h-[50px] rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C] font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {groupingSaving ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Layers className="w-5 h-5" />
                )}
                {groupingSaving
                  ? "Agrupando..."
                  : `Agrupar ${groupCandidateIds.length || ""} parcelas`}
              </button>
              <button
                type="button"
                disabled={groupingSaving}
                onClick={() => setShowGroupModal(false)}
                className="min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-stone-800 cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de confirmación para eliminar una parcela */}
      {parcelToDelete && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingParcel) setParcelToDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-parcel-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#B91C1C] rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-red-100 text-[#B91C1C] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 id="delete-parcel-title" className="text-xl font-black text-stone-950">
                  ¿Eliminar esta parcela?
                </h3>
                <p className="text-sm font-semibold text-stone-700">
                  Vas a eliminar{" "}
                  <strong className="text-stone-950">{parcelToDelete.name}</strong> (
                  {parcelToDelete.crop_type} · {formatNumber(parcelToDelete.hectares, 2)} ha
                  {parcelToDelete.sigpac_ref ? ` · SIGPAC ${parcelToDelete.sigpac_ref}` : ""}) de tu
                  explotación.
                </p>
              </div>
            </div>

            <div className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-xl p-3.5 text-sm font-semibold text-stone-800 space-y-1">
              {parcelToDelete.transaction_ids.length > 0 ? (
                <p>
                  Esta parcela tiene{" "}
                  <strong className="text-stone-950">
                    {parcelToDelete.transaction_ids.length} apunte(s) económico(s)
                  </strong>{" "}
                  vinculado(s). <strong>No se borrarán tus facturas ni cobros</strong>: pasarán a
                  quedar como apuntes generales de la explotación.
                </p>
              ) : (
                <p>
                  Se eliminará la parcela y su contorno del visor SIGPAC. Esta acción no se puede
                  deshacer.
                </p>
              )}
            </div>

            {deleteParcelError && (
              <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
                {deleteParcelError}
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={deletingParcel}
                onClick={confirmDeleteParcel}
                className="flex-1 min-h-[50px] rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {deletingParcel ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Trash2 className="w-5 h-5" />
                )}
                {deletingParcel ? "Eliminando..." : "Sí, eliminar parcela"}
              </button>
              <button
                type="button"
                disabled={deletingParcel}
                onClick={() => setParcelToDelete(null)}
                className="min-h-[50px] px-4 rounded-xl border-2 border-[#DFD6CC] hover:bg-stone-100 font-extrabold text-stone-800 cursor-pointer disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <TraceabilityDrawer
        open={drawerOpen}
        title={drawerTitle}
        subtitle={drawerSubtitle}
        loading={drawerLoading}
        transactions={drawerTxs}
        onClose={() => setDrawerOpen(false)}
        onDelete={handleDeleteFromDrawer}
      />

      <ParcelActivitiesDrawer
        open={activitiesDrawerOpen}
        title={activitiesTitle}
        subtitle={activitiesSubtitle}
        loading={activitiesLoading}
        items={activitiesItems}
        summary={activitiesSummary}
        onClose={() => setActivitiesDrawerOpen(false)}
      />
    </div>
  );
}
