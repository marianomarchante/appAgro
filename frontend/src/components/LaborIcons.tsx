"use client";

import React from "react";
import type { PlannedTask } from "@/types/agro";

export interface LaborIconProps {
  className?: string;
}

/** Arado agrícola (barra + enganche + 3 rejas curvas sobre el surco) */
export function AradoIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Enganche superior al tractor */}
      <path d="M9 4l3 4 3-4" />
      {/* Barra transversal del arado */}
      <path d="M3 8h18" />
      {/* Tres brazos con rejas curvas entrando en la tierra */}
      <path d="M6 8v5c0 2.2-1.2 3.5-2.5 4.2L6.5 18" />
      <path d="M12 8v5c0 2.2-1.2 3.5-2.5 4.2l3 0.8" />
      <path d="M18 8v5c0 2.2-1.2 3.5-2.5 4.2l3 0.8" />
      {/* Línea de surco */}
      <path d="M2.5 21h19" strokeDasharray="2.5 2.5" />
    </svg>
  );
}

/** Tijeras de podar agrícolas (hoja curva tipo podadera, pivote y mangos ergonómicos) */
export function TijerasPodarIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Hoja curva superior */}
      <path d="M12 11C11 6.5 14 3.2 18.5 3c-.6 4.2-2.8 7-6.5 8Z" />
      {/* Contrahoja curva */}
      <path d="M12 11C9.5 7.5 6.8 5.8 5 6.2c.6 2.8 3.2 4.6 7 4.8" />
      {/* Eje/pivote */}
      <circle cx="12" cy="11.5" r="1.2" fill="currentColor" stroke="none" />
      {/* Mangos anatómicos abiertos */}
      <path d="M11 12.5C9.5 15.8 7.5 18.5 5.5 21" />
      <path d="M13 12.5C14.5 15.8 16.5 18.5 18.5 21" />
      {/* Muelle entre mangos */}
      <path d="M9.6 16.2c1.6.7 3.2.7 4.8 0" />
    </svg>
  );
}

/** Ramas podadas / haz de sarmientos o ramón para recogida o picado */
export function RamasIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Ramas principales cruzadas en haz */}
      <path d="M3 19L19 5" />
      <path d="M5 12l14 7" />
      <path d="M8 20l11-9" />
      {/* Bifurcaciones / brotes de rama */}
      <path d="M12 11V6" />
      <path d="M15 8.5l4.5.5" />
      <path d="M9 14l-4 .5" />
      {/* Atadura del haz en el centro */}
      <path d="M10.5 12.5l3 3" />
    </svg>
  );
}

/** Pulverizador / lanza de tratamiento fitosanitario con abanico de gotas */
export function PulverizadorIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Depósito / mochila pulverizadora */}
      <rect x="3" y="9" width="7" height="11" rx="2" />
      <path d="M5 9V7a1.5 1.5 0 0 1 3 0v2" />
      {/* Lanza hacia boquilla */}
      <path d="M10 12h3.5l2.5-3" />
      {/* Abanico de pulverización */}
      <path d="M18 6.5l2.5-1.5" />
      <path d="M18.5 9h3" />
      <path d="M18 11.5l2.5 1.5" />
    </svg>
  );
}

/** Saco de abono / fertilizante con gránulos */
export function AbonadoIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Boca atada del saco */}
      <path d="M8 3.5l2 2.5h4l2-2.5" />
      <path d="M9 6h6" />
      {/* Cuerpo del saco */}
      <path d="M9 6C6 8.5 5 12.5 5 16a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4c0-3.5-1-7.5-4-10" />
      {/* Gránulos / hoja interior */}
      <circle cx="10" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="14" cy="13.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Gotas de agua para riego / fertirrigación */
export function RiegoIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Gota principal */}
      <path d="M11 3.5S5.5 10.2 5.5 14a5.5 5.5 0 0 0 11 0c0-3.8-5.5-10.5-5.5-10.5Z" />
      {/* Gota pequeña lateral */}
      <path d="M18.5 7.5S16 10.8 16 12.6a2.5 2.5 0 0 0 5 0c0-1.8-2.5-5.1-2.5-5.1Z" />
    </svg>
  );
}

/** Cesta de recolección / cosecha con frutos */
export function CosechaIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Asa de la cesta */}
      <path d="M7 11V8a5 5 0 0 1 10 0v3" />
      {/* Cuerpo de la cesta */}
      <path d="M3.5 11h17l-1.8 8.2a2 2 0 0 1-2 1.6H7.3a2 2 0 0 1-2-1.6L3.5 11Z" />
      {/* Líneas trenzadas */}
      <path d="M9.5 11v9.5" />
      <path d="M14.5 11v9.5" />
      <path d="M4.6 15.5h14.8" />
    </svg>
  );
}

/** Plantón / brote saliendo de la tierra (siembra, plantación, injerto) */
export function SiembraIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Tallo */}
      <path d="M12 20V10" />
      {/* Hoja izquierda */}
      <path d="M12 13C12 9 8.5 6.5 4.5 7c0 4 3 6.5 7.5 6Z" />
      {/* Hoja derecha */}
      <path d="M12 10.5C12 6.8 15.5 4.5 19.5 5c0 3.8-3 6-7.5 5.5Z" />
      {/* Montículo de tierra */}
      <path d="M5 20.5c2-1.5 4.5-2 7-2s5 .5 7 2" />
    </svg>
  );
}

/** Herramienta general para otras labores */
export function OtraLaborIcon({ className = "w-5 h-5" }: LaborIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.1-3.1a5.5 5.5 0 0 1-7.4 7.4l-6.6 6.6a2 2 0 0 1-2.8-2.8l6.6-6.6a5.5 5.5 0 0 1 7.4-7.4l-3.3 2.9Z" />
    </svg>
  );
}

export type LaborIconKey =
  | "arado"
  | "poda"
  | "ramas"
  | "tratamiento"
  | "abonado"
  | "riego"
  | "cosecha"
  | "siembra"
  | "labor";

export interface LaborIconMeta {
  key: LaborIconKey;
  label: string;
  shortLabel: string;
  strokeCls: string;
  icon: React.ComponentType<LaborIconProps>;
}

export const LABOR_ICON_CATALOG: Record<LaborIconKey, LaborIconMeta> = {
  arado: {
    key: "arado",
    label: "Arado / Laboreo",
    shortLabel: "Arado",
    strokeCls: "text-amber-800",
    icon: AradoIcon,
  },
  poda: {
    key: "poda",
    label: "Poda",
    shortLabel: "Poda",
    strokeCls: "text-[#4A1942]",
    icon: TijerasPodarIcon,
  },
  ramas: {
    key: "ramas",
    label: "Recogida / Picado ramas",
    shortLabel: "Ramas",
    strokeCls: "text-lime-800",
    icon: RamasIcon,
  },
  tratamiento: {
    key: "tratamiento",
    label: "Tratamiento",
    shortLabel: "Tratamiento",
    strokeCls: "text-rose-600",
    icon: PulverizadorIcon,
  },
  abonado: {
    key: "abonado",
    label: "Abonado",
    shortLabel: "Abonado",
    strokeCls: "text-[#1E6B43]",
    icon: AbonadoIcon,
  },
  riego: {
    key: "riego",
    label: "Riego",
    shortLabel: "Riego",
    strokeCls: "text-sky-600",
    icon: RiegoIcon,
  },
  cosecha: {
    key: "cosecha",
    label: "Cosecha",
    shortLabel: "Cosecha",
    strokeCls: "text-orange-600",
    icon: CosechaIcon,
  },
  siembra: {
    key: "siembra",
    label: "Siembra / Injerto",
    shortLabel: "Siembra",
    strokeCls: "text-teal-600",
    icon: SiembraIcon,
  },
  labor: {
    key: "labor",
    label: "Otra labor",
    shortLabel: "Labor",
    strokeCls: "text-indigo-600",
    icon: OtraLaborIcon,
  },
};

export const LABOR_ICON_LEGEND_ORDER: LaborIconKey[] = [
  "arado",
  "poda",
  "ramas",
  "tratamiento",
  "abonado",
  "riego",
  "cosecha",
  "siembra",
  "labor",
];

export function getLaborIconMeta(task: PlannedTask): LaborIconMeta {
  if (task.task_kind === "tratamiento") return LABOR_ICON_CATALOG.tratamiento;
  if (task.task_kind === "abonado") return LABOR_ICON_CATALOG.abonado;
  if (task.task_kind === "riego") return LABOR_ICON_CATALOG.riego;
  if (task.task_kind === "cosecha") return LABOR_ICON_CATALOG.cosecha;

  const norm = `${task.title || ""} ${task.product_or_detail || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // Recogida o picado de ramas/restos/sarmientos/ramón antes que 'poda' (porque "restos de poda" contiene "poda")
  if (
    norm.includes("restos") ||
    norm.includes("sarment") ||
    norm.includes("ramon") ||
    norm.includes("ramas") ||
    norm.includes("picado")
  ) {
    return LABOR_ICON_CATALOG.ramas;
  }
  if (
    norm.includes("poda") ||
    norm.includes("desbrote") ||
    norm.includes("desvaret") ||
    norm.includes("chupon") ||
    norm.includes("rebrot")
  ) {
    return LABOR_ICON_CATALOG.poda;
  }
  if (
    norm.includes("arad") ||
    norm.includes("arand") ||
    norm.includes("laboreo") ||
    norm.includes("cultivador") ||
    norm.includes("chisel") ||
    norm.includes("vertedera") ||
    norm.includes("rulado") ||
    norm.includes("suelo")
  ) {
    return LABOR_ICON_CATALOG.arado;
  }
  if (
    norm.includes("siembr") ||
    norm.includes("sementer") ||
    norm.includes("plantac") ||
    norm.includes("injert") ||
    norm.includes("marras") ||
    norm.includes("reposic")
  ) {
    return LABOR_ICON_CATALOG.siembra;
  }
  return LABOR_ICON_CATALOG.labor;
}
