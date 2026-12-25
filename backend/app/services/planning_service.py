"""
Servicio Determinista del Planing Mensual de Labores y Tratamientos.

Calcula resúmenes mensuales por finca o por la totalidad de la explotación y
ofrece calendarios base orientativos según los cultivos habituales en España
(viñedo, olivar, pistacho/almendro y cereal) para acelerar la planificación.
"""

from __future__ import annotations

import unicodedata
from typing import Any

MONTH_LABELS_ES = [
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
]

MONTH_FULL_ES = [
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
]


def _norm(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (text or "").strip().lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def suggest_seasonal_tasks_for_crop(crop_type: str) -> list[dict[str, Any]]:
    """Devuelve un calendario orientativo de labores y tratamientos según el tipo de cultivo."""
    c = _norm(crop_type)

    if any(k in c for k in ("vin", "uva", "cepa", "emparrad")):
        return [
            {"month": 1, "task_kind": "labor", "title": "Poda de invierno", "product_or_detail": "Poda en seco", "estimated_hours": 6.0},
            {"month": 2, "task_kind": "labor", "title": "Sarmentar", "product_or_detail": "Recogida o picado de sarmiento", "estimated_hours": 3.0},
            {"month": 3, "task_kind": "labor", "title": "Arado de primavera", "product_or_detail": "Pase de cultivador", "estimated_hours": 2.5},
            {"month": 4, "task_kind": "tratamiento", "title": "Tratamiento preventivo oídio", "product_or_detail": "Azufre mojable o espolvoreo", "estimated_hours": 2.0},
            {"month": 5, "task_kind": "tratamiento", "title": "Tratamiento mildiu y oídio", "product_or_detail": "Cobre + azufre según lluvia", "estimated_hours": 2.0},
            {"month": 6, "task_kind": "labor", "title": "Arado / control de hierba", "product_or_detail": "Intercepas o cultivador", "estimated_hours": 2.0},
            {"month": 9, "task_kind": "cosecha", "title": "Recolectar (vendimia)", "product_or_detail": "Entrega en cooperativa/bodega", "estimated_hours": 8.0},
            {"month": 11, "task_kind": "abonado", "title": "Abonado de fondo", "product_or_detail": "Complejo NPK o materia orgánica", "estimated_hours": 2.0},
        ]

    if any(k in c for k in ("oliv", "aceitun")):
        return [
            {"month": 2, "task_kind": "labor", "title": "Poda de olivar", "product_or_detail": "Aclareo y limpia de ramas", "estimated_hours": 6.0},
            {"month": 3, "task_kind": "labor", "title": "Picado o retirada de ramón", "product_or_detail": "Picadora de restos de poda", "estimated_hours": 2.5},
            {"month": 4, "task_kind": "tratamiento", "title": "Tratamiento repilo y abono foliar", "product_or_detail": "Cobre + aminoácidos / boro", "estimated_hours": 2.5},
            {"month": 5, "task_kind": "labor", "title": "Arado / desbroce de primavera", "product_or_detail": "Cultivador o desbrozadora", "estimated_hours": 2.5},
            {"month": 10, "task_kind": "tratamiento", "title": "Tratamiento repilo de otoño", "product_or_detail": "Oxicloruro de cobre", "estimated_hours": 2.0},
            {"month": 12, "task_kind": "cosecha", "title": "Recolectar aceituna", "product_or_detail": "Vareo / vibrador y traslado a almazara", "estimated_hours": 10.0},
        ]

    if any(k in c for k in ("pistach", "almendr", "frutos secos", "frutal", "nogal")):
        return [
            {"month": 1, "task_kind": "labor", "title": "Poda de invierno", "product_or_detail": "Formación / fructificación", "estimated_hours": 5.0},
            {"month": 2, "task_kind": "tratamiento", "title": "Tratamiento de invierno", "product_or_detail": "Aceite de parafina + cobre antes de brotación", "estimated_hours": 2.0},
            {"month": 3, "task_kind": "abonado", "title": "Abonado de primavera", "product_or_detail": "NPK o fertirrigación de arranque", "estimated_hours": 2.0},
            {"month": 4, "task_kind": "labor", "title": "Arado / mantenimiento de suelo", "product_or_detail": "Pase superficial de cultivador", "estimated_hours": 2.5},
            {"month": 5, "task_kind": "tratamiento", "title": "Tratamiento preventivo hongos / plagas", "product_or_detail": "Revisión alternaria, cribado o pulgón", "estimated_hours": 2.0},
            {"month": 7, "task_kind": "riego", "title": "Riego de verano (llenado)", "product_or_detail": "Revisión goteros y programación", "estimated_hours": 2.0},
            {"month": 9, "task_kind": "cosecha", "title": "Recolectar fruto", "product_or_detail": "Recolección y pelado/secado", "estimated_hours": 8.0},
            {"month": 11, "task_kind": "tratamiento", "title": "Tratamiento caída de hoja", "product_or_detail": "Cobre preventivo post-recolección", "estimated_hours": 2.0},
        ]

    if any(k in c for k in ("cereal", "trigo", "cebada", "avena", "centeno", "girasol", "maiz")):
        return [
            {"month": 2, "task_kind": "abonado", "title": "Abonado de cobertera", "product_or_detail": "NAC 27% o urea", "estimated_hours": 2.0},
            {"month": 3, "task_kind": "tratamiento", "title": "Tratamiento herbicida hoja ancha", "product_or_detail": "Aplicación en ahijado", "estimated_hours": 2.0},
            {"month": 6, "task_kind": "cosecha", "title": "Recolectar (cosechadora)", "product_or_detail": "Siega y transporte de grano", "estimated_hours": 4.0},
            {"month": 9, "task_kind": "labor", "title": "Arado / alzado de rastrojo", "product_or_detail": "Chisel o vertedera", "estimated_hours": 3.5},
            {"month": 10, "task_kind": "abonado", "title": "Abonado de fondo y siembra", "product_or_detail": "Complejo + semilla certificada", "estimated_hours": 3.5},
        ]

    return [
        {"month": 2, "task_kind": "labor", "title": "Poda / acondicionamiento", "product_or_detail": "Mantenimiento de invierno", "estimated_hours": 4.0},
        {"month": 4, "task_kind": "labor", "title": "Arado de primavera", "product_or_detail": "Pase de cultivador", "estimated_hours": 2.5},
        {"month": 5, "task_kind": "tratamiento", "title": "Tratamiento preventivo", "product_or_detail": "Control sanitario de primavera", "estimated_hours": 2.0},
        {"month": 9, "task_kind": "cosecha", "title": "Recolectar", "product_or_detail": "Campaña de recolección", "estimated_hours": 6.0},
    ]


def build_planning_summary(tasks: list[dict[str, Any]]) -> dict[str, Any]:
    """Genera el resumen mensual (12 meses) y totales del conjunto filtrado de tareas."""
    months: list[dict[str, Any]] = [
        {
            "month": idx + 1,
            "label": MONTH_LABELS_ES[idx],
            "full_name": MONTH_FULL_ES[idx],
            "total": 0,
            "done": 0,
            "pending": 0,
            "labores": 0,
            "tratamientos": 0,
            "estimated_hours": 0.0,
        }
        for idx in range(12)
    ]

    total = 0
    done = 0
    pending = 0
    total_hours = 0.0

    for t in tasks:
        m = int(t.get("month") or 1)
        if not (1 <= m <= 12):
            continue
        bucket = months[m - 1]
        status = str(t.get("status") or "pendiente")
        kind = str(t.get("task_kind") or "labor")
        hrs = float(t.get("estimated_hours") or 0.0)

        if status == "cancelada":
            continue

        bucket["total"] += 1
        total += 1
        if status == "hecha":
            bucket["done"] += 1
            done += 1
        else:
            bucket["pending"] += 1
            pending += 1

        if kind == "tratamiento":
            bucket["tratamientos"] += 1
        else:
            bucket["labores"] += 1

        bucket["estimated_hours"] = round(bucket["estimated_hours"] + hrs, 1)
        total_hours += hrs

    return {
        "monthly_summary": months,
        "totals": {
            "total": total,
            "done": done,
            "pending": pending,
            "estimated_hours": round(total_hours, 1),
        },
    }
