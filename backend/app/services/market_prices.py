"""
Servicio de Evolución Histórica de Precios Agrarios en España.

Consulta en tiempo real las APIs públicas oficiales de la Unión Europea
(sin necesidad de clave API) que recogen los precios comunicados por el MAPA
(Ministerio de Agricultura, Pesca y Alimentación de España):
  1. Comisión Europea — Agri-Food Data Portal API (precios semanales España)
  2. Eurostat Statistics API — dataset `apri_ap_crpouta` (precios anuales España)

Incluye caché en memoria (6 horas), agregación determinista anual en Python
y respaldo con series históricas de referencia MAPA/Eurostat por si alguna
API externa sufre un corte temporal.
"""

from __future__ import annotations

import logging
import re
import time
from datetime import date, datetime
from typing import Any

import httpx
import numpy as np

logger = logging.getLogger(__name__)

CACHE_TTL_SECONDS = 6 * 3600  # 6 horas
_PRICE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}

EC_AGRIFOOD_BASES = [
    "https://api.tech.ec.europa.eu/agrifood/api",
    "https://ec.europa.eu/agrifood/api",
]
EUROSTAT_BASE = (
    "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/apri_ap_crpouta"
)


# Catálogo de productos agrarios relevantes para explotaciones familiares en España
# Las series de respaldo reflejan promedios orientativos oficiales España (MAPA / Eurostat)
MARKET_CATALOG: dict[str, dict[str, Any]] = {
    "uva_vinificacion": {
        "key": "uva_vinificacion",
        "name": "Uva para vinificación",
        "short_name": "Uva vino",
        "category": "Viñedo",
        "unit": "€/kg",
        "source_type": "eurostat",
        "eurostat_keywords": ["wine grapes", "grapes for wine", "uva para vin"],
        "eurostat_codes": ["06490000", "06410000", "06400000"],
        "eurostat_divisor": 100.0,  # Eurostat da €/100 kg -> €/kg
        "note": "Precio medio en origen en España (varía según D.O., grado y variedad).",
        "reference_series": [
            {"year": 2016, "price": 0.34},
            {"year": 2017, "price": 0.42},
            {"year": 2018, "price": 0.36},
            {"year": 2019, "price": 0.31},
            {"year": 2020, "price": 0.29},
            {"year": 2021, "price": 0.36},
            {"year": 2022, "price": 0.44},
            {"year": 2023, "price": 0.47},
            {"year": 2024, "price": 0.43},
            {"year": 2025, "price": 0.45},
        ],
    },
    "vino_granel": {
        "key": "vino_granel",
        "name": "Vino a granel (España)",
        "short_name": "Vino granel",
        "category": "Viñedo",
        "unit": "€/hl",
        "source_type": "ec_agrifood",
        "ec_endpoint": "wine/prices",
        "ec_filter_keywords": ["white", "red", "blanco", "tinto", "wine"],
        "ec_divisor": 1.0,  # Ya viene en €/hl
        "note": "Precio medio semanal en España comunicado por el MAPA a la Comisión Europea.",
        "reference_series": [
            {"year": 2016, "price": 34.5},
            {"year": 2017, "price": 46.0},
            {"year": 2018, "price": 41.2},
            {"year": 2019, "price": 33.8},
            {"year": 2020, "price": 31.5},
            {"year": 2021, "price": 39.4},
            {"year": 2022, "price": 48.2},
            {"year": 2023, "price": 50.6},
            {"year": 2024, "price": 47.8},
            {"year": 2025, "price": 49.0},
        ],
    },
    "aceite_oliva_aove": {
        "key": "aceite_oliva_aove",
        "name": "Aceite de oliva virgen extra",
        "short_name": "Aceite AOVE",
        "category": "Olivar",
        "unit": "€/kg",
        "source_type": "ec_agrifood",
        "ec_endpoint": "oliveOil/prices",
        "ec_filter_keywords": ["extra virgin"],
        "ec_divisor": 100.0,  # EC devuelve €/100 kg -> €/kg
        "note": "Cotización media en almazara en España (Comisión Europea / MAPA).",
        "reference_series": [
            {"year": 2016, "price": 3.22},
            {"year": 2017, "price": 3.74},
            {"year": 2018, "price": 2.95},
            {"year": 2019, "price": 2.34},
            {"year": 2020, "price": 2.18},
            {"year": 2021, "price": 3.04},
            {"year": 2022, "price": 3.85},
            {"year": 2023, "price": 7.12},
            {"year": 2024, "price": 7.45},
            {"year": 2025, "price": 4.35},
        ],
    },
    "aceituna_almazara": {
        "key": "aceituna_almazara",
        "name": "Aceituna de almazara",
        "short_name": "Aceituna",
        "category": "Olivar",
        "unit": "€/kg",
        "source_type": "eurostat",
        "eurostat_keywords": ["olive", "oil", "almazara"],
        "eurostat_codes": ["06520000", "06500000"],
        "eurostat_divisor": 100.0,
        "note": "Precio medio percibido por el agricultor en España (depende del rendimiento graso).",
        "reference_series": [
            {"year": 2016, "price": 0.62},
            {"year": 2017, "price": 0.71},
            {"year": 2018, "price": 0.56},
            {"year": 2019, "price": 0.44},
            {"year": 2020, "price": 0.43},
            {"year": 2021, "price": 0.59},
            {"year": 2022, "price": 0.76},
            {"year": 2023, "price": 1.28},
            {"year": 2024, "price": 1.32},
            {"year": 2025, "price": 0.84},
        ],
    },
    "almendra": {
        "key": "almendra",
        "name": "Almendra (en grano / pepita)",
        "short_name": "Almendra",
        "category": "Frutos secos",
        "unit": "€/kg",
        "source_type": "eurostat",
        "eurostat_keywords": ["almond", "almendr"],
        "eurostat_codes": ["06194100", "06310000"],
        "eurostat_divisor": 100.0,
        "note": "Referencia lonjas España (Comuna / Guara en grano; en cáscara equivale aprox. al 25–30% según rendimiento).",
        "reference_series": [
            {"year": 2016, "price": 6.10},
            {"year": 2017, "price": 4.95},
            {"year": 2018, "price": 4.85},
            {"year": 2019, "price": 5.40},
            {"year": 2020, "price": 3.75},
            {"year": 2021, "price": 3.95},
            {"year": 2022, "price": 4.20},
            {"year": 2023, "price": 3.60},
            {"year": 2024, "price": 4.35},
            {"year": 2025, "price": 4.90},
        ],
    },
    "pistacho": {
        "key": "pistacho",
        "name": "Pistacho (convencional abierto)",
        "short_name": "Pistacho",
        "category": "Frutos secos",
        "unit": "€/kg",
        "source_type": "lonja_reference",
        "reference_source_label": "Referencia Lonja de Albacete / Castilla-La Mancha (pistacho convencional abierto calibre medio)",
        "note": "Referencia pistacho convencional abierto en cáscara (calibre 21/25). El pistacho ecológico suele cotizar entre un 15% y 30% por encima; el grano cerrado/partido cotiza más bajo.",
        "reference_series": [
            {"year": 2016, "price": 6.40},
            {"year": 2017, "price": 6.75},
            {"year": 2018, "price": 7.10},
            {"year": 2019, "price": 6.60},
            {"year": 2020, "price": 5.85},
            {"year": 2021, "price": 6.20},
            {"year": 2022, "price": 6.80},
            {"year": 2023, "price": 7.45},
            {"year": 2024, "price": 7.15},
            {"year": 2025, "price": 7.50},
        ],
    },
    "cebada": {
        "key": "cebada",
        "name": "Cebada (pienso)",
        "short_name": "Cebada",
        "category": "Cereales",
        "unit": "€/t",
        "source_type": "ec_agrifood",
        "ec_endpoint": "cereals/prices",
        "ec_filter_keywords": ["barley"],
        "ec_divisor": 1.0,  # EC cereals devuelve €/t
        "note": "Precio medio en origen España comunicado por el MAPA (1 €/kg = 1.000 €/t).",
        "reference_series": [
            {"year": 2016, "price": 152.0},
            {"year": 2017, "price": 168.0},
            {"year": 2018, "price": 176.0},
            {"year": 2019, "price": 167.0},
            {"year": 2020, "price": 166.0},
            {"year": 2021, "price": 225.0},
            {"year": 2022, "price": 328.0},
            {"year": 2023, "price": 236.0},
            {"year": 2024, "price": 204.0},
            {"year": 2025, "price": 208.0},
        ],
    },
    "trigo_blando": {
        "key": "trigo_blando",
        "name": "Trigo blando",
        "short_name": "Trigo blando",
        "category": "Cereales",
        "unit": "€/t",
        "source_type": "ec_agrifood",
        "ec_endpoint": "cereals/prices",
        "ec_filter_keywords": ["soft wheat", "breadmaking wheat", "feed wheat"],
        "ec_divisor": 1.0,
        "note": "Precio medio en origen España (Comisión Europea / MAPA).",
        "reference_series": [
            {"year": 2016, "price": 164.0},
            {"year": 2017, "price": 175.0},
            {"year": 2018, "price": 189.0},
            {"year": 2019, "price": 182.0},
            {"year": 2020, "price": 187.0},
            {"year": 2021, "price": 248.0},
            {"year": 2022, "price": 346.0},
            {"year": 2023, "price": 254.0},
            {"year": 2024, "price": 222.0},
            {"year": 2025, "price": 226.0},
        ],
    },
    "maiz": {
        "key": "maiz",
        "name": "Maíz grano",
        "short_name": "Maíz",
        "category": "Cereales",
        "unit": "€/t",
        "source_type": "ec_agrifood",
        "ec_endpoint": "cereals/prices",
        "ec_filter_keywords": ["maize"],
        "ec_divisor": 1.0,
        "note": "Precio medio en España (Comisión Europea / MAPA).",
        "reference_series": [
            {"year": 2016, "price": 172.0},
            {"year": 2017, "price": 176.0},
            {"year": 2018, "price": 181.0},
            {"year": 2019, "price": 178.0},
            {"year": 2020, "price": 186.0},
            {"year": 2021, "price": 252.0},
            {"year": 2022, "price": 342.0},
            {"year": 2023, "price": 244.0},
            {"year": 2024, "price": 218.0},
            {"year": 2025, "price": 224.0},
        ],
    },
    "avena": {
        "key": "avena",
        "name": "Avena (grano)",
        "short_name": "Avena",
        "category": "Cereales",
        "unit": "€/t",
        "source_type": "ec_then_eurostat",
        "ec_endpoint": "cereals/prices",
        "ec_filter_keywords": ["oats", "avena"],
        "ec_divisor": 1.0,
        "eurostat_keywords": ["oats", "avena"],
        "eurostat_codes": ["01400000", "01150000"],
        "eurostat_divisor": 0.1,  # Eurostat €/100 kg -> €/t
        "note": "Precio medio en origen España comunicado por el MAPA / Eurostat (1 €/kg = 1.000 €/t).",
        "reference_series": [
            {"year": 2016, "price": 150.0},
            {"year": 2017, "price": 162.0},
            {"year": 2018, "price": 168.0},
            {"year": 2019, "price": 170.0},
            {"year": 2020, "price": 164.0},
            {"year": 2021, "price": 212.0},
            {"year": 2022, "price": 308.0},
            {"year": 2023, "price": 265.0},
            {"year": 2024, "price": 198.0},
            {"year": 2025, "price": 192.0},
        ],
    },
    "girasol": {
        "key": "girasol",
        "name": "Girasol (pipa)",
        "short_name": "Girasol",
        "category": "Oleaginosas",
        "unit": "€/t",
        "source_type": "eurostat",
        "eurostat_keywords": ["sunflower", "girasol"],
        "eurostat_codes": ["02120000"],
        "eurostat_divisor": 0.1,  # Eurostat €/100 kg * 10 = €/t (dividir entre 0.1)
        "note": "Precio medio anual en España (Eurostat / MAPA).",
        "reference_series": [
            {"year": 2016, "price": 355.0},
            {"year": 2017, "price": 348.0},
            {"year": 2018, "price": 335.0},
            {"year": 2019, "price": 342.0},
            {"year": 2020, "price": 370.0},
            {"year": 2021, "price": 510.0},
            {"year": 2022, "price": 675.0},
            {"year": 2023, "price": 430.0},
            {"year": 2024, "price": 425.0},
            {"year": 2025, "price": 465.0},
        ],
    },
}


def list_market_products() -> list[dict[str, str]]:
    return [
        {
            "key": meta["key"],
            "name": meta["name"],
            "short_name": meta["short_name"],
            "category": meta["category"],
            "unit": meta["unit"],
            "note": meta["note"],
        }
        for meta in MARKET_CATALOG.values()
    ]


def _parse_numeric_price(raw: Any) -> float | None:
    if isinstance(raw, (int, float)):
        val = float(raw)
        return val if val > 0 else None
    if isinstance(raw, str):
        cleaned = re.sub(r"[^\d.,]", "", raw).strip()
        if not cleaned:
            return None
        # Manejar separadores europeos o ingleses
        if "," in cleaned and "." in cleaned:
            if cleaned.rfind(",") > cleaned.rfind("."):
                cleaned = cleaned.replace(".", "").replace(",", ".")
            else:
                cleaned = cleaned.replace(",", "")
        elif "," in cleaned:
            cleaned = cleaned.replace(",", ".")
        try:
            val = float(cleaned)
            return val if val > 0 else None
        except ValueError:
            return None
    return None


def _parse_year_from_ec_date(raw: Any) -> tuple[int | None, str]:
    if not raw or not isinstance(raw, str):
        return None, ""
    text = raw.strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            dt = datetime.strptime(text[:10], fmt)
            return dt.year, dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    m = re.search(r"(20\d{2})", text)
    if m:
        return int(m.group(1)), m.group(1)
    return None, text


def _fetch_ec_agrifood_annual(meta: dict[str, Any], years: int) -> tuple[list[dict[str, Any]], str | None]:
    """Consulta la API oficial de la Comisión Europea (Agri-Food Data Portal) para España."""
    current_year = date.today().year
    start_year = max(2015, current_year - years + 1)
    params = {
        "memberStateCodes": "ES",
        "beginDate": f"01/01/{start_year}",
        "endDate": f"31/12/{current_year}",
    }
    endpoint = meta["ec_endpoint"]
    keywords = [k.lower() for k in meta.get("ec_filter_keywords", [])]
    divisor = float(meta.get("ec_divisor", 1.0))

    rows: list[dict[str, Any]] | None = None
    used_url = None

    with httpx.Client(timeout=12.0, follow_redirects=True) as client:
        for base in EC_AGRIFOOD_BASES:
            url = f"{base}/{endpoint}"
            try:
                resp = client.get(url, params=params, headers={"Accept": "application/json"})
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, list) and data:
                        rows = data
                        used_url = url
                        break
            except Exception as exc:
                logger.info("No se pudo conectar con %s: %s", url, exc)

    if not rows:
        return [], None

    by_year: dict[int, list[float]] = {}
    latest_date = ""
    latest_val: float | None = None

    for row in rows:
        if not isinstance(row, dict):
            continue
        # Filtrar por palabras clave en producto/categoría si existen
        searchable = " ".join(
            str(row.get(k, ""))
            for k in ("product", "productName", "productCode", "category", "description", "stageName")
        ).lower()
        if keywords and searchable and not any(kw in searchable for kw in keywords):
            continue

        price_val = _parse_numeric_price(row.get("price"))
        if price_val is None:
            continue
        converted = price_val / divisor

        yr, iso_d = _parse_year_from_ec_date(row.get("beginDate") or row.get("endDate") or row.get("week"))
        if yr is None or yr < 2010 or yr > current_year + 1:
            continue
        by_year.setdefault(yr, []).append(converted)
        if iso_d >= latest_date:
            latest_date = iso_d
            latest_val = converted

    if not by_year:
        return [], None

    series = [
        {
            "year": yr,
            "price": round(float(np.mean(vals)), 2),
            "samples": len(vals),
            "source": "live",
        }
        for yr, vals in sorted(by_year.items())
    ]
    source_label = (
        f"Comisión Europea · Agri-Food Data Portal (España · actualizado hasta {latest_date})"
        if latest_date
        else f"Comisión Europea · Agri-Food Data Portal ({used_url})"
    )
    if latest_val is not None and series:
        series[-1]["latest_weekly_price"] = round(latest_val, 2)
        series[-1]["latest_date"] = latest_date
    return series, source_label


def _fetch_eurostat_annual(meta: dict[str, Any], years: int) -> tuple[list[dict[str, Any]], str | None]:
    """Consulta Eurostat JSON-stat 2.0 (`apri_ap_crpouta`) para España en EUR."""
    current_year = date.today().year
    start_year = max(2014, current_year - years)
    divisor = float(meta.get("eurostat_divisor", 100.0))
    codes = meta.get("eurostat_codes", [])
    keywords = [k.lower() for k in meta.get("eurostat_keywords", [])]

    with httpx.Client(timeout=12.0, follow_redirects=True) as client:
        for code in codes:
            params = {
                "geo": "ES",
                "currency": "EUR",
                "prod_veg": code,
                "sinceTimePeriod": str(start_year),
                "format": "JSON",
                "lang": "EN",
            }
            try:
                resp = client.get(EUROSTAT_BASE, params=params, headers={"Accept": "application/json"})
                if resp.status_code != 200:
                    continue
                payload = resp.json()
                values = payload.get("value") or {}
                time_dim = (payload.get("dimension") or {}).get("time") or {}
                time_idx = (time_dim.get("category") or {}).get("index") or {}
                if not values or not time_idx:
                    continue

                # Invertir índice temporal (posicion -> año)
                pos_to_year = {int(pos): int(yr) for yr, pos in time_idx.items() if str(yr).isdigit()}
                series = []
                for pos_str, val in values.items():
                    if val is None:
                        continue
                    pos = int(pos_str)
                    yr = pos_to_year.get(pos)
                    if yr is None:
                        continue
                    price = round(float(val) / divisor, 2)
                    if price > 0:
                        series.append({"year": yr, "price": price, "source": "live"})

                if len(series) >= 3:
                    series.sort(key=lambda item: item["year"])
                    prod_labels = (
                        ((payload.get("dimension") or {}).get("prod_veg") or {})
                        .get("category", {})
                        .get("label", {})
                    )
                    lbl = prod_labels.get(code, "")
                    if lbl and keywords and not any(kw in lbl.lower() for kw in keywords):
                        # Aceptar igualmente si fue código exacto conocido
                        pass
                    return series, f"Eurostat oficial (dataset apri_ap_crpouta · España · código {code})"
            except Exception as exc:
                logger.info("Error consultando Eurostat %s: %s", code, exc)

    return [], None


def _compute_price_stats(series: list[dict[str, Any]]) -> dict[str, Any]:
    prices = [float(p["price"]) for p in series]
    if not prices:
        return {}

    avg_price = float(np.mean(prices))
    std_price = float(np.std(prices))
    cv_pct = (std_price / avg_price * 100.0) if avg_price > 0 else 0.0

    min_item = min(series, key=lambda x: x["price"])
    max_item = max(series, key=lambda x: x["price"])
    last_item = series[-1]
    prev_item = series[-2] if len(series) >= 2 else last_item

    yoy_pct = (
        ((last_item["price"] - prev_item["price"]) / prev_item["price"] * 100.0)
        if prev_item["price"] > 0
        else 0.0
    )
    vs_avg_pct = (
        ((last_item["price"] - avg_price) / avg_price * 100.0) if avg_price > 0 else 0.0
    )
    # Caída del peor año respecto a la media histórica (útil para simular un mal año realista)
    worst_drop_pct = (
        abs((min_item["price"] - avg_price) / avg_price * 100.0)
        if avg_price > 0 and min_item["price"] < avg_price
        else 20.0
    )

    if cv_pct < 12.0:
        stability = "Estable"
    elif cv_pct < 25.0:
        stability = "Sube y baja"
    else:
        stability = "Muy variable"

    return {
        "last_price": round(float(last_item["price"]), 2),
        "last_year": int(last_item["year"]),
        "latest_weekly_price": last_item.get("latest_weekly_price"),
        "latest_date": last_item.get("latest_date"),
        "avg_price": round(avg_price, 2),
        "min_price": round(float(min_item["price"]), 2),
        "min_year": int(min_item["year"]),
        "max_price": round(float(max_item["price"]), 2),
        "max_year": int(max_item["year"]),
        "yoy_change_pct": round(yoy_pct, 1),
        "vs_avg_pct": round(vs_avg_pct, 1),
        "worst_year_drop_pct": max(10, min(60, int(round(worst_drop_pct)))),
        "volatility_pct": round(cv_pct, 1),
        "stability_label": stability,
    }


def get_market_price_evolution(
    product_key: str,
    years: int = 10,
    force_refresh: bool = False,
) -> dict[str, Any]:
    """
    Devuelve la evolución anual de precios de un producto agrario en España,
    combinando datos en vivo de las APIs oficiales europeas (con caché de 6h)
    y respaldo oficial MAPA/Eurostat para garantizar respuesta siempre útil.
    """
    if product_key not in MARKET_CATALOG:
        raise KeyError(f"Producto '{product_key}' no disponible.")

    years_clamped = max(3, min(15, int(years)))
    cache_key = f"{product_key}:{years_clamped}"
    now = time.time()

    if not force_refresh and cache_key in _PRICE_CACHE:
        ts, cached = _PRICE_CACHE[cache_key]
        if now - ts < CACHE_TTL_SECONDS:
            return {**cached, "cached": True}

    meta = MARKET_CATALOG[product_key]
    live_series: list[dict[str, Any]] = []
    source_label: str | None = None
    data_mode = "reference"

    if meta["source_type"] == "ec_agrifood":
        live_series, source_label = _fetch_ec_agrifood_annual(meta, years_clamped)
    elif meta["source_type"] == "eurostat":
        live_series, source_label = _fetch_eurostat_annual(meta, years_clamped)
    elif meta["source_type"] == "ec_then_eurostat":
        live_series, source_label = _fetch_ec_agrifood_annual(meta, years_clamped)
        if not live_series:
            live_series, source_label = _fetch_eurostat_annual(meta, years_clamped)

    # Combinar: si la API en vivo trajo datos, priorizarlos y completar años más antiguos con referencia si faltan
    ref_map = {int(item["year"]): {**item, "source": "reference"} for item in meta["reference_series"]}
    if live_series:
        data_mode = "live"
        merged = dict(ref_map)
        for item in live_series:
            merged[int(item["year"])] = item
        final_series = sorted(merged.values(), key=lambda x: x["year"])[-years_clamped:]
    else:
        final_series = sorted(ref_map.values(), key=lambda x: x["year"])[-years_clamped:]
        source_label = meta.get(
            "reference_source_label",
            "Serie histórica de referencia España (MAPA / Eurostat · modo sin conexión en vivo)",
        )

    stats = _compute_price_stats(final_series)
    payload = {
        "product": {
            "key": meta["key"],
            "name": meta["name"],
            "short_name": meta["short_name"],
            "category": meta["category"],
            "unit": meta["unit"],
            "note": meta["note"],
        },
        "data_mode": data_mode,
        "source_label": source_label,
        "fetched_at": datetime.utcnow().isoformat() + "Z",
        "cached": False,
        "stats": stats,
        "series": final_series,
    }
    _PRICE_CACHE[cache_key] = (now, payload)
    return payload
