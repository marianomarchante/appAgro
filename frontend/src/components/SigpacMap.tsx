"use client";

import React, { useEffect, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import {
  AlertTriangle,
  Check,
  Crosshair,
  Grid2X2,
  Layers,
  Loader2,
  MapPin,
  MousePointerClick,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { ParcelOverview, SigpacRecinto } from "@/types/agro";
import { api } from "@/lib/api";
import { formatEuro, formatNumber } from "@/lib/format";

interface SigpacMapProps {
  parcels: ParcelOverview[];
  selectedParcelId?: number | null;
  selectedParcelIds?: number[];
  previewRecintos: SigpacRecinto[];
  pickMode: boolean;
  loadingPoint?: boolean;
  pointError?: string | null;
  onTogglePickMode: () => void;
  onMapPointSelected: (lat: number, lon: number) => void;
  onClearPreview: () => void;
  onParcelSaved: () => Promise<void>;
  onSelectParcel?: (parcel: ParcelOverview | null) => void;
  onSelectParcelGroup?: (parcels: ParcelOverview[]) => void;
  onOpenParcelAccounts?: (parcel: ParcelOverview) => void;
  onOpenGroupAccounts?: (groupName: string, parcels: ParcelOverview[]) => void;
  onOpenParcelActivities?: (parcel: ParcelOverview) => void;
  onOpenGroupActivities?: (groupName: string, parcels: ParcelOverview[]) => void;
  onRenameParcel?: (parcel: ParcelOverview) => void;
  onRenameGroup?: (groupName: string, parcels: ParcelOverview[]) => void;
  onDeleteParcel?: (parcel: ParcelOverview) => void;
}

export function SigpacMap({
  parcels,
  selectedParcelId = null,
  selectedParcelIds,
  previewRecintos,
  pickMode,
  loadingPoint = false,
  pointError = null,
  onTogglePickMode,
  onMapPointSelected,
  onClearPreview,
  onParcelSaved,
  onSelectParcel,
  onSelectParcelGroup,
  onOpenParcelAccounts,
  onOpenGroupAccounts,
  onOpenParcelActivities,
  onOpenGroupActivities,
  onRenameParcel,
  onRenameGroup,
  onDeleteParcel,
}: SigpacMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const leafletRef = useRef<typeof LeafletNS | null>(null);
  const parcelsLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const parcelLayersByIdRef = useRef<Map<number, LeafletNS.GeoJSON>>(new Map());
  const previewLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const tileLayerRef = useRef<LeafletNS.TileLayer | null>(null);
  const catastroWmsRef = useRef<LeafletNS.TileLayer.WMS | null>(null);
  const clickMarkerRef = useRef<LeafletNS.CircleMarker | null>(null);

  const pickModeRef = useRef(pickMode);
  pickModeRef.current = pickMode;
  const onPointRef = useRef(onMapPointSelected);
  onPointRef.current = onMapPointSelected;
  const onSelectParcelRef = useRef(onSelectParcel);
  onSelectParcelRef.current = onSelectParcel;

  const [baseLayer, setBaseLayer] = useState<"pnoa" | "osm">("pnoa");
  const [showBoundaries, setShowBoundaries] = useState<boolean>(true);
  const [currentZoom, setCurrentZoom] = useState<number>(15);
  const [locating, setLocating] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  // Buscador rápido de pueblo
  const [placeQuery, setPlaceQuery] = useState("");
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);

  // Guardado rápido directamente desde el visor del mapa (sin tener que hacer scroll)
  const [inlineNames, setInlineNames] = useState<Record<string, string>>({});
  const [savingRef, setSavingRef] = useState<string | null>(null);
  const [savedRefs, setSavedRefs] = useState<Record<string, boolean>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;

      // Centrado en zona rural junto a Villarta de San Juan (La Mancha) a zoom 15
      const map = L.map(containerRef.current, {
        center: [39.244, -3.412],
        zoom: 15,
        zoomControl: true,
      });

      const pnoa = L.tileLayer(
        "https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg",
        {
          maxZoom: 19,
          minZoom: 5,
          attribution: "© IGN España · PNOA Ortofoto",
        }
      );
      pnoa.addTo(map);
      tileLayerRef.current = pnoa;

      // Capa oficial WMS del Catastro (lindes y números de parcela)
      const catastroWms = L.tileLayer.wms(
        "https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx",
        {
          layers: "Catastro",
          format: "image/png",
          transparent: true,
          version: "1.1.1",
          minZoom: 14,
          maxZoom: 19,
          opacity: 0.9,
          attribution: "Dirección General del Catastro",
        }
      );
      catastroWmsRef.current = catastroWms;
      catastroWms.addTo(map);

      parcelsLayerRef.current = L.layerGroup().addTo(map);
      previewLayerRef.current = L.layerGroup().addTo(map);

      map.on("zoomend", () => {
        setCurrentZoom(map.getZoom());
      });

      // Tocar cualquier punto del mapa en modo selección consulta SIGPAC inmediatamente
      map.on("click", (ev: LeafletNS.LeafletMouseEvent) => {
        if (pickModeRef.current) {
          if (clickMarkerRef.current) {
            map.removeLayer(clickMarkerRef.current);
          }
          clickMarkerRef.current = L.circleMarker([ev.latlng.lat, ev.latlng.lng], {
            radius: 9,
            color: "#4A1942",
            weight: 3,
            fillColor: "#F2C94C",
            fillOpacity: 1,
          }).addTo(map);
          onPointRef.current(ev.latlng.lat, ev.latlng.lng);
        }
      });

      mapRef.current = map;
      setCurrentZoom(map.getZoom());
      setMapReady(true);
    }

    initMap();
    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  const activeSelectedIds = React.useMemo(() => {
    if (selectedParcelIds && selectedParcelIds.length > 0) return selectedParcelIds;
    if (selectedParcelId !== null) return [selectedParcelId];
    return [];
  }, [selectedParcelIds, selectedParcelId]);

  const activeSelectedKey = activeSelectedIds.join(",");

  // Revalidar tamaño del lienzo Leaflet cada vez que cambian las barras superiores/inferiores
  useEffect(() => {
    if (!mapRef.current) return;
    const t = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 80);
    return () => clearTimeout(t);
  }, [pickMode, loadingPoint, previewRecintos.length, pointError, activeSelectedKey]);

  // Al activar modo selección, asegurar lindes visibles
  useEffect(() => {
    if (pickMode) {
      setShowBoundaries(true);
      if (mapRef.current && mapRef.current.getZoom() < 15) {
        mapRef.current.setZoom(15);
      }
    }
  }, [pickMode]);

  // Mostrar / ocultar capa de lindes del Catastro
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const catastro = catastroWmsRef.current;
    if (showBoundaries) {
      if (catastro && !map.hasLayer(catastro)) catastro.addTo(map);
    } else {
      if (catastro && map.hasLayer(catastro)) map.removeLayer(catastro);
    }
  }, [showBoundaries, mapReady]);

  // Cambiar capa base (Satélite PNOA vs Caminos OSM)
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map || !mapReady) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const nextLayer =
      baseLayer === "pnoa"
        ? L.tileLayer("https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg", {
            maxZoom: 19,
            minZoom: 5,
            attribution: "© IGN España · PNOA Ortofoto",
          })
        : L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "© OpenStreetMap",
          });
    nextLayer.addTo(map);
    nextLayer.bringToBack();
    tileLayerRef.current = nextLayer;
  }, [baseLayer, mapReady]);

  // Dibujar polígonos de parcelas guardadas coloreados por rentabilidad (resaltando la seleccionada)
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = parcelsLayerRef.current;
    if (!L || !map || !layer || !mapReady) return;

    layer.clearLayers();
    parcelLayersByIdRef.current.clear();
    const allBounds = L.latLngBounds([]);
    const selectedSet = new Set(activeSelectedIds);
    const selectedLayers: LeafletNS.GeoJSON[] = [];
    const selectedBounds = L.latLngBounds([]);

    for (const p of parcels) {
      if (!p.sigpac_geojson) continue;
      const isSelected = selectedSet.has(p.parcel_id);
      const baseColor =
        p.dinero_limpio < 0
          ? "#B91C1C"
          : p.dinero_limpio > 0
          ? "#1E6B43"
          : "#4A1942";

      try {
        const geoLayer = L.geoJSON(
          p.sigpac_geojson as unknown as Parameters<typeof L.geoJSON>[0],
          {
            style: isSelected
              ? {
                  color: "#F2C94C",
                  weight: 5,
                  fillColor: "#4A1942",
                  fillOpacity: 0.48,
                }
              : {
                  color: baseColor,
                  weight: 3,
                  fillColor: baseColor,
                  fillOpacity: 0.34,
                },
          }
        );

        const slopeTxt =
          p.sigpac_slope_pct !== null && p.sigpac_slope_pct !== undefined
            ? `<br/>Pendiente: <b>${p.sigpac_slope_pct}%</b>`
            : "";
        const refTxt = p.sigpac_ref
          ? `<br/><span style="font-size:11px;color:#57534e">SIGPAC: ${p.sigpac_ref}</span>`
          : "";

        geoLayer.bindPopup(
          `<div style="min-width:195px;font-family:system-ui,sans-serif">
            <strong style="font-size:15px;color:#1c1917">${p.name}</strong><br/>
            <span style="font-size:12px;color:#57534e">${p.crop_type} · ${formatNumber(p.hectares, 2)} ha</span><br/>
            <div style="margin-top:6px;font-size:14px;font-weight:800;color:${baseColor}">
              Beneficio: ${formatEuro(p.dinero_limpio)} (${formatEuro(p.dinero_limpio_por_ha)}/ha)
            </div>
            ${slopeTxt}
            ${refTxt}
          </div>`
        );

        // Al pulsar una parcela propia en el visor, la seleccionamos automáticamente sin re-consultar SIGPAC
        geoLayer.on("click", (ev) => {
          L.DomEvent.stopPropagation(ev);
          if (onSelectParcelRef.current) {
            onSelectParcelRef.current(p);
          }
        });

        geoLayer.addTo(layer);
        parcelLayersByIdRef.current.set(p.parcel_id, geoLayer);

        if (isSelected) {
          geoLayer.bringToFront();
          selectedLayers.push(geoLayer);
          const sb = geoLayer.getBounds();
          if (sb.isValid()) selectedBounds.extend(sb);
        }

        const layerBounds = geoLayer.getBounds();
        if (layerBounds.isValid()) {
          allBounds.extend(layerBounds);
        }
      } catch {
        // ignorar geometría inválida
      }
    }

    if (previewRecintos.length === 0) {
      if (selectedBounds.isValid() && selectedLayers.length > 0) {
        map.fitBounds(selectedBounds.pad(0.4), { maxZoom: 17, animate: true });
        if (selectedLayers.length === 1) {
          try {
            selectedLayers[0].openPopup(selectedBounds.getCenter());
          } catch {
            // ignorar si el popup no puede abrirse todavía
          }
        }
      } else if (allBounds.isValid()) {
        map.fitBounds(allBounds.pad(0.25), { maxZoom: 17 });
      }
    }
  }, [parcels, activeSelectedKey, activeSelectedIds, mapReady, previewRecintos.length]);

  // Dibujar recintos SIGPAC recién tocados/buscados en amarillo brillante y abrir popup
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = previewLayerRef.current;
    if (!L || !map || !layer || !mapReady) return;

    layer.clearLayers();
    const bounds = L.latLngBounds([]);
    let firstLayer: LeafletNS.GeoJSON | null = null;

    for (const r of previewRecintos) {
      if (!r.geometry) continue;
      try {
        const geoLayer = L.geoJSON(
          r.geometry as unknown as Parameters<typeof L.geoJSON>[0],
          {
            style: {
              color: "#4A1942",
              weight: 3.5,
              dashArray: "6 4",
              fillColor: "#F2C94C",
              fillOpacity: 0.45,
            },
          }
        );
        geoLayer.bindPopup(
          `<div style="font-family:system-ui,sans-serif">
            <strong>SIGPAC ${r.sigpac_ref}</strong><br/>
            ${r.uso_label} (${r.uso_sigpac})<br/>
            Superficie: <b>${formatNumber(r.hectares, 2)} ha</b>
          </div>`
        );
        geoLayer.addTo(layer);
        if (!firstLayer) firstLayer = geoLayer;
        const lb = geoLayer.getBounds();
        if (lb.isValid()) bounds.extend(lb);
      } catch {
        // ignorar
      }
    }

    if (bounds.isValid()) {
      map.fitBounds(bounds.pad(0.3), { maxZoom: 17 });
      if (firstLayer) {
        try {
          firstLayer.openPopup(bounds.getCenter());
        } catch {
          // ignorar si el popup no puede abrirse todavía
        }
      }
    }
  }, [previewRecintos, mapReady]);

  async function handleSearchPlace(e: React.FormEvent) {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q || !mapRef.current) return;
    setSearchingPlace(true);
    setPlaceError(null);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=es&limit=1&q=${encodeURIComponent(q)}`,
        { headers: { Accept: "application/json" } }
      );
      const list = (await resp.json()) as Array<{ lat: string; lon: string }>;
      if (list && list[0]) {
        mapRef.current.setView([Number(list[0].lat), Number(list[0].lon)], 15);
      } else {
        setPlaceError("No se encontró ese pueblo en España. Prueba con otro nombre.");
      }
    } catch {
      setPlaceError("No se pudo buscar la localidad ahora.");
    } finally {
      setSearchingPlace(false);
    }
  }

  function handleLocateMe() {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        if (mapRef.current) {
          mapRef.current.setView([latitude, longitude], 16);
        }
        onMapPointSelected(latitude, longitude);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleQuickSaveRecinto(r: SigpacRecinto) {
    setSavingRef(r.sigpac_ref);
    setSaveError(null);
    try {
      const name = (inlineNames[r.sigpac_ref] || r.suggested_name).trim();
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
      await onParcelSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "No se pudo guardar la parcela.");
    } finally {
      setSavingRef(null);
    }
  }

  const mappedCount = parcels.filter((p) => Boolean(p.sigpac_geojson)).length;
  const selectedParcels = parcels.filter((p) => activeSelectedIds.includes(p.parcel_id));
  const selectedParcel = selectedParcels.length === 1 ? selectedParcels[0] : null;
  const isGroupSelected = selectedParcels.length > 1;

  // Agrupar botones rápidos por nombre identificativo (normalizado)
  const mapParcelGroups = React.useMemo(() => {
    const map = new Map<string, { name: string; items: ParcelOverview[] }>();
    for (const p of parcels) {
      const key = p.name.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.items.push(p);
      } else {
        map.set(key, { name: p.name.trim(), items: [p] });
      }
    }
    return Array.from(map.values());
  }, [parcels]);

  const existingParcelNames = React.useMemo(
    () => mapParcelGroups.map((g) => g.name),
    [mapParcelGroups]
  );

  return (
    <div className="bg-white border-2 border-[#DFD6CC] rounded-3xl overflow-hidden shadow-sm">
      {/* Barra de controles */}
      <div className="p-4 bg-[#FAF8F5] border-b-2 border-[#EFEAE3] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-stone-950 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-[#4A1942]" />
              Mapa satélite de tus parcelas (SIGPAC · PNOA)
            </h3>
            <p className="text-xs font-semibold text-stone-600">
              {mappedCount > 0
                ? `${mappedCount} parcela(s) geolocalizada(s). Verde = gana · Rojo = pierde · Amarillo = parcela seleccionada.`
                : "Toca directamente dentro de cualquier parcela rústica del mapa para leer sus datos oficiales del SIGPAC."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePickMode}
              className={`min-h-[40px] px-3.5 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                pickMode
                  ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C] shadow-sm"
                  : "bg-white text-[#4A1942] border-[#4A1942]/50 hover:bg-[#F3EFEA]"
              }`}
            >
              <MousePointerClick className="w-4 h-4" />
              {pickMode ? "Selección ACTIVA (toca una parcela)" : "Activar selección en mapa"}
            </button>

            <button
              type="button"
              disabled={locating}
              onClick={handleLocateMe}
              className="min-h-[40px] px-3 rounded-xl bg-[#4A1942] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#F2C94C]" />
              ) : (
                <Crosshair className="w-4 h-4 text-[#F2C94C]" />
              )}
              GPS
            </button>

            <button
              type="button"
              onClick={() => setShowBoundaries((b) => !b)}
              className={`min-h-[40px] px-3 rounded-xl border-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                showBoundaries
                  ? "bg-emerald-50 text-[#1E6B43] border-emerald-300"
                  : "bg-white text-stone-700 border-[#DFD6CC]"
              }`}
            >
              <Grid2X2 className="w-4 h-4" />
              Lindes
            </button>

            <button
              type="button"
              onClick={() => setBaseLayer((b) => (b === "pnoa" ? "osm" : "pnoa"))}
              className="min-h-[40px] px-3 rounded-xl bg-white border-2 border-[#DFD6CC] text-stone-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              {baseLayer === "pnoa" ? "Caminos" : "Satélite"}
            </button>
          </div>
        </div>

        <form onSubmit={handleSearchPlace} className="flex gap-2">
          <input
            type="text"
            value={placeQuery}
            onChange={(e) => setPlaceQuery(e.target.value)}
            placeholder="Ir a un pueblo o municipio (ej: Villarta de San Juan, Manzanares, Daimiel...)"
            className="flex-1 min-h-[42px] px-3.5 rounded-xl border-2 border-[#DFD6CC] bg-white text-sm font-bold text-stone-900 focus:border-[#4A1942] focus:outline-none"
          />
          <button
            type="submit"
            disabled={searchingPlace || !placeQuery.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-[#4A1942] text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            {searchingPlace ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#F2C94C]" />
            ) : (
              <Search className="w-4 h-4 text-[#F2C94C]" />
            )}
            Ir al pueblo
          </button>
        </form>
        {placeError && <p className="text-xs font-bold text-[#B91C1C]">{placeError}</p>}

        {/* Acceso rápido a tus parcelas dentro del visor (agrupadas por nombre) */}
        {mapParcelGroups.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-black uppercase text-stone-600 mr-1">
              Tus parcelas:
            </span>
            <button
              type="button"
              onClick={() => onSelectParcel?.(null)}
              className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border cursor-pointer ${
                activeSelectedIds.length === 0
                  ? "bg-[#4A1942] text-white border-[#4A1942]"
                  : "bg-white text-stone-700 border-[#DFD6CC] hover:bg-[#F3EFEA]"
              }`}
            >
              Ver todas
            </button>
            {mapParcelGroups.map((grp) => {
              const groupIds = grp.items.map((item) => item.parcel_id);
              const active =
                groupIds.length > 0 &&
                groupIds.every((id) => activeSelectedIds.includes(id)) &&
                activeSelectedIds.length === groupIds.length;
              return (
                <button
                  key={grp.name.toLowerCase()}
                  type="button"
                  onClick={() => {
                    if (grp.items.length > 1 && onSelectParcelGroup) {
                      onSelectParcelGroup(grp.items);
                    } else {
                      onSelectParcel?.(grp.items[0]);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border cursor-pointer inline-flex items-center gap-1 ${
                    active
                      ? "bg-[#F2C94C] text-[#381132] border-[#D4A72C] shadow-sm"
                      : "bg-white text-stone-800 border-[#DFD6CC] hover:border-[#4A1942]"
                  }`}
                >
                  <MapPin className="w-3 h-3" />
                  {grp.name}
                  {grp.items.length > 1 && (
                    <span className="px-1.5 py-0.2 rounded bg-[#4A1942]/15 text-[10px] font-black">
                      {grp.items.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Barra de parcela(s) seleccionada(s) en el visor */}
      {selectedParcels.length > 0 && (
        <div className="bg-[#4A1942] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-[#F2C94C] text-[#381132] font-black text-[11px]">
              {isGroupSelected ? `AGRUPADA (${selectedParcels.length})` : "SELECCIONADA"}
            </span>
            <span className="font-black">{selectedParcels[0].name}</span>
            {isGroupSelected ? (
              <span className="text-purple-100 font-semibold">
                {formatNumber(
                  selectedParcels.reduce((acc, item) => acc + item.hectares, 0),
                  2
                )}{" "}
                ha totales ·{" "}
                {Array.from(new Set(selectedParcels.map((item) => item.crop_type))).join(", ")}
              </span>
            ) : (
              selectedParcel && (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/60 text-emerald-100 font-extrabold text-[11px]">
                    Cultivo: {selectedParcel.crop_type}
                  </span>
                  <span className="text-purple-100 font-semibold">
                    {formatNumber(selectedParcel.hectares, 2)} ha
                    {selectedParcel.sigpac_ref ? ` · SIGPAC ${selectedParcel.sigpac_ref}` : ""}
                  </span>
                  {!selectedParcel.sigpac_geojson && (
                    <span className="text-[#F2C94C] font-bold">
                      (Sin contorno SIGPAC aún: toca su ubicación en el mapa para importarla)
                    </span>
                  )}
                </>
              )
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isGroupSelected ? (
              <>
                {onOpenGroupAccounts && (
                  <button
                    type="button"
                    onClick={() => onOpenGroupAccounts(selectedParcels[0].name, selectedParcels)}
                    className="px-3 py-1 rounded-lg bg-[#F2C94C] text-[#381132] font-black text-xs cursor-pointer"
                  >
                    Ver cuentas
                  </button>
                )}
                {onOpenGroupActivities && (
                  <button
                    type="button"
                    onClick={() => onOpenGroupActivities(selectedParcels[0].name, selectedParcels)}
                    className="px-3 py-1 rounded-lg bg-[#1E6B43] hover:bg-[#165334] text-white font-black text-xs cursor-pointer"
                  >
                    Labores y trat.
                  </button>
                )}
                {onRenameGroup && (
                  <button
                    type="button"
                    onClick={() => onRenameGroup(selectedParcels[0].name, selectedParcels)}
                    className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Renombrar grupo
                  </button>
                )}
              </>
            ) : (
              selectedParcel && (
                <>
                  {onOpenParcelAccounts && (
                    <button
                      type="button"
                      onClick={() => onOpenParcelAccounts(selectedParcel)}
                      className="px-3 py-1 rounded-lg bg-[#F2C94C] text-[#381132] font-black text-xs cursor-pointer"
                    >
                      Ver cuentas
                    </button>
                  )}
                  {onOpenParcelActivities && (
                    <button
                      type="button"
                      onClick={() => onOpenParcelActivities(selectedParcel)}
                      className="px-3 py-1 rounded-lg bg-[#1E6B43] hover:bg-[#165334] text-white font-black text-xs cursor-pointer"
                    >
                      Labores y trat.
                    </button>
                  )}
                  {onRenameParcel && (
                    <button
                      type="button"
                      onClick={() => onRenameParcel(selectedParcel)}
                      className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                      title={`Cambiar nombre de ${selectedParcel.name}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Renombrar
                    </button>
                  )}
                  {onDeleteParcel && (
                    <button
                      type="button"
                      onClick={() => onDeleteParcel(selectedParcel)}
                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
                      title={`Eliminar parcela ${selectedParcel.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  )}
                </>
              )
            )}
            <button
              type="button"
              onClick={() => onSelectParcel?.(null)}
              className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-xs cursor-pointer"
            >
              Quitar selección
            </button>
          </div>
        </div>
      )}

      {/* Barra de estado visible justo encima del mapa */}
      {pickMode && (
        <div className="bg-[#FEF9E7] border-b border-[#E5C158] px-4 py-2 text-xs sm:text-sm font-extrabold text-[#4A1942] flex flex-wrap items-center justify-between gap-2">
          <span>
            {currentZoom < 14
              ? "Acerca el mapa (+) para ver las lindes moradas y toca dentro de cualquier parcela rústica."
              : "Haz clic dentro de cualquier parcela rústica (fuera del casco urbano) para cargarla desde SIGPAC."}
          </span>
          {currentZoom < 15 && (
            <button
              type="button"
              onClick={() => mapRef.current?.setZoom(15)}
              className="px-3 py-1 rounded-lg bg-[#4A1942] text-white text-xs font-extrabold cursor-pointer"
            >
              Acercar (+)
            </button>
          )}
        </div>
      )}

      {loadingPoint && (
        <div className="bg-[#4A1942] text-white px-4 py-2.5 text-xs sm:text-sm font-extrabold flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#F2C94C]" />
          Consultando parcela oficial en SIGPAC...
        </div>
      )}

      {/* Lienzo del mapa */}
      <div
        ref={containerRef}
        className={`w-full h-[360px] sm:h-[420px] z-10 ${pickMode ? "cursor-crosshair" : ""}`}
      />

      {/* TARJETA DE RESULTADO INMEDIATO JUSTO AL PIE DEL MAPA (SIN HACER SCROLL) */}
      {(pointError || saveError || previewRecintos.length > 0) && (
        <div className="p-4 bg-[#FAF8F5] border-t-2 border-[#4A1942] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-black text-[#4A1942]">
              {pointError
                ? "Aviso al consultar SIGPAC"
                : `Parcela detectada en SIGPAC (${previewRecintos.length} recinto)`}
            </p>
            <button
              type="button"
              onClick={onClearPreview}
              className="text-xs font-extrabold text-stone-600 hover:text-stone-950 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
              Limpiar
            </button>
          </div>

          {(pointError || saveError) && (
            <div className="bg-red-50 border border-red-300 rounded-xl p-3 text-xs sm:text-sm font-bold text-[#B91C1C]">
              {pointError || saveError}
            </div>
          )}

          {previewRecintos.map((r) => {
            const isSaved = Boolean(savedRefs[r.sigpac_ref]);
            const isSaving = savingRef === r.sigpac_ref;
            return (
              <div
                key={r.sigpac_ref}
                className="bg-white border-2 border-[#DFD6CC] rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black px-2.5 py-1 rounded-md bg-[#4A1942] text-white">
                    SIGPAC {r.sigpac_ref}
                  </span>
                  <span className="text-xs font-black px-2.5 py-1 rounded-md bg-emerald-100 text-[#1E6B43]">
                    {formatNumber(r.hectares, 2)} ha
                  </span>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-md bg-[#F3EFEA] text-stone-900">
                    {r.uso_label} ({r.uso_sigpac})
                  </span>
                  <span className="text-xs font-bold text-stone-700">
                    {r.irrigation_type === "secano"
                      ? "Secano"
                      : `Regadío (${r.coef_regadio ?? 100}%)`}
                  </span>
                  {r.pendiente_media !== null && (
                    <span className="text-xs font-bold text-stone-700">
                      Pendiente {r.pendiente_media}%
                    </span>
                  )}
                </div>

                {r.uso_sigpac === "ZU" && (
                  <p className="text-xs font-extrabold text-amber-900 bg-[#FEF9E7] border border-[#E5C158] rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Has tocado en zona urbana (ZU). Haz clic en una parcela de campo fuera del casco urbano.
                  </p>
                )}

                {r.slope_warning && (
                  <p className="text-xs font-extrabold text-amber-900 bg-[#FEF9E7] border border-[#E5C158] rounded-lg px-3 py-1.5 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {r.slope_warning}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={inlineNames[r.sigpac_ref] ?? r.suggested_name}
                    onChange={(e) =>
                      setInlineNames((prev) => ({ ...prev, [r.sigpac_ref]: e.target.value }))
                    }
                    placeholder="Ponle un nombre identificativo (ej. Parcela del Camino)"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border-2 border-[#DFD6CC] font-bold text-sm"
                  />
                  <button
                    type="button"
                    disabled={isSaved || isSaving}
                    onClick={() => handleQuickSaveRecinto(r)}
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-stone-600">
                      O agrúpala con el mismo nombre de una parcela existente:
                    </span>
                    {existingParcelNames.map((existingName) => (
                      <button
                        key={existingName}
                        type="button"
                        onClick={() =>
                          setInlineNames((prev) => ({ ...prev, [r.sigpac_ref]: existingName }))
                        }
                        className="px-2 py-0.5 rounded-lg bg-[#FAF8F5] hover:bg-[#4A1942] hover:text-white border border-[#4A1942]/40 text-[#4A1942] text-[11px] font-extrabold cursor-pointer transition-colors"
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
      )}
    </div>
  );
}
