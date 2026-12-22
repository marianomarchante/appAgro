import type { CategoryKey } from "@/types/agro";

export function formatEuro(amount: number, decimals = 0): string {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount || 0);
}

export function formatNumber(value: number, decimals = 1): string {
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(value || 0);
}

export function formatDateShort(isoDate: string): string {
  if (!isoDate) return "";
  const parts = isoDate.slice(0, 10).split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  semillas: "Semillas y plantones",
  abono: "Abono y fertilizantes",
  gasoil: "Gasoil y combustible",
  fitosanitarios: "Fitosanitarios y tratamientos",
  agua: "Agua y luz de riego",
  maquinaria: "Maquinaria, talleres y alquiler",
  mano_de_obra: "Mano de obra, poda y recolección",
  arrendamiento: "Arrendamientos y rentas",
  seguro_agrario: "Seguro agrario",
  otros_gastos: "Otros gastos de la finca",
  venta_cosecha: "Venta de cosecha",
  subvencion_pac: "Subvención PAC y ayudas",
  otros_ingresos: "Otros ingresos",
};

export const SOURCE_LABELS: Record<string, string> = {
  texto: "Nota de texto",
  audio: "Nota de voz",
  imagen: "Foto factura/ticket",
  pdf: "Factura PDF",
  excel: "Excel / CSV",
  manual: "Apunte manual",
};
