"""
Motor de Cálculo Financiero y de Horas Determinista de AgroCopiloto.

REGLA DE ORO:
La Inteligencia Artificial NUNCA calcula números ni métricas financieras.
Todas las cifras de rentabilidad, dato real vs estimado, márgenes por hectárea,
cuotas de préstamo, escenario de mal año, disponibilidad de horas en mes punta,
punto de equilibrio, payback, VAN y TIR se calculan aquí de forma exacta,
reproducible y transparente usando pandas, numpy y numpy-financial.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

import numpy as np
import numpy_financial as npf
import pandas as pd


AGRICULTURAL_CATEGORIES: dict[str, dict[str, str]] = {
    "semillas": {"label": "Semillas y plantones", "default_type": "gasto"},
    "abono": {"label": "Abono y fertilizantes", "default_type": "gasto"},
    "gasoil": {"label": "Gasoil y combustible", "default_type": "gasto"},
    "fitosanitarios": {"label": "Fitosanitarios y tratamientos", "default_type": "gasto"},
    "agua": {"label": "Agua y luz de riego", "default_type": "gasto"},
    "maquinaria": {"label": "Maquinaria, talleres y alquiler", "default_type": "gasto"},
    "mano_de_obra": {"label": "Mano de obra, poda y recolección", "default_type": "gasto"},
    "arrendamiento": {"label": "Arrendamientos y rentas", "default_type": "gasto"},
    "seguro_agrario": {"label": "Seguro agrario y otros seguros", "default_type": "gasto"},
    "otros_gastos": {"label": "Otros gastos de la finca", "default_type": "gasto"},
    "venta_cosecha": {"label": "Venta de cosecha", "default_type": "ingreso"},
    "subvencion_pac": {"label": "Subvención PAC y ayudas", "default_type": "ingreso"},
    "otros_ingresos": {"label": "Otros ingresos", "default_type": "ingreso"},
}

MONTH_NAMES_ES = {
    "E": "Enero",
    "F": "Febrero",
    "M": "Marzo",
    "A": "Abril",
    "My": "Mayo",
    "Jn": "Junio",
    "Jl": "Julio",
    "Ag": "Agosto",
    "S": "Septiembre",
    "O": "Octubre",
    "N": "Noviembre",
    "D": "Diciembre",
}


def _round2(value: float | int | np.floating[Any]) -> float:
    val = float(value)
    if np.isnan(val) or np.isinf(val):
        return 0.0
    rounded = round(val, 2)
    return 0.0 if rounded == -0.0 else rounded


def _fmt_eur(val: float) -> str:
    return f"{round(val):,}".replace(",", ".") + " €"


def _safe_irr_pct(cashflows: list[float]) -> float | None:
    arr = np.array(cashflows, dtype=float)
    if arr.size < 2 or not (np.any(arr < 0) and np.any(arr > 0)):
        return None
    try:
        irr = float(npf.irr(arr))
        if np.isnan(irr) or np.isinf(irr) or irr <= -1.0 or irr > 10.0:
            return None
        return _round2(irr * 100.0)
    except Exception:
        return None


def _safe_npv(rate_pct: float, cashflows: list[float]) -> float:
    rate = float(rate_pct) / 100.0
    arr = np.array(cashflows, dtype=float)
    if arr.size == 0:
        return 0.0
    return _round2(float(npf.npv(rate, arr)))


def _annual_loan_payment(principal: float, annual_rate_pct: float, years: int) -> float:
    if principal <= 0 or years <= 0:
        return 0.0
    rate = float(annual_rate_pct) / 100.0
    if rate == 0.0:
        return float(principal) / float(years)
    return float(-npf.pmt(rate=rate, nper=years, pv=principal))


def _compute_interpolated_payback(cashflows: list[float]) -> float | None:
    if not cashflows:
        return None
    if cashflows[0] >= 0:
        return 0.0
    cumulative = cashflows[0]
    for year in range(1, len(cashflows)):
        prev_cum = cumulative
        cf = cashflows[year]
        cumulative += cf
        if cumulative >= 0:
            if cf <= 0:
                return float(year)
            fraction = abs(prev_cum) / cf
            return _round2((year - 1) + fraction)
    return None


def _build_monthly_hours_list(
    profile: dict[str, Any] | None,
    df: pd.DataFrame | None = None,
) -> tuple[list[dict[str, Any]], Literal["real", "perfil"], int]:
    raw = (profile or {}).get("monthly_hours_json") or {}
    free_h = float((profile or {}).get("free_hours_per_month", 60.0) or 60.0)
    ordered_keys = ["E", "F", "M", "A", "My", "Jn", "Jl", "Ag", "S", "O", "N", "D"]
    current_year = date.today().year

    real_by_month: dict[int, float] = {}
    hours_year = current_year
    hours_source: Literal["real", "perfil"] = "perfil"

    if df is not None and not df.empty and "labor_hours" in df.columns and "date_dt" in df.columns:
        valid_h = df[(df["labor_hours"] > 0) & df["date_dt"].notna()].copy()
        if not valid_h.empty:
            valid_h["year_num"] = valid_h["date_dt"].dt.year.astype(int)
            valid_h["month_num"] = valid_h["date_dt"].dt.month.astype(int)
            if (valid_h["year_num"] == current_year).any():
                hours_year = current_year
            else:
                hours_year = int(valid_h["year_num"].max())
            year_df = valid_h[valid_h["year_num"] == hours_year]
            grouped = year_df.groupby("month_num")["labor_hours"].sum()
            real_by_month = {int(m): float(h) for m, h in grouped.items()}
            if sum(real_by_month.values()) > 0:
                hours_source = "real"

    out = []
    for idx, k in enumerate(ordered_keys, start=1):
        hrs = real_by_month.get(idx, 0.0) if hours_source == "real" else float(raw.get(k, 0))
        out.append(
            {
                "key": k,
                "month_name": MONTH_NAMES_ES.get(k, k),
                "hours": _round2(hrs),
                "free_hours": _round2(free_h),
                "overloaded": hrs > free_h and hrs > 0,
            }
        )
    return out, hours_source, hours_year


# ==============================================================================
# 1. RADIOGRAFÍA DE TU EXPLOTACIÓN (DATO REAL VS ESTIMADO + HORAS + ALERTAS)
# ==============================================================================


def compute_farm_overview(
    transactions: list[dict[str, Any]],
    parcels: list[dict[str, Any]],
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Calcula la radiografía económica determinista de toda la explotación:
    - Lo que entra, lo que sale, dinero limpio (y sin contar ayudas PAC).
    - Distinción explícita entre 'Dato real' y 'Estimado' en cada parcela.
    - Explicación automática si alguna parcela pierde dinero.
    - Aviso prioritario de sobrecarga de horas en el mes punta.
    - Trazabilidad exacta por ID de movimiento.
    """
    total_hectares = sum(float(p.get("hectares", 0.0) or 0.0) for p in parcels)

    if transactions:
        df = pd.DataFrame(transactions)
        df["amount"] = pd.to_numeric(df["amount"], errors="coerce").fillna(0.0)
        if "is_estimated" not in df.columns:
            df["is_estimated"] = False
        df["is_estimated"] = df["is_estimated"].fillna(False).astype(bool)
        if "labor_hours" not in df.columns:
            df["labor_hours"] = 0.0
        df["labor_hours"] = pd.to_numeric(df["labor_hours"], errors="coerce").fillna(0.0)
        df["date_dt"] = pd.to_datetime(df["date"], errors="coerce")
        df["month"] = df["date_dt"].dt.strftime("%Y-%m").fillna("Sin fecha")
    else:
        df = pd.DataFrame(
            columns=[
                "id", "date", "concept", "tx_type", "category", "amount",
                "parcel_id", "is_estimated", "labor_hours", "month",
            ]
        )

    ingresos_df = df[df["tx_type"] == "ingreso"] if not df.empty else df
    gastos_df = df[df["tx_type"] == "gasto"] if not df.empty else df

    total_ingresos = float(ingresos_df["amount"].sum()) if not ingresos_df.empty else 0.0
    total_gastos = float(gastos_df["amount"].sum()) if not gastos_df.empty else 0.0
    total_ayudas = (
        float(ingresos_df[ingresos_df["category"] == "subvencion_pac"]["amount"].sum())
        if not ingresos_df.empty
        else 0.0
    )
    dinero_limpio = total_ingresos - total_gastos
    dinero_limpio_sin_ayudas = (total_ingresos - total_ayudas) - total_gastos
    margen_pct = (dinero_limpio / total_ingresos * 100.0) if total_ingresos > 0 else 0.0
    total_labor_hours = float(df["labor_hours"].sum()) if not df.empty else 0.0

    dinero_limpio_por_ha = (dinero_limpio / total_hectares) if total_hectares > 0 else 0.0
    coste_real_por_ha = (total_gastos / total_hectares) if total_hectares > 0 else 0.0
    ingreso_por_ha = (total_ingresos / total_hectares) if total_hectares > 0 else 0.0

    gastos_generales_df = (
        gastos_df[gastos_df["parcel_id"].isna()] if not gastos_df.empty else gastos_df
    )
    ingresos_generales_df = (
        ingresos_df[ingresos_df["parcel_id"].isna()] if not ingresos_df.empty else ingresos_df
    )
    gastos_generales_total = (
        float(gastos_generales_df["amount"].sum()) if not gastos_generales_df.empty else 0.0
    )
    ingresos_generales_total = (
        float(ingresos_generales_df["amount"].sum()) if not ingresos_generales_df.empty else 0.0
    )

    parcel_breakdown: list[dict[str, Any]] = []
    for parcel in parcels:
        pid = parcel["id"]
        ha = float(parcel.get("hectares", 0.0) or 0.0)
        p_df = df[df["parcel_id"] == pid] if not df.empty else df
        p_ing = float(p_df[p_df["tx_type"] == "ingreso"]["amount"].sum()) if not p_df.empty else 0.0
        p_gas_directo = (
            float(p_df[p_df["tx_type"] == "gasto"]["amount"].sum()) if not p_df.empty else 0.0
        )
        p_hours = float(p_df["labor_hours"].sum()) if not p_df.empty else 0.0

        # Distinguir "Dato real" vs "Estimado" (si hay algún movimiento estimado o faltan cobros/gastos)
        has_estimated_tx = bool(p_df["is_estimated"].any()) if not p_df.empty else True
        has_income = bool((p_df["tx_type"] == "ingreso").any()) if not p_df.empty else False
        data_quality: Literal["real", "estimado"] = (
            "estimado" if (p_df.empty or has_estimated_tx or not has_income) else "real"
        )

        ha_weight = (ha / total_hectares) if total_hectares > 0 else 0.0
        p_gas_repartido = gastos_generales_total * ha_weight
        p_ing_repartido = ingresos_generales_total * ha_weight

        p_ing_total = p_ing + p_ing_repartido
        p_gas_total = p_gas_directo + p_gas_repartido
        p_limpio = p_ing_total - p_gas_total
        parcel_tx_ids = [int(x) for x in p_df["id"].tolist()] if not p_df.empty else []

        parcel_breakdown.append(
            {
                "parcel_id": pid,
                "name": parcel["name"],
                "crop_type": parcel["crop_type"],
                "hectares": _round2(ha),
                "ingresos_directos": _round2(p_ing),
                "ingresos_totales": _round2(p_ing_total),
                "gastos_directos": _round2(p_gas_directo),
                "gastos_generales_repartidos": _round2(p_gas_repartido),
                "gastos_totales": _round2(p_gas_total),
                "dinero_limpio": _round2(p_limpio),
                "dinero_limpio_por_ha": _round2(p_limpio / ha) if ha > 0 else 0.0,
                "coste_por_ha": _round2(p_gas_total / ha) if ha > 0 else 0.0,
                "ingreso_por_ha": _round2(p_ing_total / ha) if ha > 0 else 0.0,
                "labor_hours": _round2(p_hours),
                "data_quality": data_quality,
                "sigpac_ref": parcel.get("sigpac_ref"),
                "sigpac_uso": parcel.get("sigpac_uso"),
                "sigpac_slope_pct": parcel.get("sigpac_slope_pct"),
                "sigpac_irrigation_coef": parcel.get("sigpac_irrigation_coef"),
                "sigpac_geojson": parcel.get("sigpac_geojson"),
                "transaction_ids": parcel_tx_ids,
                "transaction_count": len(parcel_tx_ids),
            }
        )

    # Ordenar de la que más deja a la que menos (como en las pantallas de Besana)
    parcel_breakdown.sort(key=lambda item: item["dinero_limpio"], reverse=True)

    # Explicación automática para parcelas que pierden dinero
    negative_parcel_alerts: list[dict[str, Any]] = []
    positive_parcels = [p for p in parcel_breakdown if p["dinero_limpio"] >= 0]
    avg_pos_ing_ha = (
        float(np.mean([p["ingreso_por_ha"] for p in positive_parcels])) if positive_parcels else 0.0
    )
    avg_pos_cost_ha = (
        float(np.mean([p["coste_por_ha"] for p in positive_parcels])) if positive_parcels else 0.0
    )

    for p in parcel_breakdown:
        if p["dinero_limpio"] < 0:
            if avg_pos_ing_ha > 0 and p["ingreso_por_ha"] < avg_pos_ing_ha * 0.75:
                reason = (
                    f"Da menos ingresos por hectárea ({_fmt_eur(p['ingreso_por_ha'])}/ha frente a "
                    f"{_fmt_eur(avg_pos_ing_ha)}/ha de media) y cuesta casi lo mismo trabajarla "
                    f"({_fmt_eur(p['coste_por_ha'])}/ha)."
                )
            elif avg_pos_cost_ha > 0 and p["coste_por_ha"] > avg_pos_cost_ha * 1.15:
                reason = (
                    f"Tiene gastos muy altos ({_fmt_eur(p['coste_por_ha'])}/ha frente a "
                    f"{_fmt_eur(avg_pos_cost_ha)}/ha en las demás) que se comen la cosecha."
                )
            else:
                reason = (
                    f"Lo que cuesta trabajarla ({_fmt_eur(p['gastos_totales'])}) supera en "
                    f"{_fmt_eur(abs(p['dinero_limpio']))} a lo que ha dado esta campaña."
                )
            negative_parcel_alerts.append(
                {
                    "parcel_id": p["parcel_id"],
                    "parcel_name": p["name"],
                    "dinero_limpio": p["dinero_limpio"],
                    "title": f"{p['name']} pierde dinero",
                    "explanation": reason,
                }
            )

    # Desglose por categoría agrícola con trazabilidad exacta
    category_breakdown: list[dict[str, Any]] = []
    if not df.empty:
        for (cat, tx_type), grp in df.groupby(["category", "tx_type"]):
            cat_str = str(cat)
            type_str = str(tx_type)
            total_cat = float(grp["amount"].sum())
            denom = total_ingresos if type_str == "ingreso" else total_gastos
            share_pct = (total_cat / denom * 100.0) if denom > 0 else 0.0
            meta = AGRICULTURAL_CATEGORIES.get(
                cat_str, {"label": cat_str.replace("_", " ").capitalize()}
            )
            category_breakdown.append(
                {
                    "category": cat_str,
                    "label": meta["label"],
                    "tx_type": type_str,
                    "total": _round2(total_cat),
                    "share_pct": _round2(share_pct),
                    "count": int(len(grp)),
                    "transaction_ids": [int(x) for x in grp["id"].tolist()],
                }
            )
        category_breakdown.sort(key=lambda item: item["total"], reverse=True)

    # Evolución mensual
    monthly_series: list[dict[str, Any]] = []
    if not df.empty:
        months = sorted([m for m in df["month"].unique() if m != "Sin fecha"])
        acumulado = 0.0
        for m in months:
            m_df = df[df["month"] == m]
            m_ing = float(m_df[m_df["tx_type"] == "ingreso"]["amount"].sum())
            m_gas = float(m_df[m_df["tx_type"] == "gasto"]["amount"].sum())
            m_neto = m_ing - m_gas
            acumulado += m_neto
            monthly_series.append(
                {
                    "month": m,
                    "ingresos": _round2(m_ing),
                    "gastos": _round2(m_gas),
                    "dinero_limpio": _round2(m_neto),
                    "acumulado": _round2(acumulado),
                }
            )

    # Análisis de carga horaria mensual (priorizando horas reales registradas en campaña)
    monthly_hours, monthly_hours_source, monthly_hours_year = _build_monthly_hours_list(profile, df)
    overloaded = [m for m in monthly_hours if m["overloaded"]]
    workload_alert = None
    if overloaded:
        worst = max(overloaded, key=lambda m: m["hours"] - m["free_hours"])
        workload_alert = {
            "month": worst["month_name"],
            "required_hours": worst["hours"],
            "free_hours": worst["free_hours"],
            "deficit_hours": _round2(worst["hours"] - worst["free_hours"]),
            "title": f"{worst['month_name']} no te da de sí",
            "message": (
                f"La campaña en {worst['month_name'].lower()} te pide {int(round(worst['hours']))} horas "
                f"y tienes {int(round(worst['free_hours']))}. ¿Miramos qué opciones hay?"
            ),
        }

    return {
        "summary": {
            "total_ingresos": _round2(total_ingresos),
            "total_gastos": _round2(total_gastos),
            "total_ayudas": _round2(total_ayudas),
            "dinero_limpio": _round2(dinero_limpio),
            "dinero_limpio_sin_ayudas": _round2(dinero_limpio_sin_ayudas),
            "margen_pct": _round2(margen_pct),
            "superficie_total_ha": _round2(total_hectares),
            "ingreso_por_ha": _round2(ingreso_por_ha),
            "coste_real_por_ha": _round2(coste_real_por_ha),
            "dinero_limpio_por_ha": _round2(dinero_limpio_por_ha),
            "total_labor_hours": _round2(total_labor_hours),
            "gastos_generales_sin_parcela": _round2(gastos_generales_total),
            "ingresos_generales_sin_parcela": _round2(ingresos_generales_total),
            "total_movimientos": int(len(df)),
            "ingresos_transaction_ids": [int(x) for x in ingresos_df["id"].tolist()]
            if not ingresos_df.empty
            else [],
            "gastos_transaction_ids": [int(x) for x in gastos_df["id"].tolist()]
            if not gastos_df.empty
            else [],
            "all_transaction_ids": [int(x) for x in df["id"].tolist()] if not df.empty else [],
        },
        "by_parcel": parcel_breakdown,
        "by_category": category_breakdown,
        "monthly_series": monthly_series,
        "monthly_hours": monthly_hours,
        "monthly_hours_source": monthly_hours_source,
        "monthly_hours_year": monthly_hours_year,
        "workload_alert": workload_alert,
        "negative_parcel_alerts": negative_parcel_alerts,
    }


# ==============================================================================
# 2. SIMULADOR ESTRELLA: MECANIZAR RECOLECCIÓN / VENDIMIA (DINERO + HORAS)
# ==============================================================================


@dataclass
class MechanizeHarvestInput:
    nombre_parcela: str = "La Vega"
    hectareas: float = 4.0
    coste_obra_inversion: float = 36000.0
    ahorros_que_pone: float = 12000.0
    ahorros_totales: float = 28700.0
    anos_financiacion: int = 10
    interes_anual_pct: float = 4.5
    coste_actual_recoleccion_anual: float = 4480.0
    coste_maquina_anual: float = 1600.0
    coste_cuadrilla_completa_anual: float = 5880.0
    horas_mes_punta_actual: float = 90.0
    horas_mes_punta_cuadrilla: float = 40.0
    horas_mes_punta_maquina: float = 30.0
    horas_libres_mes: float = 60.0
    mes_punta: str = "Septiembre"
    horizonte_anos: int = 10
    caida_mal_ano_pct: float = 30.0
    ingreso_parcela_anual: float = 11200.0
    tasa_descuento_pct: float = 4.0


def simulate_mechanize_harvest(
    inp: MechanizeHarvestInput,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Responde a las 5 preguntas fijas para decidir si preparar una parcela para
    mecanizar su vendimia/recolección frente a seguir igual o contratar cuadrilla completa.
    Combina dinero, préstamo, escenario de mal año y horas de trabajo en el mes punta.
    """
    horizonte = max(1, int(inp.horizonte_anos))
    anos_fin = max(0, int(inp.anos_financiacion))
    entrada = min(max(0.0, inp.ahorros_que_pone), inp.coste_obra_inversion)
    prestamo = max(0.0, inp.coste_obra_inversion - entrada)

    cuota_anual = _annual_loan_payment(prestamo, inp.interes_anual_pct, anos_fin)
    cuota_mensual = cuota_anual / 12.0
    intereses_totales = max(0.0, cuota_anual * anos_fin - prestamo)

    ahorro_anual_recoleccion = inp.coste_actual_recoleccion_anual - inp.coste_maquina_anual
    diferencia_anual_con_prestamo = ahorro_anual_recoleccion - cuota_anual

    # Payback simple de la inversión sin intereses (como "Recuperas el dinero en 12,5 años" = 36.000 / 2.880)
    payback_anos = (
        _round2(inp.coste_obra_inversion / ahorro_anual_recoleccion)
        if ahorro_anual_recoleccion > 0
        else None
    )

    # Costes acumulados a N años de las 3 opciones
    coste_horizonte_seguir = inp.coste_actual_recoleccion_anual * horizonte
    coste_horizonte_cuadrilla = inp.coste_cuadrilla_completa_anual * horizonte
    coste_horizonte_maquina = (
        entrada + (cuota_anual * min(anos_fin, horizonte)) + (inp.coste_maquina_anual * horizonte)
    )

    extra_cuadrilla_anual = inp.coste_cuadrilla_completa_anual - inp.coste_actual_recoleccion_anual
    horas_ahorradas = inp.horas_mes_punta_actual - inp.horas_mes_punta_maquina

    # Escenario desfavorable (mal año: caída de producción/precio del X%)
    ahorros_tras_entrada = inp.ahorros_totales - entrada
    perdida_mal_ano = inp.ingreso_parcela_anual * (max(0.0, inp.caida_mal_ano_pct) / 100.0)
    colchon_tras_mal_ano = ahorros_tras_entrada - max(0.0, -diferencia_anual_con_prestamo) - (perdida_mal_ano * 0.5)
    # Si la pérdida del mal año es menor, también garantizamos mostrar colchón prudente
    colchon_mal_ano_estimado = max(0.0, ahorros_tras_entrada - max(0.0, cuota_anual - ahorro_anual_recoleccion) - (perdida_mal_ano * 0.3))

    # Flujos incrementales para VAN/TIR y serie anual
    cashflows = [-entrada]
    serie_anual = [
        {
            "year": 0,
            "seguir_igual": 0.0,
            "cuadrilla_completa": 0.0,
            "mecanizar": _round2(entrada),
            "ahorro_acumulado": _round2(-entrada),
        }
    ]
    ac_seguir = 0.0
    ac_cuadrilla = 0.0
    ac_maq = entrada
    ac_ahorro = -entrada

    for y in range(1, horizonte + 1):
        cuota_y = cuota_anual if y <= anos_fin else 0.0
        flujo_y = ahorro_anual_recoleccion - cuota_y
        cashflows.append(flujo_y)
        ac_seguir += inp.coste_actual_recoleccion_anual
        ac_cuadrilla += inp.coste_cuadrilla_completa_anual
        ac_maq += cuota_y + inp.coste_maquina_anual
        ac_ahorro += flujo_y
        serie_anual.append(
            {
                "year": y,
                "seguir_igual": _round2(ac_seguir),
                "cuadrilla_completa": _round2(ac_cuadrilla),
                "mecanizar": _round2(ac_maq),
                "ahorro_acumulado": _round2(ac_ahorro),
            }
        )

    van = _safe_npv(inp.tasa_descuento_pct, cashflows)
    tir_pct = _safe_irr_pct(cashflows)

    # --- Evaluación fija de LAS 5 PREGUNTAS ---
    if payback_anos is not None and payback_anos <= 7.0 and diferencia_anual_con_prestamo > 300:
        q1_status, q1_badge = "si", "Sí"
        q1_detail = f"Recuperas lo gastado en {payback_anos:.1f} años y ahorras {_fmt_eur(diferencia_anual_con_prestamo)}/año"
    elif payback_anos is not None and payback_anos <= 15.0:
        q1_status, q1_badge = "justo", "Muy justo"
        q1_detail = f"Recuperas el dinero en {payback_anos:.1f} años"
    else:
        q1_status, q1_badge = "no", "No"
        q1_detail = (
            f"Tardarías {payback_anos:.1f} años en recuperarlo"
            if payback_anos
            else "El ahorro anual no cubre la obra"
        )

    if ahorros_tras_entrada >= 3000 and cuota_mensual <= max(600.0, inp.ingreso_parcela_anual / 12.0 * 0.45):
        q2_status, q2_badge = "si", "Sí"
        q2_detail = f"{_fmt_eur(cuota_mensual)} al mes durante {anos_fin} años" if anos_fin > 0 else "Lo pagas al contado sin préstamo"
    elif ahorros_tras_entrada >= 0:
        q2_status, q2_badge = "justo", "Justo"
        q2_detail = f"{_fmt_eur(cuota_mensual)}/mes y te deja poco margen de ahorros ({_fmt_eur(ahorros_tras_entrada)})"
    else:
        q2_status, q2_badge = "no", "No"
        q2_detail = f"Te faltan {_fmt_eur(abs(ahorros_tras_entrada))} para la entrada inicial"

    if colchon_mal_ano_estimado >= 5000:
        q3_status, q3_badge = "si", "Sí"
        q3_detail = f"Incluso con un {int(inp.caida_mal_ano_pct)}% menos de cosecha te quedarían unos {_fmt_eur(colchon_mal_ano_estimado)} ahorrados"
    elif colchon_mal_ano_estimado >= 1500:
        q3_status, q3_badge = "justo", "Justo"
        q3_detail = f"Un mal año te dejaría con solo {_fmt_eur(colchon_mal_ano_estimado)} de colchón"
    else:
        q3_status, q3_badge = "no", "No"
        q3_detail = "Un mal año te obligaría a pedir liquidez o apurar tus ahorros"

    if inp.horas_mes_punta_maquina <= inp.horas_libres_mes:
        q4_status, q4_badge = "si", "Sí"
        q4_detail = f"{inp.mes_punta} baja de {int(inp.horas_mes_punta_actual)} a {int(inp.horas_mes_punta_maquina)} horas (tienes {int(inp.horas_libres_mes)} h)"
    else:
        q4_status, q4_badge = "no", "No"
        q4_detail = f"Aunque baja a {int(inp.horas_mes_punta_maquina)} h, sigue superando tus {int(inp.horas_libres_mes)} h libres"

    cuadrilla_fits_hours = inp.horas_mes_punta_cuadrilla <= inp.horas_libres_mes
    if cuadrilla_fits_hours and q1_status != "si":
        q5_status, q5_badge = "puede", "Puede"
        q5_detail = "Probar un año con una cuadrilla completa sin hacer la obra"
    elif q1_status == "no":
        q5_status, q5_badge = "si", "Sí"
        q5_detail = "Seguir sin invertir o contratar cuadrilla completa antes de endeudarte"
    else:
        q5_status, q5_badge = "puede", "Valorar"
        q5_detail = f"Comparar con cuadrilla completa (+{_fmt_eur(extra_cuadrilla_anual)}/año sin inversión inicial)"

    # Titular honesto (no empuja a invertir si solo quita trabajo y apenas da dinero)
    if q4_status == "si" and q1_status == "justo":
        headline = "Te quita trabajo, pero apenas te da dinero"
        veredicto = "ajustado"
    elif q1_status == "si" and q2_status == "si" and q3_status != "no" and q4_status == "si":
        headline = "Te sale a cuenta y además te libera horas"
        veredicto = "favorable"
    elif q1_status == "no" or q2_status == "no":
        headline = "Con estos números no te conviene hacer la inversión"
        veredicto = "no_conviene"
    else:
        headline = "Alivia el trabajo, pero vigila la caja antes de firmar"
        veredicto = "ajustado"

    five_questions = [
        {"key": "sale_a_cuenta", "question": "¿Sale a cuenta?", "status": q1_status, "badge": q1_badge, "detail": q1_detail},
        {"key": "lo_puedo_pagar", "question": "¿Lo puedo pagar?", "status": q2_status, "badge": q2_badge, "detail": q2_detail},
        {"key": "aguanto_mal_ano", "question": "¿Aguanto un mal año?", "status": q3_status, "badge": q3_badge, "detail": q3_detail},
        {"key": "tengo_horas", "question": "¿Tengo horas?", "status": q4_status, "badge": q4_badge, "detail": q4_detail},
        {"key": "hay_algo_mejor", "question": "¿Hay algo mejor?", "status": q5_status, "badge": q5_badge, "detail": q5_detail},
    ]

    three_options = [
        {
            "id": "seguir_igual",
            "title": "Seguir igual",
            "badge": None,
            "money_label": f"Recolección {inp.nombre_parcela} {horizonte} años",
            "money_value": _round2(coste_horizonte_seguir),
            "hours_label": f"Tus horas en {inp.mes_punta.lower()}",
            "hours_value": _round2(inp.horas_mes_punta_actual),
            "hours_limit": _round2(inp.horas_libres_mes),
            "hours_over": inp.horas_mes_punta_actual > inp.horas_libres_mes,
            "note": (
                "La más barata, pero no te dan las horas."
                if inp.horas_mes_punta_actual > inp.horas_libres_mes
                else "Sin desembolso inicial ni préstamos."
            ),
        },
        {
            "id": "cuadrilla_completa",
            "title": "Cuadrilla completa",
            "badge": "Se puede probar",
            "money_label": f"Recolección {inp.nombre_parcela} {horizonte} años",
            "money_value": _round2(coste_horizonte_cuadrilla),
            "hours_label": f"Tus horas en {inp.mes_punta.lower()}",
            "hours_value": _round2(inp.horas_mes_punta_cuadrilla),
            "hours_limit": _round2(inp.horas_libres_mes),
            "hours_over": inp.horas_mes_punta_cuadrilla > inp.horas_libres_mes,
            "note": f"Sin inversión inicial. Probar un año cuesta {_fmt_eur(extra_cuadrilla_anual)} más.",
        },
        {
            "id": "mecanizar",
            "title": "Recolectar a máquina",
            "badge": "Inversión" if veredicto != "favorable" else "Recomendable",
            "money_label": f"Obra + máquina {horizonte} años",
            "money_value": _round2(coste_horizonte_maquina),
            "hours_label": f"Tus horas en {inp.mes_punta.lower()}",
            "hours_value": _round2(inp.horas_mes_punta_maquina),
            "hours_limit": _round2(inp.horas_libres_mes),
            "hours_over": inp.horas_mes_punta_maquina > inp.horas_libres_mes,
            "note": f"Pide {_fmt_eur(inp.coste_obra_inversion)} al principio. Luego ahorras {_fmt_eur(ahorro_anual_recoleccion)} cada año.",
        },
    ]

    sensitivity_note = (
        "Si la producción baja un 10–15% tras el cambio o sube el precio de la máquina externa, "
        "compensaría todavía menos. En cambio, una ayuda pública del 30% reduciría el retorno en varios años."
    )
    unchecked_assumptions = [
        "Que la producción de kilos por hectárea siga igual tras la transformación",
        "Que haya máquina recolectora disponible en tu zona en las fechas clave",
        "Si existen ayudas o subvenciones para reestructuración en esta campaña",
    ]

    summary_sheet = {
        "question_title": f"¿Compensa mecanizar las {inp.hectareas:g} hectáreas de {inp.nombre_parcela}?",
        "lead": (
            f"Libera {int(max(0, horas_ahorradas))} horas en {inp.mes_punta.lower()}, "
            f"{'pero en ' + str(horizonte) + ' años cuesta más que seguir igual.' if coste_horizonte_maquina > coste_horizonte_seguir else 'y en ' + str(horizonte) + ' años sale más barato que seguir igual.'} "
            f"Una cuadrilla completa cuesta parecido y se puede probar un año sin invertir."
        ),
        "money_rows": [
            {"label": "Obra / inversión total", "value": _fmt_eur(inp.coste_obra_inversion), "highlight": False},
            {"label": "Ahorros que pones", "value": _fmt_eur(entrada), "highlight": False},
            {"label": f"Préstamo a {anos_fin} años, {inp.interes_anual_pct:g} %", "value": _fmt_eur(prestamo), "highlight": False},
            {"label": "Cuota al año", "value": _fmt_eur(cuota_anual), "highlight": False},
            {"label": "Ahorro en recolección al año", "value": _fmt_eur(ahorro_anual_recoleccion), "highlight": False},
            {
                "label": "Diferencia al año, con préstamo",
                "value": ("+" if diferencia_anual_con_prestamo > 0 else "") + _fmt_eur(diferencia_anual_con_prestamo),
                "highlight": True,
                "negative": diferencia_anual_con_prestamo < 0,
            },
            {
                "label": f"Colchón estimado tras un mal año (-{int(inp.caida_mal_ano_pct)}%)",
                "value": _fmt_eur(colchon_mal_ano_estimado),
                "highlight": False,
            },
        ],
        "monthly_hours": _build_monthly_hours_list(profile),
        "unchecked_assumptions": unchecked_assumptions,
    }

    return {
        "simulator": "mechanize_harvest",
        "veredicto_numerico": veredicto,
        "headline": headline,
        "subtitle": f"Mecanizar {inp.hectareas:g} ha en {inp.nombre_parcela}",
        "kpis": {
            "obra_inversion": _round2(inp.coste_obra_inversion),
            "ahorros_que_pone": _round2(entrada),
            "capital_financiado": _round2(prestamo),
            "cuota_anual_prestamo": _round2(cuota_anual),
            "cuota_mensual_prestamo": _round2(cuota_mensual),
            "intereses_totales": _round2(intereses_totales),
            "ahorro_recoleccion_anual": _round2(ahorro_anual_recoleccion),
            "diferencia_anual_con_prestamo": _round2(diferencia_anual_con_prestamo),
            "payback_anos": payback_anos,
            "colchon_mal_ano": _round2(colchon_mal_ano_estimado),
            "horas_ahorradas_mes_punta": _round2(horas_ahorradas),
            "coste_horizonte_seguir": _round2(coste_horizonte_seguir),
            "coste_horizonte_cuadrilla": _round2(coste_horizonte_cuadrilla),
            "coste_horizonte_maquina": _round2(coste_horizonte_maquina),
            "van": van,
            "tir_pct": tir_pct,
        },
        "five_questions": five_questions,
        "three_options": three_options,
        "sensitivity_note": sensitivity_note,
        "unchecked_assumptions": unchecked_assumptions,
        "summary_sheet": summary_sheet,
        "serie_anual": serie_anual,
    }


# ==============================================================================
# 3. SIMULADOR 2: COMPRA DE MAQUINARIA VS. ALQUILER / SERVICIOS A TERCEROS
# ==============================================================================


@dataclass
class MachinerySimulationInput:
    precio_maquina: float
    entrada: float
    anos_financiacion: int
    interes_anual_pct: float
    hectareas_actuales: float
    coste_alquiler_por_ha: float
    mantenimiento_seguro_anual: float = 0.0
    gasoil_propio_por_ha: float = 0.0
    horas_por_hectarea: float = 2.0
    vida_util_anos: int = 10
    valor_residual_pct: float = 20.0
    tasa_descuento_pct: float = 4.0


def simulate_machinery_vs_rent(
    inp: MachinerySimulationInput,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    entrada = min(max(0.0, inp.entrada), inp.precio_maquina)
    capital_financiado = max(0.0, inp.precio_maquina - entrada)
    anos_fin = max(0, int(inp.anos_financiacion))
    vida_util = max(1, int(inp.vida_util_anos), anos_fin)
    valor_residual = inp.precio_maquina * (max(0.0, min(80.0, inp.valor_residual_pct)) / 100.0)

    cuota_anual = _annual_loan_payment(capital_financiado, inp.interes_anual_pct, anos_fin)
    cuota_mensual = cuota_anual / 12.0
    total_pagado_prestamo = cuota_anual * anos_fin
    intereses_totales = max(0.0, total_pagado_prestamo - capital_financiado)

    coste_fijo_caja_prestamo = cuota_anual + inp.mantenimiento_seguro_anual
    depreciacion_real_anual = (inp.precio_maquina - valor_residual) / vida_util
    coste_fijo_medio_anual = (
        depreciacion_real_anual + (intereses_totales / vida_util) + inp.mantenimiento_seguro_anual
    )

    coste_anual_alquiler = inp.hectareas_actuales * inp.coste_alquiler_por_ha
    coste_variable_propio = inp.hectareas_actuales * inp.gasoil_propio_por_ha
    coste_anual_compra_prestamo = coste_fijo_caja_prestamo + coste_variable_propio
    coste_anual_compra_medio = coste_fijo_medio_anual + coste_variable_propio

    ahorro_anual_caja_prestamo = coste_anual_alquiler - coste_anual_compra_prestamo
    ahorro_anual_medio = coste_anual_alquiler - coste_anual_compra_medio

    ahorro_unitario_ha = inp.coste_alquiler_por_ha - inp.gasoil_propio_por_ha
    if ahorro_unitario_ha > 0:
        punto_equilibrio_ha_medio = coste_fijo_medio_anual / ahorro_unitario_ha
        punto_equilibrio_ha_caja = coste_fijo_caja_prestamo / ahorro_unitario_ha
        punto_equilibrio_horas = punto_equilibrio_ha_medio * inp.horas_por_hectarea
    else:
        punto_equilibrio_ha_medio = None
        punto_equilibrio_ha_caja = None
        punto_equilibrio_horas = None

    cashflows: list[float] = [-entrada]
    serie_anual: list[dict[str, Any]] = [
        {
            "year": 0,
            "coste_acumulado_compra": _round2(entrada),
            "coste_acumulado_alquiler": 0.0,
            "flujo_neto_anual": _round2(-entrada),
            "ahorro_acumulado": _round2(-entrada),
        }
    ]
    acum_compra = entrada
    acum_alquiler = 0.0
    acum_ahorro = -entrada

    for year in range(1, vida_util + 1):
        pago_prestamo = cuota_anual if year <= anos_fin else 0.0
        coste_compra_ano = pago_prestamo + inp.mantenimiento_seguro_anual + coste_variable_propio
        ingreso_residual = valor_residual if year == vida_util else 0.0
        flujo_neto = coste_anual_alquiler - coste_compra_ano + ingreso_residual
        cashflows.append(flujo_neto)
        acum_compra += coste_compra_ano - ingreso_residual
        acum_alquiler += coste_anual_alquiler
        acum_ahorro += flujo_neto
        serie_anual.append(
            {
                "year": year,
                "coste_acumulado_compra": _round2(acum_compra),
                "coste_acumulado_alquiler": _round2(acum_alquiler),
                "flujo_neto_anual": _round2(flujo_neto),
                "ahorro_acumulado": _round2(acum_ahorro),
            }
        )

    van = _safe_npv(inp.tasa_descuento_pct, cashflows)
    tir_pct = _safe_irr_pct(cashflows)
    payback_anos = _compute_interpolated_payback(cashflows)

    if ahorro_anual_medio > 500 and van > 0:
        veredicto: Literal["comprar", "alquilar", "ajustado"] = "comprar"
        headline = "Te sale a cuenta comprar la máquina"
    elif ahorro_anual_medio < -500 or van < -1000:
        veredicto = "alquilar"
        headline = "Ahora mismo te sale mejor seguir alquilando"
    else:
        veredicto = "ajustado"
        headline = "Muy ajustado: piénsalo bien antes de comprar"

    # Las 5 preguntas y 3 opciones (incorporando ahorros y horas del perfil)
    savings_tot = float((profile or {}).get("savings_eur", 28700.0) or 28700.0)
    free_hours = float((profile or {}).get("free_hours_per_month", 60.0) or 60.0)
    peak_month = str((profile or {}).get("peak_month", "Septiembre") or "Septiembre")
    own_hours_needed = min(free_hours * 1.6, inp.hectareas_actuales * inp.horas_por_hectarea * 0.35)
    colchon_mal_ano = max(0.0, savings_tot - entrada - max(0.0, cuota_anual - coste_anual_alquiler) - 2500.0)

    five_questions = [
        {
            "key": "sale_a_cuenta",
            "question": "¿Sale a cuenta?",
            "status": "si" if veredicto == "comprar" else "justo" if veredicto == "ajustado" else "no",
            "badge": "Sí" if veredicto == "comprar" else "Muy justo" if veredicto == "ajustado" else "No",
            "detail": (
                f"Ahorras {_fmt_eur(ahorro_anual_medio)}/año de media (empata en {punto_equilibrio_ha_medio:.0f} ha)"
                if punto_equilibrio_ha_medio
                else "Con este alquiler no llega a compensar"
            ),
        },
        {
            "key": "lo_puedo_pagar",
            "question": "¿Lo puedo pagar?",
            "status": "si" if savings_tot >= entrada + 3000 else "justo" if savings_tot >= entrada else "no",
            "badge": "Sí" if savings_tot >= entrada + 3000 else "Justo" if savings_tot >= entrada else "No",
            "detail": f"{_fmt_eur(cuota_mensual)} al mes durante {anos_fin} años (entrada {_fmt_eur(entrada)})",
        },
        {
            "key": "aguanto_mal_ano",
            "question": "¿Aguanto un mal año?",
            "status": "si" if colchon_mal_ano >= 5000 else "justo" if colchon_mal_ano >= 1500 else "no",
            "badge": "Sí" if colchon_mal_ano >= 5000 else "Justo" if colchon_mal_ano >= 1500 else "No",
            "detail": f"La cuota de {_fmt_eur(cuota_anual)}/año es fija; te quedarían unos {_fmt_eur(colchon_mal_ano)} de colchón",
        },
        {
            "key": "tengo_horas",
            "question": "¿Tengo horas?",
            "status": "si" if own_hours_needed <= free_hours else "justo",
            "badge": "Sí" if own_hours_needed <= free_hours else "Justo",
            "detail": f"Llevarla tú te pide unas {int(own_hours_needed)} h en {peak_month.lower()} (tienes {int(free_hours)} h libres)",
        },
        {
            "key": "hay_algo_mejor",
            "question": "¿Hay algo mejor?",
            "status": "puede",
            "badge": "Puede",
            "detail": "Segunda mano garantizada (~55% del precio) o compartir máquina con un vecino",
        },
    ]

    second_hand_10y = (inp.precio_maquina * 0.55) + (inp.mantenimiento_seguro_anual * 1.2 + coste_variable_propio) * vida_util
    three_options = [
        {
            "id": "alquilar",
            "title": "Seguir alquilando / servicio externo",
            "badge": "Sin deuda",
            "money_label": f"Coste en {vida_util} años",
            "money_value": _round2(acum_alquiler),
            "hours_label": f"Tus horas en {peak_month.lower()}",
            "hours_value": _round2(max(8.0, own_hours_needed * 0.25)),
            "hours_limit": _round2(free_hours),
            "hours_over": False,
            "note": "Pagas solo las hectáreas trabajadas y no asumes averías ni préstamo.",
        },
        {
            "id": "segunda_mano",
            "title": "Máquina de segunda mano",
            "badge": "Se puede valorar",
            "money_label": f"Coste estimado {vida_util} años",
            "money_value": _round2(second_hand_10y),
            "hours_label": f"Tus horas en {peak_month.lower()}",
            "hours_value": _round2(own_hours_needed),
            "hours_limit": _round2(free_hours),
            "hours_over": own_hours_needed > free_hours,
            "note": "Reduce casi a la mitad el desembolso inicial a cambio de vigilar mantenimiento.",
        },
        {
            "id": "comprar_nueva",
            "title": "Comprar máquina nueva",
            "badge": "Recomendable" if veredicto == "comprar" else "Inversión alta",
            "money_label": f"Coste neto {vida_util} años",
            "money_value": _round2(acum_compra),
            "hours_label": f"Tus horas en {peak_month.lower()}",
            "hours_value": _round2(own_hours_needed),
            "hours_limit": _round2(free_hours),
            "hours_over": own_hours_needed > free_hours,
            "note": f"Cuota fija de {_fmt_eur(cuota_anual)}/año durante {anos_fin} años; total autonomía en campaña.",
        },
    ]

    unchecked_assumptions = [
        "Que no surja una avería grande fuera de garantía en los primeros años",
        "Que el precio del gasoil agrícola y del alquiler externo se mantengan estables",
        "Que sigas trabajando al menos las mismas hectáreas cada campaña",
    ]

    summary_sheet = {
        "question_title": f"¿Compensa comprar esta máquina de {_fmt_eur(inp.precio_maquina)} para {inp.hectareas_actuales:g} ha?",
        "lead": f"{headline}. Alquilar te cuesta {_fmt_eur(coste_anual_alquiler)}/año frente a {_fmt_eur(coste_anual_compra_medio)}/año de coste medio comprando.",
        "money_rows": [
            {"label": "Precio de la máquina", "value": _fmt_eur(inp.precio_maquina), "highlight": False},
            {"label": "Entrada al contado", "value": _fmt_eur(entrada), "highlight": False},
            {"label": f"Préstamo a {anos_fin} años ({inp.interes_anual_pct:g} %)", "value": _fmt_eur(capital_financiado), "highlight": False},
            {"label": "Cuota préstamo al año", "value": _fmt_eur(cuota_anual), "highlight": False},
            {"label": "Coste alquiler al año", "value": _fmt_eur(coste_anual_alquiler), "highlight": False},
            {
                "label": "Ahorro / diferencia media al año",
                "value": ("+" if ahorro_anual_medio > 0 else "") + _fmt_eur(ahorro_anual_medio),
                "highlight": True,
                "negative": ahorro_anual_medio < 0,
            },
        ],
        "monthly_hours": _build_monthly_hours_list(profile),
        "unchecked_assumptions": unchecked_assumptions,
    }

    return {
        "simulator": "machinery_vs_rent",
        "veredicto_numerico": veredicto,
        "headline": headline,
        "subtitle": f"Máquina de {_fmt_eur(inp.precio_maquina)} para {inp.hectareas_actuales:g} ha",
        "kpis": {
            "capital_financiado": _round2(capital_financiado),
            "cuota_anual_prestamo": _round2(cuota_anual),
            "cuota_mensual_prestamo": _round2(cuota_mensual),
            "intereses_totales": _round2(intereses_totales),
            "coste_anual_alquiler": _round2(coste_anual_alquiler),
            "coste_anual_compra_durante_prestamo": _round2(coste_anual_compra_prestamo),
            "coste_anual_compra_medio": _round2(coste_anual_compra_medio),
            "ahorro_anual_durante_prestamo": _round2(ahorro_anual_caja_prestamo),
            "ahorro_anual_medio": _round2(ahorro_anual_medio),
            "punto_equilibrio_hectareas": _round2(punto_equilibrio_ha_medio)
            if punto_equilibrio_ha_medio is not None
            else None,
            "punto_equilibrio_hectareas_caja": _round2(punto_equilibrio_ha_caja)
            if punto_equilibrio_ha_caja is not None
            else None,
            "punto_equilibrio_horas": _round2(punto_equilibrio_horas)
            if punto_equilibrio_horas is not None
            else None,
            "hectareas_actuales": _round2(inp.hectareas_actuales),
            "payback_anos": payback_anos,
            "van": van,
            "tir_pct": tir_pct,
            "valor_residual_estimado": _round2(valor_residual),
            "vida_util_anos": vida_util,
            "ahorro_total_vida_util": _round2(acum_ahorro),
        },
        "five_questions": five_questions,
        "three_options": three_options,
        "sensitivity_note": (
            f"El número decisivo son las hectáreas al año: por debajo de "
            f"{punto_equilibrio_ha_medio:.0f} ha conviene alquilar; por encima empieza a compensar comprar."
            if punto_equilibrio_ha_medio
            else "Con el coste actual de alquiler y gasoil, comprar no llega a empatar."
        ),
        "unchecked_assumptions": unchecked_assumptions,
        "summary_sheet": summary_sheet,
        "serie_anual": serie_anual,
    }


# ==============================================================================
# 4. SIMULADOR 3: INVERSIÓN EN RIEGO / MEJORA DE LA EXPLOTACIÓN
# ==============================================================================


@dataclass
class IrrigationSimulationInput:
    coste_instalacion: float
    subvencion_pct: float
    ahorro_anual_agua_luz: float
    aumento_cosecha_anual_eur: float
    coste_mantenimiento_anual: float = 0.0
    horizonte_anos: int = 15
    hectareas_afectadas: float = 10.0
    tasa_descuento_pct: float = 4.0


def simulate_irrigation_investment(
    inp: IrrigationSimulationInput,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    horizonte = max(1, int(inp.horizonte_anos))
    subv_pct = max(0.0, min(95.0, inp.subvencion_pct))
    importe_subvencion = inp.coste_instalacion * (subv_pct / 100.0)
    inversion_neta = max(0.0, inp.coste_instalacion - importe_subvencion)

    beneficio_bruto_anual = inp.ahorro_anual_agua_luz + inp.aumento_cosecha_anual_eur
    beneficio_neto_anual = beneficio_bruto_anual - inp.coste_mantenimiento_anual

    cashflows: list[float] = [-inversion_neta] + [beneficio_neto_anual] * horizonte
    payback_anos = (
        _round2(inversion_neta / beneficio_neto_anual) if beneficio_neto_anual > 0 else None
    )
    van = _safe_npv(inp.tasa_descuento_pct, cashflows)
    tir_pct = _safe_irr_pct(cashflows)

    serie_anual: list[dict[str, Any]] = [
        {"year": 0, "flujo_anual": _round2(-inversion_neta), "caja_acumulada": _round2(-inversion_neta)}
    ]
    acum = -inversion_neta
    for year in range(1, horizonte + 1):
        acum += beneficio_neto_anual
        serie_anual.append(
            {"year": year, "flujo_anual": _round2(beneficio_neto_anual), "caja_acumulada": _round2(acum)}
        )

    ha = max(0.0, inp.hectareas_afectadas)
    if beneficio_neto_anual <= 0 or van < 0:
        veredicto: Literal["muy_rentable", "rentable", "arriesgado", "no_rentable"] = "no_rentable"
        headline = "Con estas cifras no compensa la obra de riego"
    elif payback_anos is not None and payback_anos <= 5.0:
        veredicto = "muy_rentable"
        headline = f"Muy buena inversión: se paga sola en {payback_anos:.1f} años"
    elif payback_anos is not None and payback_anos <= min(9.0, horizonte * 0.7):
        veredicto = "rentable"
        headline = f"Compensa: recuperas lo gastado en {payback_anos:.1f} años"
    else:
        veredicto = "arriesgado"
        headline = "Retorno lento: vigila la subvención y el agua"

    savings_tot = float((profile or {}).get("savings_eur", 28700.0) or 28700.0)
    free_hours = float((profile or {}).get("free_hours_per_month", 60.0) or 60.0)
    peak_month = str((profile or {}).get("peak_month", "Septiembre") or "Septiembre")
    colchon_mal_ano = max(0.0, savings_tot - inversion_neta - (inp.aumento_cosecha_anual_eur * 0.4))

    five_questions = [
        {
            "key": "sale_a_cuenta",
            "question": "¿Sale a cuenta?",
            "status": "si" if veredicto in ("muy_rentable", "rentable") else "justo" if veredicto == "arriesgado" else "no",
            "badge": "Sí" if veredicto in ("muy_rentable", "rentable") else "Justo" if veredicto == "arriesgado" else "No",
            "detail": (
                f"Recuperas {_fmt_eur(inversion_neta)} en {payback_anos:.1f} años (+{_fmt_eur(beneficio_neto_anual)}/año)"
                if payback_anos
                else "No llega a pagarse con el ahorro y cosecha estimados"
            ),
        },
        {
            "key": "lo_puedo_pagar",
            "question": "¿Lo puedo pagar?",
            "status": "si" if savings_tot >= inversion_neta + 3000 else "justo",
            "badge": "Sí" if savings_tot >= inversion_neta + 3000 else "Con financiación",
            "detail": f"Pones {_fmt_eur(inversion_neta)} netos (ojo: suele haber que adelantar la subvención de {_fmt_eur(importe_subvencion)})",
        },
        {
            "key": "aguanto_mal_ano",
            "question": "¿Aguanto un mal año?",
            "status": "si" if colchon_mal_ano >= 4000 else "justo",
            "badge": "Sí" if colchon_mal_ano >= 4000 else "Justo",
            "detail": f"Con restricciones de agua o mala cosecha te quedarían unos {_fmt_eur(colchon_mal_ano)} de colchón",
        },
        {
            "key": "tengo_horas",
            "question": "¿Tengo horas?",
            "status": "si",
            "badge": "Sí",
            "detail": f"El riego automatizado te ahorra desplazamientos en verano y no carga {peak_month.lower()}",
        },
        {
            "key": "hay_algo_mejor",
            "question": "¿Hay algo mejor?",
            "status": "puede",
            "badge": "Puede",
            "detail": "Hacerlo en 2 fases empezando solo por la mejor parcela para no adelantar todo el dinero",
        },
    ]

    three_options = [
        {
            "id": "seguir_igual",
            "title": "Seguir como ahora",
            "badge": None,
            "money_label": f"Ahorro/mejora en {horizonte} años",
            "money_value": 0.0,
            "hours_label": "Horas de riego / mes verano",
            "hours_value": 28.0,
            "hours_limit": _round2(free_hours),
            "hours_over": False,
            "note": "No adelantas dinero, pero mantienes el gasto actual de agua/luz.",
        },
        {
            "id": "por_fases",
            "title": "Modernizar solo la mitad primero",
            "badge": "Se puede probar",
            "money_label": "Inversión neta fase 1",
            "money_value": _round2(inversion_neta * 0.5),
            "hours_label": "Horas de riego / mes verano",
            "hours_value": 16.0,
            "hours_limit": _round2(free_hours),
            "hours_over": False,
            "note": "Reduces a la mitad el riesgo de adelantar la subvención y compruebas el aumento de cosecha.",
        },
        {
            "id": "obra_completa",
            "title": "Instalación completa",
            "badge": "Recomendable" if veredicto in ("muy_rentable", "rentable") else "Revisar",
            "money_label": "Inversión neta total",
            "money_value": _round2(inversion_neta),
            "hours_label": "Horas de riego / mes verano",
            "hours_value": 8.0,
            "hours_limit": _round2(free_hours),
            "hours_over": False,
            "note": f"Genera {_fmt_eur(beneficio_neto_anual)}/año extra (ganancia acumulada: {_fmt_eur(acum)}).",
        },
    ]

    unchecked_assumptions = [
        "Que se apruebe el porcentaje de subvención esperado y el plazo real de cobro",
        "Que la concesión de agua esté garantizada en años secos",
        "Que el aumento de cosecha se venda al precio estimado",
    ]

    summary_sheet = {
        "question_title": f"¿Compensa invertir {_fmt_eur(inp.coste_instalacion)} en riego para {ha:g} ha?",
        "lead": f"{headline}. De tu bolsillo salen {_fmt_eur(inversion_neta)} netos y ganas {_fmt_eur(beneficio_neto_anual)} extra al año.",
        "money_rows": [
            {"label": "Coste total de la obra", "value": _fmt_eur(inp.coste_instalacion), "highlight": False},
            {"label": f"Subvención esperada ({subv_pct:g} %)", "value": "-" + _fmt_eur(importe_subvencion), "highlight": False},
            {"label": "Inversión neta de tu bolsillo", "value": _fmt_eur(inversion_neta), "highlight": False},
            {"label": "Ahorro en agua y luz al año", "value": _fmt_eur(inp.ahorro_anual_agua_luz), "highlight": False},
            {"label": "Aumento de cosecha al año", "value": _fmt_eur(inp.aumento_cosecha_anual_eur), "highlight": False},
            {
                "label": "Dinero extra limpio al año",
                "value": ("+" if beneficio_neto_anual >= 0 else "") + _fmt_eur(beneficio_neto_anual),
                "highlight": True,
                "negative": beneficio_neto_anual < 0,
            },
        ],
        "monthly_hours": _build_monthly_hours_list(profile),
        "unchecked_assumptions": unchecked_assumptions,
    }

    return {
        "simulator": "irrigation_investment",
        "veredicto_numerico": veredicto,
        "headline": headline,
        "subtitle": f"Mejora de riego en {ha:g} ha (subvención {subv_pct:g}%)",
        "kpis": {
            "coste_instalacion": _round2(inp.coste_instalacion),
            "importe_subvencion": _round2(importe_subvencion),
            "inversion_neta": _round2(inversion_neta),
            "inversion_neta_por_ha": _round2(inversion_neta / ha) if ha > 0 else 0.0,
            "beneficio_bruto_anual": _round2(beneficio_bruto_anual),
            "beneficio_neto_anual": _round2(beneficio_neto_anual),
            "beneficio_neto_por_ha": _round2(beneficio_neto_anual / ha) if ha > 0 else 0.0,
            "payback_anos": payback_anos,
            "van": van,
            "tir_pct": tir_pct,
            "dinero_extra_total": _round2(acum),
            "horizonte_anos": horizonte,
        },
        "five_questions": five_questions,
        "three_options": three_options,
        "sensitivity_note": (
            "Si la subvención no saliera adelante, tendrías que asumir el 100% de la obra "
            f"({_fmt_eur(inp.coste_instalacion)}) y los años para recuperar el dinero aumentarían mucho."
        ),
        "unchecked_assumptions": unchecked_assumptions,
        "summary_sheet": summary_sheet,
        "serie_anual": serie_anual,
    }


# ==============================================================================
# 5. SIMULADOR 4: CAMBIO DE CULTIVO / AMPLIACIÓN DE SUPERFICIE
# ==============================================================================


@dataclass
class CropChangeSimulationInput:
    modo: Literal["cambio_cultivo", "ampliacion"]
    nombre_cultivo_actual: str
    hectareas_actuales: float
    ingreso_actual_por_ha: float
    coste_actual_por_ha: float
    nombre_cultivo_nuevo: str
    hectareas_objetivo: float
    ingreso_nuevo_por_ha: float
    coste_nuevo_por_ha: float
    coste_implantacion_por_ha: float = 0.0
    anos_sin_produccion: int = 0
    horizonte_anos: int = 10
    tasa_descuento_pct: float = 4.0


def simulate_crop_change_or_expansion(
    inp: CropChangeSimulationInput,
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    horizonte = max(1, int(inp.horizonte_anos))
    anos_espera = max(0, min(horizonte - 1, int(inp.anos_sin_produccion)))

    margen_actual_ha = inp.ingreso_actual_por_ha - inp.coste_actual_por_ha
    margen_nuevo_ha = inp.ingreso_nuevo_por_ha - inp.coste_nuevo_por_ha
    dinero_actual_anual = inp.hectareas_actuales * margen_actual_ha

    if inp.modo == "cambio_cultivo":
        ha_transformadas = min(inp.hectareas_actuales, max(0.0, inp.hectareas_objetivo))
        ha_mantenidas = max(0.0, inp.hectareas_actuales - ha_transformadas)
        superficie_final_ha = inp.hectareas_actuales
    else:
        ha_transformadas = max(0.0, inp.hectareas_objetivo)
        ha_mantenidas = inp.hectareas_actuales
        superficie_final_ha = inp.hectareas_actuales + ha_transformadas

    inversion_inicial = ha_transformadas * max(0.0, inp.coste_implantacion_por_ha)
    dinero_nuevo_anual_pleno = (ha_mantenidas * margen_actual_ha) + (
        ha_transformadas * margen_nuevo_ha
    )
    diferencia_anual_pleno = dinero_nuevo_anual_pleno - dinero_actual_anual

    cashflows_incrementales: list[float] = [-inversion_inicial]
    serie_anual: list[dict[str, Any]] = [
        {
            "year": 0,
            "escenario_actual_acumulado": 0.0,
            "escenario_nuevo_acumulado": _round2(-inversion_inicial),
            "diferencia_anual": _round2(-inversion_inicial),
            "diferencia_acumulada": _round2(-inversion_inicial),
        }
    ]
    acum_actual = 0.0
    acum_nuevo = -inversion_inicial
    coste_mantenimiento_espera_ha = inp.coste_nuevo_por_ha * 0.55

    for year in range(1, horizonte + 1):
        acum_actual += dinero_actual_anual
        if year <= anos_espera:
            dinero_ano_nuevo = (ha_mantenidas * margen_actual_ha) - (
                ha_transformadas * coste_mantenimiento_espera_ha
            )
        else:
            dinero_ano_nuevo = dinero_nuevo_anual_pleno
        acum_nuevo += dinero_ano_nuevo
        diff_ano = dinero_ano_nuevo - dinero_actual_anual
        cashflows_incrementales.append(diff_ano)
        serie_anual.append(
            {
                "year": year,
                "escenario_actual_acumulado": _round2(acum_actual),
                "escenario_nuevo_acumulado": _round2(acum_nuevo),
                "diferencia_anual": _round2(diff_ano),
                "diferencia_acumulada": _round2(acum_nuevo - acum_actual),
            }
        )

    van = _safe_npv(inp.tasa_descuento_pct, cashflows_incrementales)
    tir_pct = _safe_irr_pct(cashflows_incrementales)
    payback_anos = _compute_interpolated_payback(cashflows_incrementales)
    diferencia_acumulada_final = acum_nuevo - acum_actual

    if diferencia_anual_pleno > 0 and van > 0:
        veredicto: Literal["favorable", "cautela", "desfavorable"] = (
            "favorable"
            if (payback_anos is not None and payback_anos <= horizonte * 0.65)
            else "cautela"
        )
        headline = (
            "Mejora lo que te queda limpio a medio plazo"
            if veredicto == "favorable"
            else "Ganas más al final, pero vigila los años de espera"
        )
    elif diferencia_anual_pleno > 0 and van <= 0:
        veredicto = "cautela"
        headline = "Muy justo por la inversión y los años sin cosecha"
    else:
        veredicto = "desfavorable"
        headline = "Con estas cifras el cambio no compensa"

    savings_tot = float((profile or {}).get("savings_eur", 28700.0) or 28700.0)
    free_hours = float((profile or {}).get("free_hours_per_month", 60.0) or 60.0)
    peak_month = str((profile or {}).get("peak_month", "Septiembre") or "Septiembre")
    colchon_espera = max(0.0, savings_tot - inversion_inicial - (anos_espera * ha_transformadas * coste_mantenimiento_espera_ha))

    five_questions = [
        {
            "key": "sale_a_cuenta",
            "question": "¿Sale a cuenta?",
            "status": "si" if veredicto == "favorable" else "justo" if veredicto == "cautela" else "no",
            "badge": "Sí" if veredicto == "favorable" else "Con cautela" if veredicto == "cautela" else "No",
            "detail": (
                f"A pleno rendimiento suma {_fmt_eur(diferencia_anual_pleno)}/año (empata en año {payback_anos:.1f})"
                if payback_anos
                else "No llega a superar a seguir igual en este plazo"
            ),
        },
        {
            "key": "lo_puedo_pagar",
            "question": "¿Lo puedo pagar?",
            "status": "si" if savings_tot >= inversion_inicial + 3000 else "justo" if savings_tot >= inversion_inicial else "no",
            "badge": "Sí" if savings_tot >= inversion_inicial + 3000 else "Justo" if savings_tot >= inversion_inicial else "No",
            "detail": f"Pide {_fmt_eur(inversion_inicial)} al principio y {anos_espera} año(s) de mantenimiento sin cosecha",
        },
        {
            "key": "aguanto_mal_ano",
            "question": "¿Aguanto un mal año?",
            "status": "si" if colchon_espera >= 5000 else "justo" if colchon_espera >= 1000 else "no",
            "badge": "Sí" if colchon_espera >= 5000 else "Justo" if colchon_espera >= 1000 else "No",
            "detail": f"Durante los {anos_espera} año(s) de espera tu colchón bajaría a unos {_fmt_eur(colchon_espera)}",
        },
        {
            "key": "tengo_horas",
            "question": "¿Tengo horas?",
            "status": "si" if inp.modo == "cambio_cultivo" else "justo",
            "badge": "Sí" if inp.modo == "cambio_cultivo" else "Vigilar",
            "detail": (
                f"Mantienes las mismas {superficie_final_ha:g} ha cambiando de cultivo"
                if inp.modo == "cambio_cultivo"
                else f"Pasas de {inp.hectareas_actuales:g} a {superficie_final_ha:g} ha: revisa tus {int(free_hours)} h libres en {peak_month.lower()}"
            ),
        },
        {
            "key": "hay_algo_mejor",
            "question": "¿Hay algo mejor?",
            "status": "puede",
            "badge": "Puede",
            "detail": f"Probar primero en {max(1.0, round(ha_transformadas / 2, 1)):g} ha antes de transformar toda la superficie",
        },
    ]

    three_options = [
        {
            "id": "seguir_igual",
            "title": f"Seguir con {inp.nombre_cultivo_actual}",
            "badge": None,
            "money_label": f"Limpio acumulado {horizonte} años",
            "money_value": _round2(acum_actual),
            "hours_label": "Superficie a llevar",
            "hours_value": _round2(inp.hectareas_actuales),
            "hours_limit": _round2(superficie_final_ha),
            "hours_over": False,
            "note": f"Sin inversión inicial; deja {_fmt_eur(dinero_actual_anual)}/año conocidos.",
        },
        {
            "id": "mitad_superficie",
            "title": "Hacer solo la mitad primero",
            "badge": "Se puede probar",
            "money_label": "Inversión inicial fase 1",
            "money_value": _round2(inversion_inicial * 0.5),
            "hours_label": "Hectáreas nuevas",
            "hours_value": _round2(ha_transformadas * 0.5),
            "hours_limit": _round2(ha_transformadas),
            "hours_over": False,
            "note": "Mantienes ingresos en la otra mitad durante los años sin producción.",
        },
        {
            "id": "cambio_completo",
            "title": f"Pasar {ha_transformadas:g} ha a {inp.nombre_cultivo_nuevo}",
            "badge": "Favorable" if veredicto == "favorable" else "Con cautela",
            "money_label": f"Limpio acumulado {horizonte} años",
            "money_value": _round2(acum_nuevo),
            "hours_label": "Superficie total",
            "hours_value": _round2(superficie_final_ha),
            "hours_limit": _round2(max(superficie_final_ha, inp.hectareas_actuales)),
            "hours_over": False,
            "note": f"Inversión inicial de {_fmt_eur(inversion_inicial)} y {anos_espera} año(s) hasta plena cosecha.",
        },
    ]

    unchecked_assumptions = [
        f"Que el precio en origen de {inp.nombre_cultivo_nuevo} se mantenga en {_fmt_eur(inp.ingreso_nuevo_por_ha)}/ha",
        "Que el suelo y el agua de la parcela encajen bien con el nuevo cultivo",
        "Costes de arranque o permisos de replantación si aplican en tu comunidad",
    ]

    summary_sheet = {
        "question_title": (
            f"¿Compensa cambiar {ha_transformadas:g} ha de {inp.nombre_cultivo_actual} a {inp.nombre_cultivo_nuevo}?"
            if inp.modo == "cambio_cultivo"
            else f"¿Compensa ampliar {ha_transformadas:g} ha de {inp.nombre_cultivo_nuevo}?"
        ),
        "lead": f"{headline}. A pleno rendimiento supone {_fmt_eur(diferencia_anual_pleno)}/año de diferencia frente a seguir igual.",
        "money_rows": [
            {"label": "Inversión inicial", "value": _fmt_eur(inversion_inicial), "highlight": False},
            {"label": "Años sin cosecha plena", "value": f"{anos_espera} años", "highlight": False},
            {"label": "Limpio por hectárea actual", "value": f"{_fmt_eur(margen_actual_ha)}/ha", "highlight": False},
            {"label": "Limpio por hectárea nuevo", "value": f"{_fmt_eur(margen_nuevo_ha)}/ha", "highlight": False},
            {
                "label": "Diferencia al año a pleno rendimiento",
                "value": ("+" if diferencia_anual_pleno >= 0 else "") + _fmt_eur(diferencia_anual_pleno),
                "highlight": True,
                "negative": diferencia_anual_pleno < 0,
            },
        ],
        "monthly_hours": _build_monthly_hours_list(profile),
        "unchecked_assumptions": unchecked_assumptions,
    }

    return {
        "simulator": "crop_change_or_expansion",
        "modo": inp.modo,
        "veredicto_numerico": veredicto,
        "headline": headline,
        "subtitle": f"{inp.nombre_cultivo_actual} → {inp.nombre_cultivo_nuevo} ({ha_transformadas:g} ha)",
        "kpis": {
            "cultivo_actual": inp.nombre_cultivo_actual,
            "cultivo_nuevo": inp.nombre_cultivo_nuevo,
            "hectareas_actuales": _round2(inp.hectareas_actuales),
            "hectareas_afectadas": _round2(ha_transformadas),
            "superficie_final_ha": _round2(superficie_final_ha),
            "margen_actual_por_ha": _round2(margen_actual_ha),
            "margen_nuevo_por_ha": _round2(margen_nuevo_ha),
            "diferencia_margen_por_ha": _round2(margen_nuevo_ha - margen_actual_ha),
            "dinero_limpio_actual_anual": _round2(dinero_actual_anual),
            "dinero_limpio_nuevo_anual": _round2(dinero_nuevo_anual_pleno),
            "diferencia_anual_en_pleno": _round2(diferencia_anual_pleno),
            "inversion_inicial": _round2(inversion_inicial),
            "anos_sin_produccion": anos_espera,
            "payback_anos": payback_anos,
            "van": van,
            "tir_pct": tir_pct,
            "diferencia_total_horizonte": _round2(diferencia_acumulada_final),
            "horizonte_anos": horizonte,
        },
        "five_questions": five_questions,
        "three_options": three_options,
        "sensitivity_note": (
            f"Si el nuevo cultivo tarda 1 año más en entrar en producción o el precio cae un 20%, "
            f"los ahorros durante la espera serán el punto más delicado."
        ),
        "unchecked_assumptions": unchecked_assumptions,
        "summary_sheet": summary_sheet,
        "serie_anual": serie_anual,
    }
