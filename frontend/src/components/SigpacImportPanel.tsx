"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Crosshair,
  Loader2,
  MapPinned,
  Search,
} from "lucide-react";
import { api } from "@/lib/api";
import type {
  SigpacMunicipality,
  SigpacProvince,
  SigpacRecinto,
} from "@/types/agro";
import { formatNumber } from "@/lib/format";

interface SigpacImportPanelProps {
  externalRecintos: SigpacRecinto[];
  externalLoading: boolean;
  externalError: string | null;
  existingParcelNames?: string[];
  onRecintosFound: (recintos: SigpacRecinto[]) => void;
  onParcelImported: () => Promise<void>;
}

export function SigpacImportPanel({
  externalRecintos,
  externalLoading,
  externalError,
  existingParcelNames = [],
  onRecintosFound,
  onParcelImported,
}: SigpacImportPanelProps) {
  const [provinces, setProvinces] = useState<SigpacProvince[]>([]);
  const [municipalities, setMunicipalities] = useState<SigpacMunicipality[]>([]);
  const [loadingMunis, setLoadingMunis] = useState(false);

  const [provincia, setProvincia] = useState<number>(13); // Ciudad Real por defecto
  const [municipio, setMunicipio] = useState<string>("");
  const [poligono, setPoligono] = useState<string>("");
  const [parcela, setParcela] = useState<string>("");
  const [recinto, setRecinto] = useState<string>("");

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customNames, setCustomNames] = useState<Record<string, string>>({});
  const [savingRef, setSavingRef] = useState<string | null>(null);
  const [savedRefs, setSavedRefs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .sigpacProvinces()
      .then(setProvinces)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoadingMunis(true);
    setMunicipalities([]);
    setMunicipio("");
    api
      .sigpacMunicipalities(provincia)
      .then((list) => setMunicipalities(list))
      .catch(() => setMunicipalities([]))
      .finally(() => setLoadingMunis(false));
  }, [provincia]);

  async function handleSearchRef(e: React.FormEvent) {
    e.preventDefault();
    const mu = Number(municipio);
    const po = Number(poligono);
    const pa = Number(parcela);
    const re = recinto.trim() ? Number(recinto) : undefined;
    if (!mu || !po || !pa) {
      setError("Indica Municipio, Polígono y Parcela.");
      return;
    }

    setSearching(true);
    setError(null);
    try {
      const found = await api.sigpacLookup({
        provincia,
        municipio: mu,
        poligono: po,
        parcela: pa,
        recinto: re,
      });
      onRecintosFound(found);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se encontró el recinto en SIGPAC.");
      onRecintosFound([]);
    } finally {
      setSearching(false);
    }
  }

  function handleGpsSearch() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Tu navegador no permite usar GPS.");
      return;
    }
    setSearching(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const found = await api.sigpacByPoint(pos.coords.latitude, pos.coords.longitude);
          onRecintosFound(found);
        } catch (err) {
          setError(err instanceof Error ? err.message : "No se encontró recinto SIGPAC en tu ubicación.");
        } finally {
          setSearching(false);
        }
      },
      () => {
        setSearching(false);
        setError("No se pudo obtener la ubicación GPS. Permite el acceso a ubicación en tu móvil.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleImportRecinto(r: SigpacRecinto) {
    setSavingRef(r.sigpac_ref);
    setError(null);
    try {
      const name = (customNames[r.sigpac_ref] || r.suggested_name).trim();
      await api.createParcel({
        name,
        crop_type: r.uso_label,
        hectares: r.hectares,
        irrigation_type: r.irrigation_type,
        sigpac_ref: r.sigpac_ref,
        sigpac_uso: r.uso_sigpac,
        sigpac_slope_pct: r.pendiente_media,
        sigpac_irrigation_coef: r.coef_regadio,
        sigpac_geojson: r.geometry,
        notes: r.slope_warning || `Importada de SIGPAC (${r.sigpac_ref})`,
      });
      setSavedRefs((prev) => ({ ...prev, [r.sigpac_ref]: true }));
      await onParcelImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la parcela.");
    } finally {
      setSavingRef(null);
    }
  }

  const activeError = error || externalError;
  const busy = searching || externalLoading;

  return (
    <div className="bg-white border-2 border-[#4A1942] rounded-3xl p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xl font-black text-stone-950 flex items-center gap-2">
            <MapPinned className="w-6 h-6 text-[#4A1942]" />
            Importar parcela oficial desde SIGPAC
          </h3>
          <p className="text-sm font-semibold text-stone-600">
            Rellena hectáreas exactas, uso agrícola, secano/regadío, pendiente y contorno en el mapa automáticamente.
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGpsSearch}
          className="min-h-[44px] px-4 rounded-xl bg-[#FEF9E7] hover:bg-[#FDF2C8] border-2 border-[#E5C158] text-[#381132] font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Crosshair className="w-4 h-4 text-[#4A1942]" />
          Buscar con mi GPS actual
        </button>
      </div>

      <form onSubmit={handleSearchRef} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
        <div className="col-span-2">
          <label className="block text-xs font-extrabold text-stone-700 mb-1">Provincia</label>
          <select
            value={provincia}
            onChange={(e) => setProvincia(Number(e.target.value))}
            className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
          >
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {String(p.code).padStart(2, "0")} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-2">
          <label className="block text-xs font-extrabold text-stone-700 mb-1">
            Municipio {loadingMunis ? "(cargando...)" : ""}
          </label>
          {municipalities.length > 0 ? (
            <select
              value={municipio}
              onChange={(e) => setMunicipio(e.target.value)}
              required
              className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
            >
              <option value="">-- Elige municipio --</option>
              {municipalities.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.name} ({m.code})
                </option>
              ))}
            </select>
          ) : (
            <input
              type="number"
              required
              min="1"
              placeholder="Cód. municipio (ej. 97)"
              value={municipio}
              onChange={(e) => setMunicipio(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-extrabold text-stone-700 mb-1">Polígono *</label>
          <input
            type="number"
            required
            min="1"
            placeholder="Ej: 12"
            value={poligono}
            onChange={(e) => setPoligono(e.target.value)}
            className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-extrabold text-stone-700 mb-1">Parcela *</label>
          <input
            type="number"
            required
            min="1"
            placeholder="Ej: 45"
            value={parcela}
            onChange={(e) => setParcela(e.target.value)}
            className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-extrabold text-sm"
          />
        </div>

        <div className="col-span-2 sm:col-span-2">
          <label className="block text-xs font-extrabold text-stone-700 mb-1">
            Recinto (vacío = todos)
          </label>
          <input
            type="number"
            min="1"
            placeholder="Opcional"
            value={recinto}
            onChange={(e) => setRecinto(e.target.value)}
            className="w-full min-h-[46px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
          />
        </div>

        <div className="col-span-2 sm:col-span-4 flex items-end">
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[46px] px-5 rounded-xl bg-[#4A1942] hover:bg-[#381132] text-white font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin text-[#F2C94C]" /> : <Search className="w-4 h-4 text-[#F2C94C]" />}
            Consultar recinto oficial en SIGPAC
          </button>
        </div>
      </form>

      {activeError && (
        <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3 text-sm font-bold text-[#B91C1C]">
          {activeError}
        </div>
      )}

      {/* Resultados SIGPAC encontrados */}
      {externalRecintos.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-[#EFEAE3]">
          <p className="text-sm font-black text-[#4A1942]">
            {externalRecintos.length} recinto(s) encontrado(s) en SIGPAC (ya dibujado en amarillo en el mapa):
          </p>

          <div className="space-y-3">
            {externalRecintos.map((r) => {
              const isSaved = Boolean(savedRefs[r.sigpac_ref]);
              const isSaving = savingRef === r.sigpac_ref;
              return (
                <div
                  key={r.sigpac_ref}
                  className="bg-[#FAF8F5] border-2 border-[#DFD6CC] rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black px-2.5 py-1 rounded-md bg-[#4A1942] text-white">
                        SIGPAC {r.sigpac_ref}
                      </span>
                      <span className="text-xs font-extrabold px-2.5 py-1 rounded-md bg-emerald-100 text-[#1E6B43]">
                        {formatNumber(r.hectares, 2)} ha
                      </span>
                      <span className="text-xs font-extrabold px-2.5 py-1 rounded-md bg-white border border-[#DFD6CC] text-stone-800">
                        {r.uso_label} ({r.uso_sigpac})
                      </span>
                      <span className="text-xs font-bold text-stone-700">
                        {r.irrigation_type === "secano" ? "Secano" : `Regadío (${r.coef_regadio ?? 100}%)`}
                      </span>
                      {r.pendiente_media !== null && (
                        <span className="text-xs font-bold text-stone-700">
                          Pendiente: {r.pendiente_media}%
                        </span>
                      )}
                    </div>
                  </div>

                  {r.slope_warning && (
                    <p className="text-xs font-extrabold text-amber-900 bg-[#FEF9E7] border border-[#E5C158] rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {r.slope_warning}
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={customNames[r.sigpac_ref] ?? r.suggested_name}
                      onChange={(e) =>
                        setCustomNames((prev) => ({ ...prev, [r.sigpac_ref]: e.target.value }))
                      }
                      placeholder="Nombre identificativo de esta parcela"
                      className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] bg-white font-bold text-sm"
                    />
                    <button
                      type="button"
                      disabled={isSaved || isSaving}
                      onClick={() => handleImportRecinto(r)}
                      className={`min-h-[44px] px-5 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 ${
                        isSaved
                          ? "bg-[#1E6B43] text-white"
                          : "bg-[#F2C94C] hover:bg-[#E5B83B] text-[#381132] border-2 border-[#D4A72C]"
                      }`}
                    >
                      {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      {isSaved ? "Guardada en tu finca" : "Añadir a mi explotación"}
                    </button>
                  </div>
                  {existingParcelNames.length > 0 && !isSaved && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-bold text-stone-600">
                        O agrúpala con una parcela existente:
                      </span>
                      {existingParcelNames.map((existingName) => (
                        <button
                          key={existingName}
                          type="button"
                          onClick={() =>
                            setCustomNames((prev) => ({
                              ...prev,
                              [r.sigpac_ref]: existingName,
                            }))
                          }
                          className="px-2 py-0.5 rounded-lg bg-white hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-[11px] font-extrabold cursor-pointer transition-colors"
                        >
                          {existingName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
