"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  MapPinned,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/components/AuthContext";
import type {
  FarmOverviewResponse,
  FarmProfile,
  MissingGap,
  ParcelOverview,
  SigpacRecinto,
  Transaction,
} from "@/types/agro";
import { formatEuro, formatNumber } from "@/lib/format";
import { TraceabilityDrawer } from "@/components/TraceabilityDrawer";
import { SigpacMap } from "@/components/SigpacMap";
import { SigpacImportPanel } from "@/components/SigpacImportPanel";
import { ParcelWeatherCard } from "@/components/ParcelWeatherCard";

export default function TuExplotacionPage() {
  const { user, activeCompany } = useAuth();
  const [overview, setOverview] = useState<FarmOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Previsión del tiempo agrícola y parcela seleccionada en el visor SIGPAC
  const [weatherParcelId, setWeatherParcelId] = useState<number | null>(null);
  const [selectedParcelId, setSelectedParcelId] = useState<number | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  // Integración SIGPAC + Mapa satélite PNOA (selección por toque activa desde el primer momento)
  const [showSigpacPanel, setShowSigpacPanel] = useState(false);
  const [sigpacPickMode, setSigpacPickMode] = useState(true);
  const [sigpacRecintos, setSigpacRecintos] = useState<SigpacRecinto[]>([]);
  const [sigpacPointLoading, setSigpacPointLoading] = useState(false);
  const [sigpacPointError, setSigpacPointError] = useState<string | null>(null);

  // Trazabilidad
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTitle, setDrawerTitle] = useState("");
  const [drawerSubtitle, setDrawerSubtitle] = useState("");
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTxs, setDrawerTxs] = useState<Transaction[]>([]);

  // Modal rápido para "Me falta un dato"
  const [activeGap, setActiveGap] = useState<MissingGap | null>(null);
  const [gapAmount, setGapAmount] = useState("");
  const [gapConcept, setGapConcept] = useState("");
  const [gapSaving, setGapSaving] = useState(false);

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
    setSelectedParcelId(null);
    setWeatherParcelId(null);
    refresh();
  }, [user, activeCompany?.id]);

  useEffect(() => {
    if (!parcelToDelete) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !deletingParcel) {
        setParcelToDelete(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [parcelToDelete, deletingParcel]);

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
      setSelectedParcelId(null);
      return;
    }
    setSigpacRecintos([]);
    setSigpacPointError(null);
    setSelectedParcelId(p.parcel_id);
    setWeatherParcelId(p.parcel_id);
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

  function startFillGap(gap: MissingGap) {
    setActiveGap(gap);
    setGapConcept(gap.suggested_concept);
    setGapAmount("");
  }

  async function submitFillGap(e: React.FormEvent) {
    e.preventDefault();
    if (!activeGap) return;
    const amount = Number(gapAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return;

    setGapSaving(true);
    try {
      await api.createTransaction({
        tx_date: new Date().toISOString().slice(0, 10),
        concept: gapConcept.trim() || activeGap.suggested_concept,
        tx_type: activeGap.tx_type || "gasto",
        category: activeGap.category,
        amount,
        parcel_id: activeGap.parcel_id,
        status: "confirmado",
        source: "manual",
        is_estimated: false,
      });
      setActiveGap(null);
      await refresh();
    } finally {
      setGapSaving(false);
    }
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
      if (selectedParcelId === target.parcel_id) {
        setSelectedParcelId(null);
      }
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
    if (!window.confirm("¿Cargar la finca de ejemplo (Virginia · 12 ha de viñedo)? Sustituirá los datos actuales.")) {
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
    by_category,
    monthly_hours,
    negative_parcel_alerts,
    missing_gaps,
  } = overview;

  const maxAbsParcel = Math.max(1, ...by_parcel.map((p) => Math.abs(p.dinero_limpio)));
  const maxHour = Math.max(
    profile.free_hours_per_month * 1.2,
    ...monthly_hours.map((m) => m.hours)
  );
  const expenseCategories = by_category.filter((c) => c.tx_type === "gasto");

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
          <h2 className="text-3xl font-black text-stone-950 mt-0.5">Tu explotación</h2>
          <p className="text-base text-stone-700 font-semibold">
            Lo que te deja cada parcela esta campaña. Pulsa en cualquiera para ver sus cuentas exactas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowSigpacPanel((v) => !v)}
            className="min-h-[46px] px-4 rounded-xl bg-[#F2C94C] hover:bg-[#E5B83B] border-2 border-[#D4A72C] text-[#381132] font-black text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MapPinned className="w-4 h-4" />
            Importar de SIGPAC
          </button>
          <button
            type="button"
            onClick={() => setShowProfileForm((v) => !v)}
            className="min-h-[46px] px-4 rounded-xl bg-white border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings2 className="w-4 h-4" />
            Mis ahorros y horas
          </button>
          <button
            type="button"
            onClick={() => setShowParcelForm((v) => !v)}
            className="min-h-[46px] px-4 rounded-xl bg-[#4A1942] text-white font-extrabold text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Parcela manual
          </button>
        </div>
      </section>

      {/* Resumen clicable superior */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() =>
            openTraceability("Lo que te deja en total", "Todos los apuntes confirmados", summary.all_transaction_ids)
          }
          className="bg-[#4A1942] hover:bg-[#381132] text-white rounded-2xl p-5 text-left cursor-pointer shadow-sm"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#F2C94C]">
            Lo que te deja limpio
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
            openTraceability("Lo que ha entrado", "Ventas de cosecha y ayudas confirmadas", summary.ingresos_transaction_ids)
          }
          className="bg-white hover:bg-emerald-50 border-2 border-[#DFD6CC] rounded-2xl p-5 text-left cursor-pointer"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#1E6B43]">Lo que entra</p>
          <p className="text-3xl font-black text-stone-950 mt-1">{formatEuro(summary.total_ingresos)}</p>
          <p className="text-xs font-bold text-stone-600 mt-1.5 flex items-center gap-1">
            Ver {summary.ingresos_transaction_ids.length} cobros <ChevronRight className="w-4 h-4" />
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            openTraceability("Lo que ha salido", "Facturas, jornales y gastos confirmados", summary.gastos_transaction_ids)
          }
          className="bg-white hover:bg-red-50 border-2 border-[#DFD6CC] rounded-2xl p-5 text-left cursor-pointer"
        >
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#B91C1C]">Lo que sale</p>
          <p className="text-3xl font-black text-stone-950 mt-1">{formatEuro(summary.total_gastos)}</p>
          <p className="text-xs font-bold text-stone-600 mt-1.5 flex items-center gap-1">
            Coste: {formatEuro(summary.coste_real_por_ha)}/ha <ChevronRight className="w-4 h-4" />
          </p>
        </button>
      </section>

      {/* Formulario desplegable: Mis ahorros y horas libres */}
      {showProfileForm && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 space-y-4 shadow-sm"
        >
          <h3 className="text-lg font-black text-stone-950">
            Tu economía familiar y tiempo disponible (para calcular las 5 preguntas)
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
                onChange={(e) => setProfileDraft({ ...profileDraft, savings_eur: Number(e.target.value) })}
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
                  setProfileDraft({ ...profileDraft, free_hours_per_month: Number(e.target.value) })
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
            placeholder="Cultivo (ej. Viñedo, Olivar)"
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
          selectedParcelId={selectedParcelId}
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
          onOpenParcelAccounts={handleOpenParcelAccounts}
          onDeleteParcel={requestDeleteParcel}
        />
      </div>

      {/* PANEL DE BÚSQUEDA POR REFERENCIA SIGPAC (Polígono / Parcela / Recinto) */}
      {showSigpacPanel && (
        <SigpacImportPanel
          externalRecintos={sigpacRecintos}
          externalLoading={sigpacPointLoading}
          externalError={sigpacPointError}
          onRecintosFound={setSigpacRecintos}
          onParcelImported={async () => {
            await refresh();
          }}
        />
      )}

      {/* PREVISIÓN METEOROLÓGICA AGRÍCOLA 7 DÍAS POR PARCELA (OPEN-METEO) */}
      <ParcelWeatherCard
        parcels={by_parcel}
        selectedParcelId={weatherParcelId}
        onSelectParcel={(id) => {
          setWeatherParcelId(id);
          setSelectedParcelId(id);
        }}
      />

      {/* LISTA VISUAL DE PARCELAS CON DATO REAL / ESTIMADO (estilo pantalla Besana) */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-5 shadow-sm">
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
              Aún no has añadido parcelas. Pulsa «Nueva parcela» o carga el ejemplo abajo.
            </p>
          ) : (
            by_parcel.map((p) => {
              const isLoss = p.dinero_limpio < 0;
              const isSelected = selectedParcelId === p.parcel_id;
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
                      {formatNumber(p.hectares, 2)} ha · {formatEuro(p.dinero_limpio_por_ha)} por hectárea
                      {p.sigpac_ref ? ` · SIGPAC ${p.sigpac_ref}` : ""}
                      {p.sigpac_slope_pct !== null && p.sigpac_slope_pct !== undefined
                        ? ` · Pend. ${p.sigpac_slope_pct}%`
                        : ""}
                    </span>
                    <div className="flex items-center gap-2">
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

        {/* Aviso "Me falta un dato" en amarillo cálido */}
        {missing_gaps.length > 0 && (
          <div className="space-y-3 pt-1">
            {missing_gaps.slice(0, 3).map((gap) => (
              <div
                key={gap.id}
                className="bg-[#FEF9E7] border-2 border-[#E5C158] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="text-base font-black text-stone-950 flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
                    {gap.title}
                  </p>
                  <p className="text-sm sm:text-base font-semibold text-stone-800">
                    {gap.question}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startFillGap(gap)}
                  className="min-h-[46px] px-4 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-extrabold text-sm shrink-0 cursor-pointer"
                >
                  Añadir dato
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* TU TRABAJO MES A MES (HORAS VS TUS HORAS LIBRES) */}
      <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
              <Clock className="w-6 h-6 text-[#4A1942]" />
              Tu trabajo mes a mes
            </h3>
            <p className="text-sm font-semibold text-stone-600">
              Tus horas libres al mes: <strong className="text-stone-950">{profile.free_hours_per_month} h</strong>. Los meses en rojo superan lo que te da de sí.
            </p>
          </div>
          <Link
            href="/simuladores?tab=mechanize"
            className="text-sm font-black text-[#4A1942] hover:underline"
          >
            Simular cómo bajar horas →
          </Link>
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
              const pct = Math.max(8, Math.round((m.hours / maxHour) * 100));
              return (
                <div key={m.key} className="flex flex-col items-center justify-end h-full gap-1">
                  <span
                    className={`text-xs font-black ${
                      m.overloaded ? "text-[#B91C1C]" : "text-stone-600"
                    }`}
                  >
                    {m.overloaded ? Math.round(m.hours) : ""}
                  </span>
                  <div
                    className={`w-full max-w-[34px] rounded-t-md transition-all ${
                      m.overloaded ? "bg-[#B91C1C]" : "bg-[#C2B7C0]"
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

      {/* ¿EN QUÉ SE VA EL DINERO? */}
      {expenseCategories.length > 0 && (
        <section className="bg-white border-2 border-[#DFD6CC] rounded-3xl p-5 sm:p-6 space-y-4 shadow-sm">
          <h3 className="text-xl font-black text-stone-950">¿En qué se va el dinero?</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {expenseCategories.map((cat) => (
              <button
                key={cat.category}
                type="button"
                onClick={() =>
                  openTraceability(
                    cat.label,
                    `${cat.count} apuntes (${formatNumber(cat.share_pct)}% de tus gastos)`,
                    cat.transaction_ids
                  )
                }
                className="p-3.5 rounded-2xl border-2 border-[#EFEAE3] hover:border-[#4A1942] bg-[#FAF8F5] text-left space-y-2 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-stone-950">{cat.label}</span>
                  <span className="font-black text-[#B91C1C]">{formatEuro(cat.total)}</span>
                </div>
                <div className="w-full h-2.5 bg-[#E7E0D8] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#4A1942] rounded-full"
                    style={{ width: `${Math.min(100, Math.max(5, cat.share_pct))}%` }}
                  />
                </div>
                <p className="text-xs font-bold text-stone-600">
                  {cat.count} apunte(s) · {formatNumber(cat.share_pct)}% del gasto · Ver detalle →
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* PRINCIPIO DE SOBERANÍA: "Los datos son suyos. Puede llevárselos o borrarlos." */}
      <section className="bg-[#F3EFEA] border-2 border-[#DFD6CC] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="font-black text-stone-950 text-base">Tus datos son solo tuyos</p>
          <p className="text-sm font-semibold text-stone-700">
            Ningún banco ni vendedor los ve. Puedes llevártelos en un archivo o borrarlos cuando quieras.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#4A1942] text-[#4A1942] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar datos
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-800 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Cargar ejemplo viñedo
          </button>
          <button
            type="button"
            onClick={handleClearAllData}
            className="min-h-[44px] px-3.5 rounded-xl bg-white border-2 border-red-300 text-[#B91C1C] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Borrar todo
          </button>
        </div>
      </section>

      {/* Modal para completar un hueco */}
      {activeGap && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={submitFillGap}
            className="bg-white border-2 border-[#4A1942] rounded-2xl p-5 max-w-md w-full space-y-4 shadow-2xl"
          >
            <h3 className="text-xl font-black text-stone-950">{activeGap.title}</h3>
            <p className="text-sm text-stone-700 font-semibold">{activeGap.question}</p>
            <div>
              <label className="block text-sm font-extrabold text-stone-800 mb-1">Concepto</label>
              <input
                type="text"
                required
                value={gapConcept}
                onChange={(e) => setGapConcept(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border-2 border-[#DFD6CC] font-bold"
              />
            </div>
            <div>
              <label className="block text-sm font-extrabold text-stone-800 mb-1">
                Importe en euros (€)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                autoFocus
                placeholder="Ej: 7500"
                value={gapAmount}
                onChange={(e) => setGapAmount(e.target.value)}
                className="w-full min-h-[52px] px-3.5 rounded-xl border-2 border-[#DFD6CC] text-xl font-black"
              />
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="submit"
                disabled={gapSaving}
                className="flex-1 min-h-[52px] rounded-xl bg-[#F2C94C] text-[#381132] border-2 border-[#D4A72C] font-black flex items-center justify-center gap-2 cursor-pointer"
              >
                {gapSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                Guardar dato real
              </button>
              <button
                type="button"
                onClick={() => setActiveGap(null)}
                className="min-h-[52px] px-4 rounded-xl border-2 border-[#DFD6CC] font-bold text-stone-800 cursor-pointer"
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
    </div>
  );
}
