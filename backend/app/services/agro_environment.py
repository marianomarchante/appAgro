"""
Servicio de Perfil Agroclimático y Edáfico por Parcela (Datos Abiertos de Internet).

Consulta APIs científicas gratuitas y sin clave API para ofrecer al agricultor
los parámetros reales de su parcela listos para ratificar o ajustar:
1. Open-Meteo Historical Archive (5 años reales: 2021–2025):
   - Altitud (m), lluvia anual (mm), lluvia primavera-verano (mm)
   - Temperatura media, mínimas de invierno, máximas de verano
   - Horas de frío acumuladas (< 7,2 °C, clave para pistacho, almendro, olivar y frutales)
   - Días de helada al año y riesgo de helada tardía (abril-mayo)
   - Días de calor extremo (>= 35 °C) y evapotranspiración anual FAO-56 (ET0)
2. ISRIC SoilGrids v2.0 (capa agrícola 0–30 cm a 250 m de resolución):
   - pH del suelo, textura USDA (% arcilla, arena y limo), materia orgánica (%)
   - Drenaje estimado y carácter calizo/neutro/ácido

Todo el procesamiento y las preguntas de validación generadas son 100% deterministas.
Incluye caché en memoria (24 h) y respaldo honesto por zona si alguna API externa tarda.
"""

from __future__ import annotations

import logging
import time
from typing import Any

import httpx

logger = logging.getLogger(__name__)

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
SOILGRIDS_URL = "https://rest.isric.org/soilgrids/v2.0/properties/query"

ENV_CACHE_TTL = 24 * 3600  # 24 horas
_CLIMATE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_SOIL_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}

SOIL_TEXTURE_LABELS: dict[str, str] = {
    "franco": "Franco (equilibrado, ideal para casi todos los cultivos)",
    "franco_arcilloso": "Franco-arcilloso (buena retención de agua y nutrientes)",
    "arcilloso": "Arcilloso (retiene mucha agua, vigilar encharcamientos)",
    "franco_arenoso": "Franco-arenoso (suelto y bien drenado, seca antes)",
    "arenoso": "Arenoso (drenaje muy rápido, necesita más riego/abono)",
    "limoso": "Limoso (fértil, vigilar costra y compactación)",
}


def classify_usda_texture(clay_pct: float, sand_pct: float, silt_pct: float) -> str:
    """Clasifica porcentajes de arcilla, arena y limo en 6 grupos agronómicos claros."""
    if clay_pct >= 38.0:
        return "arcilloso"
    if clay_pct >= 27.0:
        return "franco_arcilloso"
    if sand_pct >= 72.0 and clay_pct < 15.0:
        return "arenoso"
    if sand_pct >= 52.0 and clay_pct < 22.0:
        return "franco_arenoso"
    if silt_pct >= 55.0 and clay_pct < 27.0:
        return "limoso"
    return "franco"


def _classify_climate_zone(
    annual_rain_mm: float,
    mean_temp_c: float,
    frost_days: float,
    elevation_m: float,
) -> str:
    if annual_rain_mm >= 800:
        return "Atlántico / Húmedo"
    if elevation_m >= 950 or frost_days >= 55:
        return "Continental frío / Montaña"
    if annual_rain_mm < 460 and frost_days >= 15:
        return "Continental seco (Meseta / Interior)"
    if mean_temp_c >= 16.5 and frost_days < 12:
        return "Mediterráneo cálido"
    return "Mediterráneo interior"


def _estimate_daily_chilling_hours(tmin: float, tmax: float) -> float:
    """
    Estima horas diarias por debajo de 7,2 °C con modelo triangular diurno
    y penalización por inversión térmica si la máxima supera 19 °C.
    """
    threshold = 7.2
    if tmax <= threshold:
        return 24.0
    if tmin >= threshold:
        return 0.0
    span = max(1.0, tmax - tmin)
    hours = 24.0 * ((threshold - tmin) / span)
    if tmax >= 19.0:
        hours *= 0.65
    return max(0.0, min(24.0, hours))


def fetch_historical_climate(lat: float, lon: float) -> dict[str, Any]:
    """Consulta 5 años reales (2021–2025) en Open-Meteo Archive para esas coordenadas."""
    key = f"{round(lat, 2)}_{round(lon, 2)}"
    now = time.time()
    if key in _CLIMATE_CACHE:
        ts, cached = _CLIMATE_CACHE[key]
        if now - ts < ENV_CACHE_TTL:
            return cached

    params = {
        "latitude": round(lat, 5),
        "longitude": round(lon, 5),
        "start_date": "2021-01-01",
        "end_date": "2025-12-31",
        "daily": ",".join(
            [
                "temperature_2m_max",
                "temperature_2m_min",
                "temperature_2m_mean",
                "precipitation_sum",
                "et0_fao_evapotranspiration",
            ]
        ),
        "timezone": "Europe/Madrid",
    }

    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            resp = client.get(
                OPEN_METEO_ARCHIVE_URL,
                params=params,
                headers={"User-Agent": "AgroCopiloto/1.0 (agro-climate)"},
            )
            resp.raise_for_status()
            data = resp.json()

        daily = data.get("daily") or {}
        dates: list[str] = daily.get("time") or []
        tmax_list = daily.get("temperature_2m_max") or []
        tmin_list = daily.get("temperature_2m_min") or []
        tmean_list = daily.get("temperature_2m_mean") or []
        rain_list = daily.get("precipitation_sum") or []
        et0_list = daily.get("et0_fao_evapotranspiration") or []

        n = len(dates)
        if n < 300:
            raise ValueError("Serie histórica insuficiente")

        years_span = max(1.0, n / 365.25)
        elevation_m = round(float(data.get("elevation") or 600.0), 0)

        total_rain = 0.0
        warm_rain = 0.0
        total_et0 = 0.0
        tmean_vals: list[float] = []
        winter_mins: list[float] = []
        summer_maxs: list[float] = []
        abs_min = 99.0
        frost_days = 0
        late_frost_days = 0
        hot_days = 0
        chilling_total = 0.0

        for i in range(n):
            d_str = dates[i]
            month = int(d_str[5:7])
            tmax = float(tmax_list[i]) if i < len(tmax_list) and tmax_list[i] is not None else 20.0
            tmin = float(tmin_list[i]) if i < len(tmin_list) and tmin_list[i] is not None else 8.0
            tmean = float(tmean_list[i]) if i < len(tmean_list) and tmean_list[i] is not None else (tmax + tmin) / 2.0
            rain = float(rain_list[i]) if i < len(rain_list) and rain_list[i] is not None else 0.0
            et0 = float(et0_list[i]) if i < len(et0_list) and et0_list[i] is not None else 3.2

            total_rain += rain
            if 4 <= month <= 9:
                warm_rain += rain
            total_et0 += et0
            tmean_vals.append(tmean)
            if tmin < abs_min:
                abs_min = tmin
            if month in (12, 1, 2):
                winter_mins.append(tmin)
            if month in (7, 8):
                summer_maxs.append(tmax)
            if tmin <= 0.0:
                frost_days += 1
            if month in (4, 5) and tmin <= 0.5:
                late_frost_days += 1
            if tmax >= 35.0:
                hot_days += 1
            if month in (11, 12, 1, 2, 3):
                chilling_total += _estimate_daily_chilling_hours(tmin, tmax)

        annual_rain_mm = round(total_rain / years_span, 0)
        spring_summer_rain_mm = round(warm_rain / years_span, 0)
        annual_et0_mm = round(total_et0 / years_span, 0)
        mean_temp_c = round(sum(tmean_vals) / len(tmean_vals), 1)
        winter_min_c = round(sum(winter_mins) / max(1, len(winter_mins)), 1)
        summer_max_c = round(sum(summer_maxs) / max(1, len(summer_maxs)), 1)
        frost_per_year = round(frost_days / years_span, 1)
        late_frost_per_year = round(late_frost_days / years_span, 1)
        hot_per_year = round(hot_days / years_span, 1)
        chilling_hours = round(chilling_total / years_span, 0)

        result = {
            "elevation_m": int(elevation_m),
            "annual_rain_mm": int(annual_rain_mm),
            "spring_summer_rain_mm": int(spring_summer_rain_mm),
            "annual_et0_mm": int(annual_et0_mm),
            "water_deficit_mm": int(max(0, annual_et0_mm - annual_rain_mm)),
            "mean_temp_c": mean_temp_c,
            "winter_min_c": winter_min_c,
            "abs_min_temp_c": round(abs_min, 1),
            "summer_max_c": summer_max_c,
            "frost_days_per_year": frost_per_year,
            "late_frost_days_per_year": late_frost_per_year,
            "hot_days_per_year": hot_per_year,
            "chilling_hours": int(chilling_hours),
            "climate_zone": _classify_climate_zone(
                annual_rain_mm, mean_temp_c, frost_per_year, elevation_m
            ),
            "source": "Open-Meteo Archivo Histórico Real (2021–2025)",
            "is_live": True,
        }
        _CLIMATE_CACHE[key] = (now, result)
        return result
    except Exception as exc:
        logger.warning("Fallo consultando Open-Meteo Archive (%s, %s): %s", lat, lon, exc)
        return {
            "elevation_m": 620,
            "annual_rain_mm": 410,
            "spring_summer_rain_mm": 140,
            "annual_et0_mm": 1280,
            "water_deficit_mm": 870,
            "mean_temp_c": 15.2,
            "winter_min_c": 1.6,
            "abs_min_temp_c": -6.5,
            "summer_max_c": 33.8,
            "frost_days_per_year": 28.0,
            "late_frost_days_per_year": 1.8,
            "hot_days_per_year": 36.0,
            "chilling_hours": 1050,
            "climate_zone": "Continental seco (estimado — revisa tus datos)",
            "source": "Estimación agroclimática media de interior (Open-Meteo no respondió)",
            "is_live": False,
        }


def fetch_soil_profile(lat: float, lon: float) -> dict[str, Any]:
    """Consulta propiedades del suelo 0–30 cm en ISRIC SoilGrids v2.0."""
    key = f"{round(lat, 3)}_{round(lon, 3)}"
    now = time.time()
    if key in _SOIL_CACHE:
        ts, cached = _SOIL_CACHE[key]
        if now - ts < ENV_CACHE_TTL:
            return cached

    params = [
        ("lon", str(round(lon, 5))),
        ("lat", str(round(lat, 5))),
        ("property", "phh2o"),
        ("property", "clay"),
        ("property", "sand"),
        ("property", "silt"),
        ("property", "soc"),
        ("depth", "0-5cm"),
        ("depth", "15-30cm"),
        ("value", "mean"),
    ]

    try:
        with httpx.Client(timeout=8.5, follow_redirects=True) as client:
            resp = client.get(
                SOILGRIDS_URL,
                params=params,
                headers={"User-Agent": "AgroCopiloto/1.0 (soilgrids-client)"},
            )
            resp.raise_for_status()
            data = resp.json()

        layers = (data.get("properties") or {}).get("layers") or []
        extracted: dict[str, float] = {}
        for layer in layers:
            name = layer.get("name")
            depths = layer.get("depths") or []
            vals = [
                float(d["values"]["mean"])
                for d in depths
                if isinstance(d.get("values"), dict) and d["values"].get("mean") is not None
            ]
            if name and vals:
                extracted[name] = sum(vals) / len(vals)

        if "phh2o" not in extracted or "clay" not in extracted:
            raise ValueError("SoilGrids devolvió celdas vacías (posible casco urbano o agua)")

        soil_ph = round(extracted["phh2o"] / 10.0, 1)
        clay_raw = extracted.get("clay", 250.0) / 10.0
        sand_raw = extracted.get("sand", 450.0) / 10.0
        silt_raw = extracted.get("silt", 300.0) / 10.0
        total_tex = max(1.0, clay_raw + sand_raw + silt_raw)
        clay_pct = round(clay_raw * 100.0 / total_tex, 1)
        sand_pct = round(sand_raw * 100.0 / total_tex, 1)
        silt_pct = round(max(0.0, 100.0 - clay_pct - sand_pct), 1)

        # soc en dg/kg -> SOC% = soc / 100.0; Materia Orgánica ≈ SOC% * 1.724
        soc_dg_kg = extracted.get("soc", 110.0)
        organic_matter_pct = round(min(12.0, (soc_dg_kg / 100.0) * 1.724), 2)

        texture_code = classify_usda_texture(clay_pct, sand_pct, silt_pct)
        drainage = (
            "lento"
            if clay_pct >= 38.0
            else "rapido"
            if sand_pct >= 68.0
            else "bueno"
        )
        soil_reaction = (
            "calizo"
            if soil_ph >= 7.5
            else "acido"
            if soil_ph < 6.5
            else "neutro"
        )

        result = {
            "soil_ph": soil_ph,
            "clay_pct": clay_pct,
            "sand_pct": sand_pct,
            "silt_pct": silt_pct,
            "organic_matter_pct": organic_matter_pct,
            "texture_code": texture_code,
            "texture_label": SOIL_TEXTURE_LABELS.get(texture_code, texture_code),
            "drainage": drainage,
            "soil_reaction": soil_reaction,
            "source": "ISRIC SoilGrids 2.0 (Mapa Mundial de Suelos 0–30 cm)",
            "is_live": True,
        }
        _SOIL_CACHE[key] = (now, result)
        return result
    except Exception as exc:
        logger.warning("Fallo consultando SoilGrids (%s, %s): %s", lat, lon, exc)
        return {
            "soil_ph": 7.7,
            "clay_pct": 25.0,
            "sand_pct": 45.0,
            "silt_pct": 30.0,
            "organic_matter_pct": 1.6,
            "texture_code": "franco",
            "texture_label": SOIL_TEXTURE_LABELS["franco"],
            "drainage": "bueno",
            "soil_reaction": "calizo",
            "source": "Estimación de suelo agrícola medio español (SoilGrids no disponible ahora)",
            "is_live": False,
        }


def build_smart_parcel_questions(
    climate: dict[str, Any],
    soil: dict[str, Any],
    slope_pct: float,
    irrigation_type: str,
) -> list[dict[str, Any]]:
    """
    Genera preguntas de campo concretas y deterministas basadas en lo detectado
    en Internet (clima, suelo y SIGPAC) para afinar la fiabilidad del estudio.
    """
    questions: list[dict[str, Any]] = []

    if climate.get("late_frost_days_per_year", 0) >= 1.0 or climate.get("frost_days_per_year", 0) >= 20:
        questions.append(
            {
                "key": "frost_pocket",
                "title": "¿Esta parcela está en una hondonada o valle frío?",
                "why": (
                    f"Los datos climáticos de 5 años muestran {climate.get('frost_days_per_year', 0)} días de helada/año "
                    f"y {climate.get('late_frost_days_per_year', 0)} heladas tardías en abril-mayo. "
                    "Las hondonadas penalizan mucho al almendro temprano y a la brotación de viña."
                ),
                "options": [
                    {"value": "no", "label": "No, es llana o en alto (corre el aire)"},
                    {"value": "si", "label": "Sí, es zona honda donde se agarra el hielo"},
                    {"value": "no_se", "label": "No lo sé (usar dato medio de la zona)"},
                ],
                "default": "no_se",
            }
        )

    if soil.get("clay_pct", 0) >= 30.0 or soil.get("drainage") == "lento":
        questions.append(
            {
                "key": "waterlogging",
                "title": "¿Se encharca la tierra cuando llueve fuerte?",
                "why": (
                    f"SoilGrids estima un {soil.get('clay_pct', 0)}% de arcilla. "
                    "Pistacho y almendro sufren asfixia radicular si el agua se queda estancada."
                ),
                "options": [
                    {"value": "no", "label": "No, traga bien el agua"},
                    {"value": "si", "label": "Sí, se queda barro o charcos varios días"},
                    {"value": "no_se", "label": "No lo sé"},
                ],
                "default": "no_se",
            }
        )
    else:
        questions.append(
            {
                "key": "shallow_stony_soil",
                "title": "¿Es una tierra profunda o tiene mucha piedra / costra caliza cerca?",
                "why": (
                    f"El suelo estimado es {soil.get('texture_code', 'franco')} con pH {soil.get('soil_ph', 7.5)}. "
                    "Los suelos poco profundos o muy pedregosos reducen la cosecha en secano y dificultan la plantación."
                ),
                "options": [
                    {"value": "profundo", "label": "Tierra buena y profunda (> 60 cm)"},
                    {"value": "medio", "label": "Normal, algo de piedra"},
                    {"value": "somero", "label": "Poca profundidad / mucha piedra o caliza"},
                ],
                "default": "medio",
            }
        )

    if slope_pct >= 8.0:
        questions.append(
            {
                "key": "mechanizable",
                "title": f"SIGPAC indica un {round(slope_pct, 1)}% de pendiente. ¿Entra bien la maquinaria?",
                "why": "Si no puede entrar vendimiadora o cosechadora en toda la finca, la recolección sale bastante más cara.",
                "options": [
                    {"value": "si", "label": "Sí, entra tractor y cosechadora sin problema"},
                    {"value": "parcial", "label": "Solo en parte o con dificultad"},
                    {"value": "no", "label": "No, habría que trabajar casi todo a mano"},
                ],
                "default": "si" if slope_pct < 12 else "parcial",
            }
        )

    if irrigation_type != "secano":
        questions.append(
            {
                "key": "water_security",
                "title": "¿El agua de riego es segura incluso en años de sequía?",
                "why": "En regadío, un recorte del 40% en dotación cambia por completo si conviene maíz/hortícola o un leñoso eficiente como pistacho/olivar.",
                "options": [
                    {"value": "segura", "label": "Sí, pozo/comunidad estable todo el verano"},
                    {"value": "limitada", "label": "A veces restringen o solo da para riego de apoyo"},
                    {"value": "no_se", "label": "No estoy seguro"},
                ],
                "default": "segura",
            }
        )

    return questions
