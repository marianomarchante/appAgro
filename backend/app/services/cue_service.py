"""
Servicio Determinista del Cuaderno Digital de Explotación Agrícola (CUE · Anexo V SIEX).

Responsabilidades (100% deterministas en Python, sin IA en cálculos):
1. Catálogos de ayuda rápida: productos fitosanitarios comunes en España (con referencia
   REGFIWEB/MAPA orientativa, materia activa y plazo de seguridad) y abonos N-P-K habituales.
2. Control de cumplimiento legal:
   - Cálculo exacto de plazos de seguridad activos (fecha segura de recolección).
   - Verificación de plazo legal de 30 días desde la aplicación hasta el registro.
   - Alertas de caducidad de carnés ROPO e inspecciones ITEAF de maquinaria.
   - Detección de campos obligatorios SIEX incompletos (nº registro MAPA, SIGPAC, aplicador).
3. Balance agronómico por parcela y campaña:
   - Unidades fertilizantes aplicadas: N, P2O5 y K2O (kg/ha) + alerta > 170 kg N/ha (nitratos).
   - Volumen total de agua de riego (m3/ha y m3 totales).
   - Producción cosechada total (kg y kg/ha).
4. Exportación oficial compatible Anexo V SIEX:
   - JSON normalizado estructurado por bloques SIEX.
   - CSV con BOM UTF-8 y punto y coma (apertura directa en Excel España).
"""

from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta
from typing import Any


# Catálogo orientativo de productos fitosanitarios habituales en España (para agilizar el registro;
# el agricultor debe verificar siempre el nº de registro MAPA exacto en la etiqueta del envase)
COMMON_PHYTOSANITARY_PRODUCTS: list[dict[str, Any]] = [
    {
        "product_name": "Azufre mojable 80% WG",
        "mapa_reg_number": "13351",
        "active_substance": "Azufre 80%",
        "typical_pests": "Oídio / Ceniza / Ácaros",
        "default_dose": 3.0,
        "dose_unit": "kg/ha",
        "safety_days": 5,
    },
    {
        "product_name": "Oxicloruro de cobre 50% WP",
        "mapa_reg_number": "12485",
        "active_substance": "Cobre (oxicloruro) 50%",
        "typical_pests": "Mildiu / Repilo / Bacteriosis",
        "default_dose": 2.5,
        "dose_unit": "kg/ha",
        "safety_days": 15,
    },
    {
        "product_name": "Caldo bordelés 20% WP",
        "mapa_reg_number": "18890",
        "active_substance": "Sulfato cuprocálcico 20%",
        "typical_pests": "Mildiu / Repilo / Abolladura",
        "default_dose": 4.0,
        "dose_unit": "kg/ha",
        "safety_days": 15,
    },
    {
        "product_name": "Glifosato 36% SL",
        "mapa_reg_number": "19742",
        "active_substance": "Glifosato 36% (sal isopropilamina)",
        "typical_pests": "Malas hierbas anuales y perennes",
        "default_dose": 3.0,
        "dose_unit": "l/ha",
        "safety_days": 7,
    },
    {
        "product_name": "Deltametrina 2,5% EC",
        "mapa_reg_number": "21495",
        "active_substance": "Deltametrina 2,5%",
        "typical_pests": "Polilla del racimo / Mosca del olivo / Pulgón",
        "default_dose": 0.5,
        "dose_unit": "l/ha",
        "safety_days": 7,
    },
    {
        "product_name": "Acetamiprid 20% SP",
        "mapa_reg_number": "23512",
        "active_substance": "Acetamiprid 20%",
        "typical_pests": "Pulgón / Mosquito verde / Psila",
        "default_dose": 0.25,
        "dose_unit": "kg/ha",
        "safety_days": 14,
    },
    {
        "product_name": "Tebuconazol 25% EW",
        "mapa_reg_number": "22140",
        "active_substance": "Tebuconazol 25%",
        "typical_pests": "Oídio / Roya / Monilia / Septoria",
        "default_dose": 0.75,
        "dose_unit": "l/ha",
        "safety_days": 14,
    },
    {
        "product_name": "Aceite de parafina 83% EC (Ecológico)",
        "mapa_reg_number": "24680",
        "active_substance": "Aceite de parafina 83%",
        "typical_pests": "Cochinilla / Araña roja / Huevos de invierno",
        "default_dose": 10.0,
        "dose_unit": "l/ha",
        "safety_days": 0,
    },
    {
        "product_name": "Bacillus thuringiensis kurstaki (Ecológico)",
        "mapa_reg_number": "23845",
        "active_substance": "Bacillus thuringiensis 32%",
        "typical_pests": "Polilla / Orugas / Prays del olivo",
        "default_dose": 1.0,
        "dose_unit": "kg/ha",
        "safety_days": 0,
    },
    {
        "product_name": "2,4-D + MCPA (Herbicida cereal)",
        "mapa_reg_number": "18210",
        "active_substance": "2,4-D + MCPA",
        "typical_pests": "Malas hierbas de hoja ancha en cereal",
        "default_dose": 1.2,
        "dose_unit": "l/ha",
        "safety_days": 30,
    },
]

COMMON_FERTILIZERS: list[dict[str, Any]] = [
    {"name": "Triple 15 (15-15-15)", "fertilizer_type": "mineral", "n_pct": 15.0, "p_pct": 15.0, "k_pct": 15.0, "default_dose": 300.0},
    {"name": "Urea 46% (46-0-0)", "fertilizer_type": "mineral", "n_pct": 46.0, "p_pct": 0.0, "k_pct": 0.0, "default_dose": 180.0},
    {"name": "NAC 27% (27-0-0)", "fertilizer_type": "mineral", "n_pct": 27.0, "p_pct": 0.0, "k_pct": 0.0, "default_dose": 250.0},
    {"name": "Complejo 8-15-15", "fertilizer_type": "mineral", "n_pct": 8.0, "p_pct": 15.0, "k_pct": 15.0, "default_dose": 350.0},
    {"name": "DAP 18-46-0", "fertilizer_type": "mineral", "n_pct": 18.0, "p_pct": 46.0, "k_pct": 0.0, "default_dose": 200.0},
    {"name": "Nitrato potásico (13-0-46 · fertirrigación)", "fertilizer_type": "fertirrigacion", "n_pct": 13.0, "p_pct": 0.0, "k_pct": 46.0, "default_dose": 80.0},
    {"name": "Estiércol ovino/vacuno maduro", "fertilizer_type": "estiercol_purin", "n_pct": 0.7, "p_pct": 0.4, "k_pct": 0.8, "default_dose": 12000.0},
    {"name": "Abono orgánico pellet (4-3-4)", "fertilizer_type": "organico", "n_pct": 4.0, "p_pct": 3.0, "k_pct": 4.0, "default_dose": 800.0},
]

ENTRY_TYPE_LABELS: dict[str, str] = {
    "fitosanitario": "Tratamiento fitosanitario",
    "fertilizacion": "Fertilización / Abonado",
    "riego": "Riego",
    "cosecha": "Cosecha / Recolección",
    "labor": "Labor cultural / Poda",
}


def compute_cue_dashboard(
    company_name: str,
    company_nif: str,
    config: dict[str, Any],
    applicators: list[dict[str, Any]],
    equipments: list[dict[str, Any]],
    parcels: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    campaign_year: int | None = None,
) -> dict[str, Any]:
    """
    Calcula de forma determinista:
    - Plazos de seguridad activos hoy
    - Alertas legales (ROPO, ITEAF, plazo 30 días, campos SIEX faltantes, límite nitratos)
    - Balance N-P-K (kg/ha), agua (m3/ha) y cosecha (kg) por parcela
    - Resumen de campaña
    """
    today = date.today()
    target_year = campaign_year or int(config.get("campaign_year") or today.year)

    year_entries = [
        e for e in entries if isinstance(e.get("entry_date"), date) and e["entry_date"].year == target_year
    ]

    parcel_map = {p["id"]: p for p in parcels}

    # 1. Plazos de seguridad activos (fitosanitarios)
    active_safety_holds: list[dict[str, Any]] = []
    for e in entries:
        if e.get("entry_type") != "fitosanitario":
            continue
        sd = e.get("safety_days")
        ed = e.get("entry_date")
        if sd and sd > 0 and isinstance(ed, date):
            safe_date = ed + timedelta(days=int(sd))
            days_left = (safe_date - today).days
            if days_left > 0:
                p = parcel_map.get(e.get("parcel_id"))
                active_safety_holds.append(
                    {
                        "entry_id": e["id"],
                        "parcel_name": p["name"] if p else (e.get("crop_name") or "Parcela"),
                        "sigpac_ref": e.get("sigpac_ref") or (p.get("sigpac_ref") if p else None),
                        "product_name": e.get("product_name") or "Producto fitosanitario",
                        "entry_date": ed.isoformat(),
                        "safety_days": int(sd),
                        "safe_harvest_date": safe_date.isoformat(),
                        "days_remaining": days_left,
                    }
                )
    active_safety_holds.sort(key=lambda x: x["days_remaining"], reverse=True)

    # 2. Alertas de cumplimiento legal CUE / SIEX
    alerts: list[dict[str, str]] = []

    if not config.get("rea_code"):
        alerts.append(
            {
                "level": "media",
                "code": "missing_rea",
                "title": "Falta tu código REA de explotación",
                "message": "Añade tu código del Registro de Explotaciones Agrícolas (REA) en «Datos generales CUE» para que las exportaciones oficiales salgan completas.",
            }
        )

    if not applicators:
        alerts.append(
            {
                "level": "alta",
                "code": "missing_applicator",
                "title": "Registra al menos un aplicador (carné ROPO)",
                "message": "Para anotar tratamientos fitosanitarios válidos desde enero de 2027 es obligatorio indicar el aplicador con su nº de carné ROPO.",
            }
        )
    else:
        for app in applicators:
            exp = app.get("ropo_expiry")
            if isinstance(exp, date):
                diff = (exp - today).days
                if diff < 0:
                    alerts.append(
                        {
                            "level": "alta",
                            "code": f"ropo_expired_{app['id']}",
                            "title": f"Carné ROPO caducado: {app['full_name']}",
                            "message": f"El carné ROPO ({app['ropo_number']}) caducó el {exp.strftime('%d/%m/%Y')}. Renuévalo antes de realizar tratamientos.",
                        }
                    )
                elif diff <= 60:
                    alerts.append(
                        {
                            "level": "media",
                            "code": f"ropo_soon_{app['id']}",
                            "title": f"Carné ROPO próximo a caducar: {app['full_name']}",
                            "message": f"Caduca en {diff} días ({exp.strftime('%d/%m/%Y')}).",
                        }
                    )

    for eq in equipments:
        nxt = eq.get("iteaf_next_date")
        if isinstance(nxt, date):
            diff = (nxt - today).days
            if diff < 0:
                alerts.append(
                    {
                        "level": "alta",
                        "code": f"iteaf_expired_{eq['id']}",
                        "title": f"Inspección ITEAF caducada: {eq['name']}",
                        "message": f"La revisión ITEAF venció el {nxt.strftime('%d/%m/%Y')}. Es obligatoria para equipos de fitosanitarios.",
                    }
                )
            elif diff <= 60:
                alerts.append(
                    {
                        "level": "media",
                        "code": f"iteaf_soon_{eq['id']}",
                        "title": f"Revisión ITEAF próxima: {eq['name']}",
                        "message": f"Vence en {diff} días ({nxt.strftime('%d/%m/%Y')}).",
                    }
                )

    # Revisar fitosanitarios sin nº registro MAPA o fuera de plazo de 30 días
    missing_mapa_count = 0
    late_recorded_count = 0
    for e in year_entries:
        if e.get("entry_type") == "fitosanitario" and not e.get("mapa_reg_number"):
            missing_mapa_count += 1
        ed = e.get("entry_date")
        rec = e.get("recorded_at")
        if isinstance(ed, date) and isinstance(rec, datetime):
            if (rec.date() - ed).days > 30:
                late_recorded_count += 1

    if missing_mapa_count > 0:
        alerts.append(
            {
                "level": "media",
                "code": "missing_mapa_reg",
                "title": f"{missing_mapa_count} tratamiento(s) sin nº de registro MAPA",
                "message": "El CUE exige el número de registro oficial MAPA (REGFIWEB) que figura en la etiqueta del envase.",
            }
        )
    if late_recorded_count > 0:
        alerts.append(
            {
                "level": "media",
                "code": "late_entries",
                "title": f"{late_recorded_count} apunte(s) registrados pasados 30 días",
                "message": "Recuerda que la normativa marca un máximo de 1 mes desde la aplicación para anotar fitosanitarios, abonos y riegos.",
            }
        )

    parcels_without_sigpac = [p for p in parcels if not p.get("sigpac_ref")]
    if parcels_without_sigpac:
        alerts.append(
            {
                "level": "baja",
                "code": "parcels_no_sigpac",
                "title": f"{len(parcels_without_sigpac)} parcela(s) sin referencia SIGPAC",
                "message": "Vincúlalas desde «Explotación» (tocando en el mapa) para que tu cuaderno tenga el código SIGPAC oficial completo.",
            }
        )

    # 3. Balance N-P-K, Riego y Cosecha por parcela en la campaña
    parcel_balances: dict[int, dict[str, Any]] = {}
    for p in parcels:
        parcel_balances[p["id"]] = {
            "parcel_id": p["id"],
            "parcel_name": p["name"],
            "crop_type": p["crop_type"],
            "hectares": round(float(p["hectares"]), 2),
            "sigpac_ref": p.get("sigpac_ref"),
            "phyto_count": 0,
            "fert_count": 0,
            "irrigation_count": 0,
            "n_kg_ha": 0.0,
            "p_kg_ha": 0.0,
            "k_kg_ha": 0.0,
            "water_m3_ha": 0.0,
            "harvest_kg_total": 0.0,
            "harvest_kg_ha": 0.0,
            "nitrate_warning": False,
        }

    for e in year_entries:
        pid = e.get("parcel_id")
        if pid not in parcel_balances:
            continue
        pb = parcel_balances[pid]
        etype = e.get("entry_type")
        if etype == "fitosanitario":
            pb["phyto_count"] += 1
        elif etype == "fertilizacion":
            pb["fert_count"] += 1
            dose = float(e.get("dose_value") or 0.0)
            # Si la unidad es kg/ha o l/ha aplicamos directo; si es kg totales dividimos por superficie
            unit = (e.get("dose_unit") or "kg/ha").lower()
            if unit == "kg":
                area = max(0.01, float(e.get("treated_area_ha") or pb["hectares"] or 1.0))
                dose_ha = dose / area
            else:
                dose_ha = dose
            pb["n_kg_ha"] += dose_ha * float(e.get("n_pct") or 0.0) / 100.0
            pb["p_kg_ha"] += dose_ha * float(e.get("p_pct") or 0.0) / 100.0
            pb["k_kg_ha"] += dose_ha * float(e.get("k_pct") or 0.0) / 100.0
        elif etype == "riego":
            pb["irrigation_count"] += 1
            pb["water_m3_ha"] += float(e.get("water_m3_ha") or 0.0)
        elif etype == "cosecha":
            pb["harvest_kg_total"] += float(e.get("harvest_kg") or 0.0)

    balances_list: list[dict[str, Any]] = []
    for pb in parcel_balances.values():
        pb["n_kg_ha"] = round(pb["n_kg_ha"], 1)
        pb["p_kg_ha"] = round(pb["p_kg_ha"], 1)
        pb["k_kg_ha"] = round(pb["k_kg_ha"], 1)
        pb["water_m3_ha"] = round(pb["water_m3_ha"], 1)
        pb["harvest_kg_total"] = round(pb["harvest_kg_total"], 1)
        pb["harvest_kg_ha"] = round(pb["harvest_kg_total"] / max(0.01, pb["hectares"]), 1)
        pb["nitrate_warning"] = pb["n_kg_ha"] > 170.0
        if pb["nitrate_warning"]:
            alerts.append(
                {
                    "level": "alta",
                    "code": f"nitrate_limit_{pb['parcel_id']}",
                    "title": f"Nitrógeno alto en {pb['parcel_name']} ({pb['n_kg_ha']} kg N/ha)",
                    "message": "Supera la referencia habitual de 170 kg N/ha en zonas vulnerables a nitratos. Revisa tu plan de abonado.",
                }
            )
        balances_list.append(pb)

    # Contadores de campaña
    counts = {
        "total": len(year_entries),
        "fitosanitario": sum(1 for e in year_entries if e.get("entry_type") == "fitosanitario"),
        "fertilizacion": sum(1 for e in year_entries if e.get("entry_type") == "fertilizacion"),
        "riego": sum(1 for e in year_entries if e.get("entry_type") == "riego"),
        "cosecha": sum(1 for e in year_entries if e.get("entry_type") == "cosecha"),
        "labor": sum(1 for e in year_entries if e.get("entry_type") == "labor"),
    }

    return {
        "company_name": company_name,
        "company_nif": company_nif,
        "campaign_year": target_year,
        "counts": counts,
        "active_safety_holds": active_safety_holds,
        "alerts": alerts,
        "parcel_balances": balances_list,
    }


def build_siex_json_export(
    company: dict[str, Any],
    config: dict[str, Any],
    applicators: list[dict[str, Any]],
    equipments: list[dict[str, Any]],
    parcels: list[dict[str, Any]],
    entries: list[dict[str, Any]],
    dashboard: dict[str, Any],
) -> dict[str, Any]:
    """Construye el paquete JSON estructurado según bloques del Anexo V del SIEX."""
    app_map = {a["id"]: a for a in applicators}
    eq_map = {eq["id"]: eq for eq in equipments}
    parcel_map = {p["id"]: p for p in parcels}

    def _entry_base(e: dict[str, Any]) -> dict[str, Any]:
        p = parcel_map.get(e.get("parcel_id"))
        return {
            "id_interno": e["id"],
            "fecha": e["entry_date"].isoformat() if isinstance(e.get("entry_date"), date) else str(e.get("entry_date")),
            "parcela_nombre": p["name"] if p else "",
            "recinto_sigpac": e.get("sigpac_ref") or (p.get("sigpac_ref") if p else ""),
            "cultivo": e.get("crop_name") or (p.get("crop_type") if p else ""),
            "superficie_tratada_ha": e.get("treated_area_ha") or (p.get("hectares") if p else None),
            "observaciones": e.get("notes") or "",
        }

    fitos = []
    ferts = []
    riegos = []
    cosechas = []
    labores = []

    for e in entries:
        etype = e.get("entry_type")
        base = _entry_base(e)
        if etype == "fitosanitario":
            app = app_map.get(e.get("applicator_id"))
            eq = eq_map.get(e.get("equipment_id"))
            fitos.append(
                {
                    **base,
                    "producto_comercial": e.get("product_name"),
                    "num_registro_mapa": e.get("mapa_reg_number"),
                    "materia_activa": e.get("active_substance"),
                    "plaga_objetivo": e.get("pest_target"),
                    "dosis": e.get("dose_value"),
                    "unidad_dosis": e.get("dose_unit"),
                    "caldo_l_ha": e.get("broth_volume_l_ha"),
                    "plazo_seguridad_dias": e.get("safety_days"),
                    "aplicador_nombre": app["full_name"] if app else None,
                    "aplicador_ropo": app["ropo_number"] if app else None,
                    "equipo_nombre": eq["name"] if eq else None,
                    "equipo_roma": eq["roma_number"] if eq else None,
                    "condiciones_meteo": e.get("weather_snapshot_json"),
                }
            )
        elif etype == "fertilizacion":
            ferts.append(
                {
                    **base,
                    "fertilizante": e.get("product_name"),
                    "tipo_fertilizante": e.get("fertilizer_type"),
                    "dosis": e.get("dose_value"),
                    "unidad_dosis": e.get("dose_unit"),
                    "riqueza_n_pct": e.get("n_pct"),
                    "riqueza_p2o5_pct": e.get("p_pct"),
                    "riqueza_k2o_pct": e.get("k_pct"),
                }
            )
        elif etype == "riego":
            riegos.append(
                {
                    **base,
                    "volumen_m3_ha": e.get("water_m3_ha"),
                    "sistema_riego": e.get("irrigation_system"),
                }
            )
        elif etype == "cosecha":
            cosechas.append(
                {
                    **base,
                    "produccion_kg": e.get("harvest_kg"),
                    "destino_comprador": e.get("harvest_destination"),
                    "lote_albaran": e.get("batch_lot"),
                }
            )
        else:
            labores.append(base)

    return {
        "esquema": "AgroCopiloto-CUE-SIEX-AnexoV-v1",
        "generado_en": datetime.utcnow().isoformat() + "Z",
        "campana": dashboard["campaign_year"],
        "explotacion": {
            "razon_social": company.get("name"),
            "nif": company.get("nif"),
            "codigo_rea": config.get("rea_code"),
            "municipio": company.get("municipality"),
            "provincia": company.get("province"),
            "gestion_integrada_plagas": config.get("integrated_pest_mgmt"),
            "asesor_tecnico": config.get("advisor_name"),
            "asesor_ropo": config.get("advisor_ropo"),
        },
        "aplicadores_ropo": [
            {
                "nombre": a["full_name"],
                "nif": a.get("nif"),
                "ropo": a["ropo_number"],
                "nivel": a["ropo_level"],
                "caducidad": a["ropo_expiry"].isoformat() if isinstance(a.get("ropo_expiry"), date) else None,
            }
            for a in applicators
        ],
        "equipos_aplicacion_roma": [
            {
                "nombre": eq["name"],
                "tipo": eq["equipment_type"],
                "roma": eq.get("roma_number"),
                "ultima_iteaf": eq["iteaf_last_date"].isoformat() if isinstance(eq.get("iteaf_last_date"), date) else None,
                "proxima_iteaf": eq["iteaf_next_date"].isoformat() if isinstance(eq.get("iteaf_next_date"), date) else None,
            }
            for eq in equipments
        ],
        "parcelas_sigpac": [
            {
                "nombre": p["name"],
                "cultivo": p["crop_type"],
                "hectareas": p["hectares"],
                "regimen": p["irrigation_type"],
                "referencia_sigpac": p.get("sigpac_ref"),
                "uso_sigpac": p.get("sigpac_uso"),
            }
            for p in parcels
        ],
        "bloque_tratamientos_fitosanitarios": fitos,
        "bloque_fertilizacion": ferts,
        "bloque_riegos": riegos,
        "bloque_cosechas": cosechas,
        "bloque_labores": labores,
        "balance_campana_por_parcela": dashboard["parcel_balances"],
    }


def build_cue_csv_export(
    company_name: str,
    company_nif: str,
    rea_code: str | None,
    applicators: list[dict[str, Any]],
    equipments: list[dict[str, Any]],
    parcels: list[dict[str, Any]],
    entries: list[dict[str, Any]],
) -> str:
    """Genera CSV con BOM UTF-8 y separador ';' listo para Excel España / gestorías."""
    app_map = {a["id"]: a for a in applicators}
    eq_map = {eq["id"]: eq for eq in equipments}
    parcel_map = {p["id"]: p for p in parcels}

    buf = io.StringIO()
    buf.write("\ufeff")  # BOM UTF-8 para Excel
    writer = csv.writer(buf, delimiter=";")
    writer.writerow(
        [
            "Explotacion",
            "NIF",
            "Codigo_REA",
            "Fecha",
            "Bloque_CUE",
            "Parcela",
            "Referencia_SIGPAC",
            "Cultivo",
            "Superficie_ha",
            "Producto_o_Abono",
            "Num_Registro_MAPA",
            "Materia_Activa",
            "Plaga_o_Motivo",
            "Dosis",
            "Unidad",
            "Caldo_L_ha",
            "Plazo_Seguridad_Dias",
            "Tipo_Abono",
            "N_pct",
            "P2O5_pct",
            "K2O_pct",
            "Riego_m3_ha",
            "Cosecha_kg",
            "Destino_Lote",
            "Aplicador_ROPO",
            "Equipo_ROMA",
            "Coste_EUR",
            "Observaciones",
        ]
    )

    for e in entries:
        p = parcel_map.get(e.get("parcel_id"))
        app = app_map.get(e.get("applicator_id"))
        eq = eq_map.get(e.get("equipment_id"))
        ed = e.get("entry_date")
        writer.writerow(
            [
                company_name,
                company_nif,
                rea_code or "",
                ed.isoformat() if isinstance(ed, date) else str(ed or ""),
                ENTRY_TYPE_LABELS.get(e.get("entry_type", ""), e.get("entry_type", "")),
                p["name"] if p else "",
                e.get("sigpac_ref") or (p.get("sigpac_ref") if p else "") or "",
                e.get("crop_name") or (p.get("crop_type") if p else "") or "",
                e.get("treated_area_ha") or (p.get("hectares") if p else "") or "",
                e.get("product_name") or "",
                e.get("mapa_reg_number") or "",
                e.get("active_substance") or "",
                e.get("pest_target") or "",
                e.get("dose_value") if e.get("dose_value") is not None else "",
                e.get("dose_unit") or "",
                e.get("broth_volume_l_ha") if e.get("broth_volume_l_ha") is not None else "",
                e.get("safety_days") if e.get("safety_days") is not None else "",
                e.get("fertilizer_type") or "",
                e.get("n_pct") if e.get("n_pct") is not None else "",
                e.get("p_pct") if e.get("p_pct") is not None else "",
                e.get("k_pct") if e.get("k_pct") is not None else "",
                e.get("water_m3_ha") if e.get("water_m3_ha") is not None else "",
                e.get("harvest_kg") if e.get("harvest_kg") is not None else "",
                " · ".join(x for x in (e.get("harvest_destination"), e.get("batch_lot")) if x),
                f"{app['full_name']} ({app['ropo_number']})" if app else "",
                f"{eq['name']} ({eq['roma_number'] or 'sin ROMA'})" if eq else "",
                e.get("cost_eur") if e.get("cost_eur") is not None else "",
                e.get("notes") or "",
            ]
        )

    return buf.getvalue()
