"""
Servicio Determinista del Planing Mensual de Labores y Tratamientos.

Unifica en un único calendario mensual:
1. Tareas programadas directamente en el Planing (`PlannedTask`).
2. Anotaciones reales del Cuaderno Digital CUE (`CueEntry`: fitosanitarios,
   fertilización, riegos, cosechas y labores).
3. Registros y apuntes agrícolas incorporados desde Inicio o Contar
   (`Transaction`: partes de voz, guardado directo, facturas, tickets, etc.),
   evitando duplicados con las entradas del CUE enlazadas económicamente.

Calcula resúmenes mensuales por finca o por la totalidad de la explotación y
ofrece calendarios base orientativos según los cultivos habituales en España
(viñedo, olivar, pistacho/almendro y cereal) para acelerar la planificación.
"""

from __future__ import annotations

import unicodedata
from datetime import date, datetime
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

CUE_TYPE_TO_TASK_KIND: dict[str, str] = {
    "fitosanitario": "tratamiento",
    "fertilizacion": "abonado",
    "riego": "riego",
    "cosecha": "cosecha",
    "labor": "labor",
}

TX_CATEGORY_LABELS: dict[str, str] = {
    "semillas": "Semillas y plantones",
    "abono": "Abono y fertilizantes",
    "gasoil": "Gasoil y combustible",
    "fitosanitarios": "Fitosanitarios y tratamientos",
    "agua": "Agua y luz de riego",
    "maquinaria": "Maquinaria y labores",
    "mano_de_obra": "Mano de obra y labores",
    "arrendamiento": "Arrendamiento",
    "seguro_agrario": "Seguro agrario",
    "otros_gastos": "Otros gastos",
    "venta_cosecha": "Venta de cosecha",
    "subvencion_pac": "Subvención PAC",
    "otros_ingresos": "Otros ingresos",
}

TX_SOURCE_LABELS: dict[str, str] = {
    "audio": "Nota de voz",
    "texto": "Nota escrita",
    "imagen": "Foto / Ticket",
    "pdf": "Factura PDF",
    "excel": "Excel / CSV",
    "manual": "Registro directo",
}

# Categorías administrativas puras que no se incluyen en el planing salvo que lleven horas de labor
_NON_FIELD_CATEGORIES = {"subvencion_pac", "arrendamiento", "seguro_agrario", "otros_ingresos"}

_FIELD_ACTIVITY_KEYWORDS = (
    "arad",
    "arar",
    "labr",
    "labor",
    "poda",
    "sarment",
    "tratamient",
    "sulfat",
    "fitosanit",
    "herbicid",
    "fungicid",
    "insecticid",
    "fumig",
    "azufre",
    "cobre",
    "abono",
    "abonad",
    "fertiliz",
    "estiercol",
    "purin",
    "riego",
    "regar",
    "goteo",
    "cosech",
    "vendimi",
    "recolect",
    "recolecc",
    "vareo",
    "siega",
    "siembr",
    "sementer",
    "plantac",
    "marras",
    "desbroc",
    "desbrot",
    "desvaret",
    "chupon",
    "rebrot",
    "emparrad",
    "atado",
    "ramon",
    "rulado",
    "empacad",
    "picad",
    "cultivad",
    "injert",
    "escard",
    "aclareo",
)


def _norm(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (text or "").strip().lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def _fmt_num(val: float) -> str:
    if float(val).is_integer():
        return str(int(val))
    return f"{val:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def should_include_transaction_in_planning(tx: dict[str, Any]) -> bool:
    """Determina si un movimiento económico/parte debe mostrarse en el planing agrícola."""
    hours = float(tx.get("labor_hours") or 0.0)
    if hours > 0:
        return True

    category = (tx.get("category") or "").strip().lower()
    if category in _NON_FIELD_CATEGORIES:
        return False

    if category in {
        "fitosanitarios",
        "abono",
        "agua",
        "venta_cosecha",
        "mano_de_obra",
        "maquinaria",
        "semillas",
        "gasoil",
    }:
        return True

    # Para 'otros_gastos', incluir si pertenece a una parcela o describe una labor de campo
    if tx.get("parcel_id") is not None or (tx.get("parcel_name") or "").strip():
        return True

    concept_norm = _norm(str(tx.get("concept") or ""))
    return any(kw in concept_norm for kw in _FIELD_ACTIVITY_KEYWORDS)


def infer_task_kind_from_transaction(category: str, concept: str) -> str:
    """Clasifica una transacción agrícola en labor, tratamiento, abonado, riego o cosecha."""
    cat = (category or "").strip().lower()
    if cat == "fitosanitarios":
        return "tratamiento"
    if cat == "abono":
        return "abonado"
    if cat == "agua":
        return "riego"
    if cat == "venta_cosecha":
        return "cosecha"

    c = _norm(concept)
    if any(
        k in c
        for k in (
            "tratamient",
            "sulfat",
            "fitosanit",
            "herbicid",
            "fungicid",
            "insecticid",
            "fumig",
            "azufre",
            "cobre",
            "glifosat",
            "curar",
            "atomizad",
        )
    ):
        return "tratamiento"
    if any(
        k in c
        for k in ("abono", "abonad", "fertiliz", "urea", "estiercol", "purin", "nitrat", "triple 15", "compost")
    ):
        return "abonado"
    if any(k in c for k in ("riego", "regar", "goteo", "aspers", "fertirrig")):
        return "riego"
    if any(
        k in c
        for k in (
            "cosech",
            "vendimi",
            "recolect",
            "recolecc",
            "vareo",
            "siega",
            "segar",
            "entrega uva",
            "recogida aceitun",
        )
    ):
        return "cosecha"

    return "labor"


def cue_entry_to_planning_item(
    entry: dict[str, Any],
    linked_labor_hours: float | None = None,
) -> dict[str, Any]:
    """Convierte una anotación del Cuaderno Digital (CUE) en un elemento unificado del planing."""
    entry_date = entry["entry_date"]
    if isinstance(entry_date, str):
        entry_date = date.fromisoformat(entry_date[:10])

    entry_type = str(entry.get("entry_type") or "labor")
    task_kind = CUE_TYPE_TO_TASK_KIND.get(entry_type, "labor")
    product_name = (entry.get("product_name") or "").strip()
    pest_target = (entry.get("pest_target") or "").strip()
    crop_name = (entry.get("crop_name") or "").strip()
    fertilizer_type = (entry.get("fertilizer_type") or "").strip()
    notes_raw = (entry.get("notes") or "").strip()

    # Título legible y directo (sin duplicar el prefijo si el texto ya empieza por él)
    notes_used_as_title = False
    prod_norm = _norm(product_name)
    if entry_type == "fitosanitario":
        if product_name:
            title = (
                product_name
                if prod_norm.startswith(("tratamient", "sulfat", "fumig", "aplicac"))
                else f"Tratamiento · {product_name}"
            )
        elif pest_target:
            title = f"Tratamiento · {pest_target}"
        else:
            title = "Tratamiento fitosanitario"
    elif entry_type == "fertilizacion":
        if product_name:
            title = (
                product_name
                if prod_norm.startswith(("abono", "abonad", "fertiliz", "estiercol", "purin"))
                else f"Abonado · {product_name}"
            )
        elif fertilizer_type:
            title = f"Abonado ({fertilizer_type})"
        else:
            title = "Abonado / Fertilización"
    elif entry_type == "riego":
        water = entry.get("water_m3_ha")
        if water:
            title = f"Riego · {_fmt_num(float(water))} m³/ha"
        elif product_name:
            title = product_name if prod_norm.startswith("rieg") else f"Riego · {product_name}"
        else:
            title = "Riego"
    elif entry_type == "cosecha":
        kg = entry.get("harvest_kg")
        if kg:
            title = f"Cosecha · {_fmt_num(float(kg))} kg"
        elif product_name:
            title = (
                product_name
                if prod_norm.startswith(("cosech", "recolect", "recolecc", "vendimi", "siega", "vareo"))
                else f"Cosecha · {product_name}"
            )
        elif crop_name:
            title = f"Cosecha · {crop_name}"
        else:
            title = "Cosecha / Recolección"
    else:
        if product_name:
            title = product_name
        elif notes_raw and len(notes_raw) <= 80:
            title = notes_raw
            notes_used_as_title = True
        else:
            title = f"Labor · {crop_name}" if crop_name else "Labor cultural"

    # Detalle técnico enriquecido
    detail_parts: list[str] = []
    dose_val = entry.get("dose_value")
    dose_unit = (entry.get("dose_unit") or "").strip()
    if entry_type == "fitosanitario":
        if pest_target:
            detail_parts.append(f"Plaga: {pest_target}")
        if dose_val is not None and float(dose_val) > 0:
            detail_parts.append(f"Dosis: {_fmt_num(float(dose_val))} {dose_unit}".strip())
        if entry.get("broth_volume_l_ha"):
            detail_parts.append(f"Caldo: {_fmt_num(float(entry['broth_volume_l_ha']))} L/ha")
        if entry.get("safety_days") is not None and int(entry["safety_days"]) > 0:
            detail_parts.append(f"Plazo seg.: {int(entry['safety_days'])} d")
        if entry.get("mapa_reg_number"):
            detail_parts.append(f"MAPA {entry['mapa_reg_number']}")
    elif entry_type == "fertilizacion":
        if dose_val is not None and float(dose_val) > 0:
            detail_parts.append(f"Dosis: {_fmt_num(float(dose_val))} {dose_unit}".strip())
        n_pct = entry.get("n_pct")
        p_pct = entry.get("p_pct")
        k_pct = entry.get("k_pct")
        if any(v is not None and float(v) > 0 for v in (n_pct, p_pct, k_pct)):
            detail_parts.append(
                f"NPK {_fmt_num(float(n_pct or 0))}-{_fmt_num(float(p_pct or 0))}-{_fmt_num(float(k_pct or 0))}"
            )
        if fertilizer_type:
            detail_parts.append(fertilizer_type)
    elif entry_type == "riego":
        if entry.get("irrigation_system"):
            detail_parts.append(f"Sistema: {entry['irrigation_system']}")
    elif entry_type == "cosecha":
        if entry.get("harvest_destination"):
            detail_parts.append(f"Destino: {entry['harvest_destination']}")
        if entry.get("batch_lot"):
            detail_parts.append(f"Lote: {entry['batch_lot']}")
    else:
        if crop_name:
            detail_parts.append(crop_name)

    if entry.get("treated_area_ha"):
        detail_parts.append(f"{_fmt_num(float(entry['treated_area_ha']))} ha")

    parcel_group = (entry.get("parcel_name") or "").strip() or None
    cost_val = entry.get("cost_eur")
    amount_eur = round(float(cost_val), 2) if cost_val is not None and float(cost_val) > 0 else None
    tx_type = ("ingreso" if entry_type == "cosecha" else "gasto") if amount_eur is not None else None

    recorded_at = entry.get("recorded_at")
    if isinstance(recorded_at, datetime):
        recorded_iso = recorded_at.isoformat()
    else:
        recorded_iso = str(recorded_at) if recorded_at else None

    entry_id = int(entry["id"])
    return {
        "id": entry_id,
        "uid": f"cuaderno:{entry_id}",
        "source_type": "cuaderno",
        "source_label": "Cuaderno CUE",
        "source_id": entry_id,
        "editable": False,
        "pending_confirmation": False,
        "campaign_year": entry_date.year,
        "month": entry_date.month,
        "planned_day": entry_date.day,
        "entry_date": entry_date.isoformat(),
        "task_kind": task_kind,
        "title": title,
        "parcel_id": entry.get("parcel_id"),
        "parcel_group_name": parcel_group,
        "scope": "finca" if parcel_group else "todas",
        "estimated_hours": round(float(linked_labor_hours), 2) if linked_labor_hours and linked_labor_hours > 0 else None,
        "amount_eur": amount_eur,
        "tx_type": tx_type,
        "product_or_detail": " · ".join(detail_parts) if detail_parts else None,
        "status": "hecha",
        "completed_at": recorded_iso,
        "notes": None if notes_used_as_title else (notes_raw or None),
        "created_at": recorded_iso,
    }


def transaction_to_planning_item(tx: dict[str, Any]) -> dict[str, Any]:
    """Convierte un registro de Inicio / Contar (`Transaction`) en un elemento del planing."""
    tx_date = tx["tx_date"]
    if isinstance(tx_date, str):
        tx_date = date.fromisoformat(tx_date[:10])

    category = str(tx.get("category") or "otros_gastos")
    concept = (tx.get("concept") or "").strip() or TX_CATEGORY_LABELS.get(category, "Labor agrícola")
    task_kind = infer_task_kind_from_transaction(category, concept)
    parcel_group = (tx.get("parcel_name") or "").strip() or None

    raw_status = str(tx.get("status") or "confirmado")
    is_pending = raw_status == "pendiente"
    planning_status = "pendiente" if is_pending else "hecha"

    amount_raw = float(tx.get("amount") or 0.0)
    amount_eur = round(amount_raw, 2) if amount_raw > 0 else None
    hours_raw = float(tx.get("labor_hours") or 0.0)
    hours_val = round(hours_raw, 2) if hours_raw > 0 else None

    src_key = str(tx.get("source") or "manual")
    if src_key == "manual" and amount_eur is not None:
        source_label = "Registro manual"
    else:
        source_label = TX_SOURCE_LABELS.get(src_key, "Registro")

    detail_parts: list[str] = []
    cat_label = TX_CATEGORY_LABELS.get(category)
    if cat_label:
        detail_parts.append(cat_label)
    if tx.get("is_estimated"):
        detail_parts.append("Dato estimado")

    created_at = tx.get("created_at")
    if isinstance(created_at, datetime):
        created_iso = created_at.isoformat()
    else:
        created_iso = str(created_at) if created_at else None

    tx_id = int(tx["id"])
    return {
        "id": tx_id,
        "uid": f"registro:{tx_id}",
        "source_type": "registro",
        "source_label": source_label,
        "source_id": tx_id,
        "editable": False,
        "pending_confirmation": is_pending,
        "campaign_year": tx_date.year,
        "month": tx_date.month,
        "planned_day": tx_date.day,
        "entry_date": tx_date.isoformat(),
        "task_kind": task_kind,
        "title": concept,
        "parcel_id": tx.get("parcel_id"),
        "parcel_group_name": parcel_group,
        "scope": "finca" if parcel_group else "todas",
        "estimated_hours": hours_val,
        "amount_eur": amount_eur,
        "tx_type": tx.get("tx_type") if amount_eur is not None else None,
        "product_or_detail": " · ".join(detail_parts) if detail_parts else None,
        "status": planning_status,
        "completed_at": None if is_pending else created_iso,
        "notes": (tx.get("ai_notes") or "").strip() or None,
        "created_at": created_iso,
    }


TASK_KIND_TO_CUE_TYPE: dict[str, str] = {
    "tratamiento": "fitosanitario",
    "abonado": "fertilizacion",
    "riego": "riego",
    "cosecha": "cosecha",
    "labor": "labor",
}


def should_sync_transaction_to_cue(tx: dict[str, Any]) -> bool:
    """
    Determina si un registro confirmado (`Transaction`) corresponde a una labor,
    tratamiento, abonado, riego o cosecha y debe incorporarse automáticamente al
    Cuaderno Digital de Explotación (CUE).
    """
    if str(tx.get("status") or "").strip().lower() != "confirmado":
        return False

    hours = float(tx.get("labor_hours") or 0.0)
    if hours > 0:
        return True

    category = (tx.get("category") or "").strip().lower()
    if category in _NON_FIELD_CATEGORIES:
        return False

    # Categorías directamente equivalentes a bloques del CUE
    if category in {"fitosanitarios", "abono", "agua", "venta_cosecha", "mano_de_obra", "semillas"}:
        return True

    # Para maquinaria, gasoil u otros gastos, solo si el concepto describe una labor o tratamiento de campo
    concept_norm = _norm(str(tx.get("concept") or ""))
    return any(kw in concept_norm for kw in _FIELD_ACTIVITY_KEYWORDS)


def build_cue_entry_payload_from_transaction(
    tx: dict[str, Any],
    parcel: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Construye los campos para crear un `CueEntry` a partir de una `Transaction` confirmada."""
    category = str(tx.get("category") or "mano_de_obra")
    concept = (tx.get("concept") or "").strip() or TX_CATEGORY_LABELS.get(category, "Labor agrícola")
    task_kind = infer_task_kind_from_transaction(category, concept)
    entry_type = TASK_KIND_TO_CUE_TYPE.get(task_kind, "labor")

    tx_source = str(tx.get("source") or "manual").strip().lower()
    if tx_source == "audio":
        cue_source = "voz"
    elif tx_source in ("imagen", "pdf"):
        cue_source = "foto"
    else:
        cue_source = "manual"

    hours = float(tx.get("labor_hours") or 0.0)
    amount = float(tx.get("amount") or 0.0)

    note_parts: list[str] = []
    if entry_type == "labor":
        note_parts.append(concept)
    if hours > 0:
        note_parts.append(f"Duración: {_fmt_num(hours)} h")

    return {
        "entry_type": entry_type,
        "entry_date": tx["tx_date"],
        "parcel_id": tx.get("parcel_id"),
        "sigpac_ref": parcel.get("sigpac_ref") if parcel else None,
        "crop_name": parcel.get("crop_type") if parcel else None,
        "treated_area_ha": parcel.get("hectares") if parcel else None,
        "product_name": concept[:160],
        "cost_eur": round(amount, 2) if amount > 0 else None,
        "linked_transaction_id": tx.get("id"),
        "source": cue_source,
        "notes": " · ".join(note_parts) if note_parts else None,
    }


def build_parcel_activities_summary(items: list[dict[str, Any]]) -> dict[str, Any]:
    """Resumen de labores, tratamientos, horas y orígenes para el panel de una parcela o grupo."""
    counts = {
        "total": 0,
        "labores": 0,
        "tratamientos": 0,
        "abonados": 0,
        "riegos": 0,
        "cosechas": 0,
        "cuaderno_count": 0,
        "planing_count": 0,
        "registro_count": 0,
        "total_hours": 0.0,
        "total_cost_eur": 0.0,
    }
    for item in items:
        if str(item.get("status") or "") == "cancelada":
            continue
        counts["total"] += 1
        kind = str(item.get("task_kind") or "labor")
        if kind == "tratamiento":
            counts["tratamientos"] += 1
        elif kind == "abonado":
            counts["abonados"] += 1
        elif kind == "riego":
            counts["riegos"] += 1
        elif kind == "cosecha":
            counts["cosechas"] += 1
        else:
            counts["labores"] += 1

        src = str(item.get("source_type") or "planing")
        if src == "cuaderno":
            counts["cuaderno_count"] += 1
        elif src == "registro":
            counts["registro_count"] += 1
        else:
            counts["planing_count"] += 1

        hrs = float(item.get("estimated_hours") or 0.0)
        if hrs > 0:
            counts["total_hours"] += hrs

        amt = float(item.get("amount_eur") or 0.0)
        if amt > 0 and item.get("tx_type") != "ingreso":
            counts["total_cost_eur"] += amt

    counts["total_hours"] = round(counts["total_hours"], 1)
    counts["total_cost_eur"] = round(counts["total_cost_eur"], 2)
    return counts


def build_farm_assistant_snapshot(
    company_name: str,
    parcels: list[dict[str, Any]],
    activities: list[dict[str, Any]],
    overview_summary: dict[str, Any] | None = None,
    overview_by_parcel: list[dict[str, Any]] | None = None,
    overview_by_category: list[dict[str, Any]] | None = None,
    pending_inbox_count: int = 0,
    cue_alerts: list[dict[str, Any]] | None = None,
    active_safety_holds: list[dict[str, Any]] | None = None,
    today_date: date | None = None,
) -> dict[str, Any]:
    """
    Construye un resumen compacto, exacto y determinista de toda la explotación
    (fincas agrupadas, labores/tratamientos/riegos/abonados/cosechas de CUE + Registros + Planing,
    cuentas económicas y alertas CUE) para responder consultas por voz o texto sin inventar nada.
    """
    ref_today = today_date or date.today()

    # Agrupar parcelas por nombre identificativo
    farm_map: dict[str, dict[str, Any]] = {}
    for p in parcels:
        clean_name = str(p.get("name") or "").strip()
        if not clean_name:
            continue
        key = clean_name.lower()
        existing = farm_map.get(key)
        crop = str(p.get("crop_type") or "").strip()
        irrig = str(p.get("irrigation_type") or "").strip()
        ha = float(p.get("hectares") or 0.0)
        if existing:
            existing["hectareas"] = round(existing["hectareas"] + ha, 2)
            existing["recintos"] += 1
            if crop and crop not in existing["cultivos"]:
                existing["cultivos"].append(crop)
            if irrig and irrig not in existing["riego"]:
                existing["riego"].append(irrig)
        else:
            farm_map[key] = {
                "nombre": clean_name,
                "hectareas": round(ha, 2),
                "recintos": 1,
                "cultivos": [crop] if crop else [],
                "riego": [irrig] if irrig else [],
            }

    grouped_farms = sorted(farm_map.values(), key=lambda x: x["nombre"].lower())

    # Agrupar resumen económico por finca
    econ_by_farm_map: dict[str, dict[str, Any]] = {}
    for bp in overview_by_parcel or []:
        clean_name = str(bp.get("name") or "").strip()
        if not clean_name:
            continue
        key = clean_name.lower()
        cur = econ_by_farm_map.get(key)
        ing = float(bp.get("ingresos_totales") or 0.0)
        gas = float(bp.get("gastos_totales") or 0.0)
        net = float(bp.get("dinero_limpio") or 0.0)
        hrs = float(bp.get("labor_hours") or 0.0)
        if cur:
            cur["ingresos_eur"] = round(cur["ingresos_eur"] + ing, 2)
            cur["gastos_eur"] = round(cur["gastos_eur"] + gas, 2)
            cur["beneficio_eur"] = round(cur["beneficio_eur"] + net, 2)
            cur["horas"] = round(cur["horas"] + hrs, 1)
        else:
            econ_by_farm_map[key] = {
                "finca": clean_name,
                "ingresos_eur": round(ing, 2),
                "gastos_eur": round(gas, 2),
                "beneficio_eur": round(net, 2),
                "horas": round(hrs, 1),
            }

    # Actividades compactas (ordenadas más recientes primero, límite amplio de 250)
    compact_activities: list[dict[str, Any]] = []
    for item in activities[:250]:
        m_idx = int(item.get("month") or 1)
        month_name = MONTH_FULL_ES[m_idx - 1] if 1 <= m_idx <= 12 else ""
        row: dict[str, Any] = {
            "fecha": item.get("entry_date") or f"{item.get('campaign_year')}-{m_idx:02d}",
            "mes": month_name,
            "anio": int(item.get("campaign_year") or ref_today.year),
            "tipo": item.get("task_kind") or "labor",
            "titulo": item.get("title") or "",
            "finca": item.get("parcel_group_name") or "Todas / General",
            "estado": "pendiente_confirmar" if item.get("pending_confirmation") else item.get("status"),
            "origen": item.get("source_label") or item.get("source_type"),
        }
        if item.get("estimated_hours"):
            row["horas"] = item["estimated_hours"]
        if item.get("amount_eur"):
            row["importe_eur"] = item["amount_eur"]
            if item.get("tx_type"):
                row["sentido"] = item["tx_type"]
        if item.get("product_or_detail"):
            row["detalle"] = item["product_or_detail"]
        if item.get("notes"):
            row["notas"] = str(item["notes"])[:140]
        compact_activities.append(row)

    econ_cats = [
        {
            "categoria": c.get("label") or c.get("category"),
            "tipo": c.get("tx_type"),
            "total_eur": round(float(c.get("total") or 0.0), 2),
            "apuntes": int(c.get("count") or 0),
        }
        for c in (overview_by_category or [])
    ]

    summary_clean = overview_summary or {}
    return {
        "fecha_hoy": ref_today.isoformat(),
        "mes_actual": MONTH_FULL_ES[ref_today.month - 1],
        "anio_actual": ref_today.year,
        "empresa": company_name,
        "total_fincas": len(grouped_farms),
        "fincas": grouped_farms,
        "labores_tratamientos_y_planing": compact_activities,
        "resumen_economico": {
            "ingresos_eur": round(float(summary_clean.get("total_ingresos") or 0.0), 2),
            "gastos_eur": round(float(summary_clean.get("total_gastos") or 0.0), 2),
            "beneficio_limpio_eur": round(float(summary_clean.get("dinero_limpio") or 0.0), 2),
            "superficie_total_ha": round(float(summary_clean.get("superficie_total_ha") or 0.0), 2),
            "horas_totales": round(float(summary_clean.get("total_labor_hours") or 0.0), 1),
            "pendientes_de_confirmar_en_contar": int(pending_inbox_count),
            "por_finca": sorted(econ_by_farm_map.values(), key=lambda x: x["finca"].lower()),
            "por_categoria": econ_cats,
        },
        "cuaderno_plazos_seguridad_activos": active_safety_holds or [],
        "cuaderno_avisos": [
            {"nivel": a.get("level"), "titulo": a.get("title"), "mensaje": a.get("message")}
            for a in (cue_alerts or [])[:10]
        ],
    }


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
            "planned_count": 0,
            "incorporated_count": 0,
            "estimated_hours": 0.0,
        }
        for idx in range(12)
    ]

    total = 0
    done = 0
    pending = 0
    planned_count = 0
    incorporated_count = 0
    cuaderno_count = 0
    registro_count = 0
    total_hours = 0.0

    for t in tasks:
        m = int(t.get("month") or 1)
        if not (1 <= m <= 12):
            continue
        bucket = months[m - 1]
        status = str(t.get("status") or "pendiente")
        kind = str(t.get("task_kind") or "labor")
        source_type = str(t.get("source_type") or "planing")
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

        if source_type == "planing":
            bucket["planned_count"] += 1
            planned_count += 1
        else:
            bucket["incorporated_count"] += 1
            incorporated_count += 1
            if source_type == "cuaderno":
                cuaderno_count += 1
            elif source_type == "registro":
                registro_count += 1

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
            "planned_count": planned_count,
            "incorporated_count": incorporated_count,
            "cuaderno_count": cuaderno_count,
            "registro_count": registro_count,
            "estimated_hours": round(total_hours, 1),
        },
    }
