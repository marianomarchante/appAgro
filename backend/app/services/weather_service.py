"""
Servicio de Previsión Meteorológica Agrícola por Parcela (Open-Meteo).

Utiliza Open-Meteo (https://api.open-meteo.com/v1/forecast), API pública gratuita
sin clave que combina los modelos de alta resolución ECMWF, HARMONIE (AEMET) y GFS.

Además de temperatura, lluvia y viento a 7 días, calcula de forma determinista
indicadores prácticos de campo en lenguaje llano:
- Semáforo para sulfatar / aplicar tratamientos fitosanitarios (viento, lluvia y Tª).
- Alertas de helada, viento fuerte, lluvia/barro para maquinaria y estrés hídrico.
- Evapotranspiración FAO-56 (mm de agua que pide el cultivo cada día).
"""

from __future__ import annotations

import logging
import time
from datetime import date, datetime, timedelta
from typing import Any

import httpx

logger = logging.getLogger(__name__)

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"

WEATHER_CACHE_TTL = 30 * 60  # 30 minutos
RAINFALL_CACHE_TTL = 6 * 3600  # 6 horas
GEO_CACHE_TTL = 24 * 3600
_WEATHER_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_RAINFALL_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_GEO_CACHE: dict[str, tuple[float, tuple[float, float]]] = {}

WEEKDAYS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]
MONTHS_ES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]


def _describe_wmo_code(code: int) -> tuple[str, str]:
    """Traduce el código meteorológico WMO a descripción en español + clave de icono."""
    if code == 0:
        return "Despejado", "sun"
    if code in (1, 2):
        return "Poco nuboso", "cloud_sun"
    if code == 3:
        return "Nublado", "cloud"
    if code in (45, 48):
        return "Niebla", "fog"
    if code in (51, 53, 55, 56, 57):
        return "Llovizna", "rain"
    if code in (61, 63, 65, 66, 67, 80, 81, 82):
        return "Lluvia", "rain"
    if code in (71, 73, 75, 77, 85, 86):
        return "Nieve", "snow"
    if code in (95, 96, 99):
        return "Tormenta", "storm"
    return "Variable", "cloud_sun"


def geocode_municipality(municipality: str | None, province: str | None = None) -> tuple[float, float] | None:
    query = ", ".join(p.strip() for p in (municipality, province, "España") if p and p.strip())
    if not query or query == "España":
        return None
    key = query.lower()
    now = time.time()
    if key in _GEO_CACHE:
        ts, coords = _GEO_CACHE[key]
        if now - ts < GEO_CACHE_TTL:
            return coords

    try:
        with httpx.Client(timeout=6.0, follow_redirects=True) as client:
            resp = client.get(
                NOMINATIM_URL,
                params={"format": "json", "countrycodes": "es", "limit": 1, "q": query},
                headers={"User-Agent": "AgroCopiloto/1.0 (weather-geocoder)"},
            )
            if resp.status_code == 200:
                items = resp.json()
                if isinstance(items, list) and items:
                    lat = round(float(items[0]["lat"]), 5)
                    lon = round(float(items[0]["lon"]), 5)
                    _GEO_CACHE[key] = (now, (lat, lon))
                    return lat, lon
    except Exception as exc:
        logger.info("No se pudo geocodificar '%s': %s", query, exc)
    return None


def compute_geojson_centroid(geometry: dict[str, Any] | None) -> tuple[float, float] | None:
    if not geometry or not isinstance(geometry, dict):
        return None
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    pts: list[list[float]] = []
    try:
        if gtype == "Polygon" and coords and coords[0]:
            pts = coords[0]
        elif gtype == "MultiPolygon" and coords and coords[0] and coords[0][0]:
            pts = coords[0][0]
    except Exception:
        return None
    if not pts:
        return None
    lon = sum(float(p[0]) for p in pts) / len(pts)
    lat = sum(float(p[1]) for p in pts) / len(pts)
    return round(lat, 5), round(lon, 5)


def _evaluate_spray_window(
    temp_c: float, wind_kmh: float, rain_mm: float, humidity_pct: float
) -> dict[str, str]:
    """Semáforo determinista para sulfatar / aplicar tratamientos fitosanitarios."""
    if rain_mm > 0.2:
        return {
            "status": "no_apto",
            "label": "No sulfatar ahora (lluvia)",
            "reason": "Está lloviendo o lloviznando: el producto se lavaría y perderías el dinero del tratamiento.",
        }
    if wind_kmh >= 18.0:
        return {
            "status": "no_apto",
            "label": f"No sulfatar ahora (viento {round(wind_kmh)} km/h)",
            "reason": "Con más de 18 km/h el viento arrastra el caldo fuera del cultivo (deriva).",
        }
    if temp_c >= 30.0:
        return {
            "status": "no_apto",
            "label": f"No sulfatar ahora (calor {round(temp_c)} °C)",
            "reason": "Demasiado calor: el producto se evapora rápido y puede quemar la hoja. Espera al atardecer o primera hora.",
        }
    if wind_kmh >= 12.0 or temp_c < 7.0 or humidity_pct < 35.0:
        return {
            "status": "precaucion",
            "label": "Tratar con precaución",
            "reason": (
                f"Viento moderado ({round(wind_kmh)} km/h), temperatura ({round(temp_c)} °C) o humedad baja ({round(humidity_pct)}%). "
                "Mejor a primera hora de la mañana."
            ),
        }
    return {
        "status": "apto",
        "label": "Buen momento para tratar / sulfatar",
        "reason": f"Viento flojo ({round(wind_kmh)} km/h), sin lluvia y temperatura adecuada ({round(temp_c)} °C).",
    }


def _build_field_alerts(daily: list[dict[str, Any]]) -> list[dict[str, str]]:
    alerts: list[dict[str, str]] = []
    frost_days = [d for d in daily if d["temp_min"] <= 2.0]
    heavy_rain_days = [d for d in daily if d["rain_mm"] >= 10.0]
    wind_days = [d for d in daily if d["wind_max_kmh"] >= 35.0]
    heat_days = [d for d in daily if d["temp_max"] >= 35.0 or (d["et0_mm"] >= 5.5 and d["rain_mm"] < 1.0)]

    if frost_days:
        d0 = frost_days[0]
        alerts.append(
            {
                "level": "alta",
                "title": f"Riesgo de helada ({d0['weekday']} {d0['temp_min']} °C)",
                "message": "Se esperan mínimas cercanas o por debajo de 0 °C. Vigila brotación, floración y tuberías de riego.",
            }
        )
    if heavy_rain_days:
        d0 = heavy_rain_days[0]
        alerts.append(
            {
                "level": "media",
                "title": f"Lluvia fuerte el {d0['weekday']} ({d0['rain_mm']} mm)",
                "message": "El terreno puede encharcarse y retrasar la entrada de tractor o cuadrilla.",
            }
        )
    if wind_days:
        d0 = wind_days[0]
        alerts.append(
            {
                "level": "media",
                "title": f"Rachas fuertes el {d0['weekday']} ({round(d0['wind_max_kmh'])} km/h)",
                "message": "Evita tratamientos fitosanitarios ese día por riesgo de deriva.",
            }
        )
    if heat_days:
        d0 = heat_days[0]
        alerts.append(
            {
                "level": "media",
                "title": f"Demanda alta de agua ({d0['et0_mm']} mm/día)",
                "message": "El cultivo pedirá más riego; revisa goteros y programa riegos nocturnos para ahorrar evaporación.",
            }
        )
    return alerts[:3]


def get_agricultural_forecast(
    lat: float,
    lon: float,
    location_label: str,
    location_source: str,
) -> dict[str, Any]:
    """Consulta Open-Meteo para (lat, lon) con caché de 30 minutos y devuelve previsión agrícola 7 días."""
    lat_r = round(float(lat), 3)
    lon_r = round(float(lon), 3)
    cache_key = f"{lat_r}:{lon_r}"
    now = time.time()

    if cache_key in _WEATHER_CACHE:
        ts, cached = _WEATHER_CACHE[cache_key]
        if now - ts < WEATHER_CACHE_TTL:
            return {
                **cached,
                "location_label": location_label,
                "location_source": location_source,
                "cached": True,
            }

    params = {
        "latitude": lat_r,
        "longitude": lon_r,
        "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,weather_code",
        "daily": (
            "weather_code,temperature_2m_max,temperature_2m_min,"
            "precipitation_sum,precipitation_probability_max,"
            "wind_speed_10m_max,et0_fao_evapotranspiration"
        ),
        "timezone": "Europe/Madrid",
        "forecast_days": 7,
    }

    with httpx.Client(timeout=10.0, follow_redirects=True) as client:
        resp = client.get(OPEN_METEO_URL, params=params, headers={"Accept": "application/json"})
        resp.raise_for_status()
        raw = resp.json()

    cur = raw.get("current") or {}
    cur_code = int(cur.get("weather_code", 0) or 0)
    cur_desc, cur_icon = _describe_wmo_code(cur_code)

    temp_c = round(float(cur.get("temperature_2m", 0.0) or 0.0), 1)
    hum_pct = round(float(cur.get("relative_humidity_2m", 50.0) or 50.0), 0)
    wind_kmh = round(float(cur.get("wind_speed_10m", 0.0) or 0.0), 1)
    rain_mm = round(float(cur.get("precipitation", 0.0) or 0.0), 1)

    d_block = raw.get("daily") or {}
    dates = d_block.get("time") or []
    codes = d_block.get("weather_code") or []
    tmaxs = d_block.get("temperature_2m_max") or []
    tmins = d_block.get("temperature_2m_min") or []
    rains = d_block.get("precipitation_sum") or []
    rprobs = d_block.get("precipitation_probability_max") or []
    winds = d_block.get("wind_speed_10m_max") or []
    et0s = d_block.get("et0_fao_evapotranspiration") or []

    daily_list: list[dict[str, Any]] = []
    for i, iso_date in enumerate(dates):
        try:
            dt = datetime.strptime(iso_date, "%Y-%m-%d")
            weekday = "Hoy" if i == 0 else "Mañana" if i == 1 else WEEKDAYS_ES[dt.weekday()]
            day_short = dt.strftime("%d/%m")
        except Exception:
            weekday = iso_date
            day_short = ""

        wcode = int(codes[i] or 0) if i < len(codes) else 0
        wdesc, wicon = _describe_wmo_code(wcode)
        daily_list.append(
            {
                "date": iso_date,
                "weekday": weekday,
                "day_short": day_short,
                "weather_code": wcode,
                "description": wdesc,
                "icon": wicon,
                "temp_max": round(float(tmaxs[i] or 0.0), 1) if i < len(tmaxs) else 0.0,
                "temp_min": round(float(tmins[i] or 0.0), 1) if i < len(tmins) else 0.0,
                "rain_mm": round(float(rains[i] or 0.0), 1) if i < len(rains) else 0.0,
                "rain_prob_pct": int(round(float(rprobs[i] or 0.0))) if i < len(rprobs) else 0,
                "wind_max_kmh": round(float(winds[i] or 0.0), 1) if i < len(winds) else 0.0,
                "et0_mm": round(float(et0s[i] or 0.0), 1) if i < len(et0s) else 0.0,
            }
        )

    total_rain_7d = round(sum(d["rain_mm"] for d in daily_list), 1)
    avg_et0 = round(sum(d["et0_mm"] for d in daily_list) / len(daily_list), 1) if daily_list else 0.0

    result = {
        "source": "Open-Meteo (ECMWF / HARMONIE-AEMET)",
        "latitude": lat_r,
        "longitude": lon_r,
        "elevation_m": round(float(raw.get("elevation", 0.0) or 0.0)),
        "location_label": location_label,
        "location_source": location_source,
        "cached": False,
        "current": {
            "time": cur.get("time"),
            "temp_c": temp_c,
            "humidity_pct": hum_pct,
            "wind_kmh": wind_kmh,
            "rain_mm": rain_mm,
            "description": cur_desc,
            "icon": cur_icon,
        },
        "spray_window": _evaluate_spray_window(temp_c, wind_kmh, rain_mm, hum_pct),
        "summary_7d": {
            "total_rain_mm": total_rain_7d,
            "avg_et0_mm": avg_et0,
        },
        "alerts": _build_field_alerts(daily_list),
        "daily": daily_list,
    }
    _WEATHER_CACHE[cache_key] = (now, result)
    return result


def aggregate_rainfall_by_year(
    daily_rain_by_iso: dict[str, float],
    today: date | None = None,
) -> dict[str, Any]:
    """
    Agrega una serie diaria `{YYYY-MM-DD: mm}` de forma 100% determinista en:
    - Totales y desglose mensual (Ene..Dic) por cada año disponible
    - Media anual histórica (sobre años completos)
    - Media mensual histórica (Ene..Dic)
    - Comparativa porcentual frente a la media (en año en curso compara acumulado hasta la misma fecha YTD)
    """
    ref_today = today or date.today()
    by_year_dates: dict[int, list[tuple[date, float]]] = {}

    for iso_str, raw_mm in daily_rain_by_iso.items():
        try:
            d = date.fromisoformat(iso_str[:10])
        except ValueError:
            continue
        if d > ref_today:
            continue
        mm = max(0.0, float(raw_mm or 0.0))
        by_year_dates.setdefault(d.year, []).append((d, mm))

    sorted_years = sorted(by_year_dates.keys(), reverse=True)
    if not sorted_years:
        return {
            "available_years": [],
            "average_annual_mm": 0.0,
            "years": [],
            "monthly_average": [
                {"month": m, "label": MONTHS_ES[m - 1], "avg_mm": 0.0} for m in range(1, 13)
            ],
        }

    # Calcular totales brutos por año y mes
    year_stats: dict[int, dict[str, Any]] = {}
    for yr in sorted_years:
        entries = by_year_dates[yr]
        is_partial = yr == ref_today.year and not (ref_today.month == 12 and ref_today.day >= 28)
        month_mm = [0.0] * 12
        month_rainy = [0] * 12
        total_mm = 0.0
        rainy_days = 0
        heavy_days = 0
        max_mm = 0.0
        max_date: str | None = None
        ytd_mm = 0.0
        ref_md = (ref_today.month, ref_today.day)

        for d, mm in entries:
            total_mm += mm
            m_idx = d.month - 1
            month_mm[m_idx] += mm
            if mm >= 1.0:
                rainy_days += 1
                month_rainy[m_idx] += 1
            if mm >= 10.0:
                heavy_days += 1
            if mm > max_mm:
                max_mm = mm
                max_date = d.isoformat()
            if (d.month, d.day) <= ref_md:
                ytd_mm += mm

        monthly = [
            {
                "month": m_idx + 1,
                "label": MONTHS_ES[m_idx],
                "mm": round(month_mm[m_idx], 1),
                "rainy_days": month_rainy[m_idx],
            }
            for m_idx in range(12)
        ]

        year_stats[yr] = {
            "year": yr,
            "is_partial": is_partial,
            "total_mm": round(total_mm, 1),
            "ytd_mm": round(ytd_mm, 1),
            "rainy_days": rainy_days,
            "heavy_rain_days": heavy_days,
            "max_day_mm": round(max_mm, 1),
            "max_day_date": max_date,
            "monthly": monthly,
        }

    complete_years = [st for st in year_stats.values() if not st["is_partial"]]
    baseline_years = complete_years if complete_years else list(year_stats.values())

    avg_annual = round(
        sum(st["total_mm"] for st in baseline_years) / max(1, len(baseline_years)), 1
    )
    avg_ytd = round(
        sum(st["ytd_mm"] for st in baseline_years) / max(1, len(baseline_years)), 1
    )

    monthly_avg: list[dict[str, Any]] = []
    for m_idx in range(12):
        # Para meses ya completados o de años completos
        vals = [st["monthly"][m_idx]["mm"] for st in baseline_years]
        monthly_avg.append(
            {
                "month": m_idx + 1,
                "label": MONTHS_ES[m_idx],
                "avg_mm": round(sum(vals) / max(1, len(vals)), 1),
            }
        )

    years_out: list[dict[str, Any]] = []
    for yr in sorted_years:
        st = year_stats[yr]
        ref_base = avg_ytd if st["is_partial"] else avg_annual
        diff_pct = (
            round(((st["total_mm"] - ref_base) / ref_base) * 100.0, 1)
            if ref_base > 0
            else 0.0
        )
        years_out.append(
            {
                "year": st["year"],
                "is_partial": st["is_partial"],
                "total_mm": st["total_mm"],
                "rainy_days": st["rainy_days"],
                "heavy_rain_days": st["heavy_rain_days"],
                "max_day_mm": st["max_day_mm"],
                "max_day_date": st["max_day_date"],
                "diff_vs_avg_pct": diff_pct,
                "monthly": st["monthly"],
            }
        )

    return {
        "available_years": sorted_years,
        "average_annual_mm": avg_annual,
        "years": years_out,
        "monthly_average": monthly_avg,
    }


def get_parcel_rainfall_history(
    lat: float,
    lon: float,
    location_label: str,
    location_source: str,
    years_back: int = 10,
) -> dict[str, Any]:
    """
    Obtiene el histórico de precipitaciones diarias por año (últimos `years_back` años)
    combinando Open-Meteo Historical Archive (ERA5-Land) y los días más recientes de Open-Meteo Forecast.
    """
    lat_r = round(float(lat), 3)
    lon_r = round(float(lon), 3)
    span = max(2, min(20, int(years_back)))
    today = date.today()
    cache_key = f"rain:{lat_r}:{lon_r}:{span}:{today.isoformat()}"
    now = time.time()

    if cache_key in _RAINFALL_CACHE:
        ts, cached = _RAINFALL_CACHE[cache_key]
        if now - ts < RAINFALL_CACHE_TTL:
            return {
                **cached,
                "location_label": location_label,
                "location_source": location_source,
                "cached": True,
            }

    start_year = today.year - (span - 1)
    archive_end = today - timedelta(days=2)
    start_date_str = f"{start_year}-01-01"
    end_date_str = archive_end.isoformat()

    daily_map: dict[str, float] = {}
    elevation_m = 0

    with httpx.Client(timeout=14.0, follow_redirects=True) as client:
        # 1. Histórico multi-año en Open-Meteo Archive
        archive_resp = client.get(
            OPEN_METEO_ARCHIVE_URL,
            params={
                "latitude": lat_r,
                "longitude": lon_r,
                "start_date": start_date_str,
                "end_date": end_date_str,
                "daily": "precipitation_sum",
                "timezone": "Europe/Madrid",
            },
            headers={"Accept": "application/json", "User-Agent": "AgroCopiloto/1.0 (rainfall-history)"},
        )
        archive_resp.raise_for_status()
        archive_raw = archive_resp.json()
        elevation_m = round(float(archive_raw.get("elevation", 0.0) or 0.0))

        a_daily = archive_raw.get("daily") or {}
        a_dates = a_daily.get("time") or []
        a_rains = a_daily.get("precipitation_sum") or []
        for i, iso_d in enumerate(a_dates):
            val = a_rains[i] if i < len(a_rains) else None
            if val is not None:
                daily_map[iso_d] = round(max(0.0, float(val)), 2)

        # 2. Completar los últimos días (lag de 2-5 días de ERA5) con Forecast past_days
        try:
            recent_resp = client.get(
                OPEN_METEO_URL,
                params={
                    "latitude": lat_r,
                    "longitude": lon_r,
                    "daily": "precipitation_sum",
                    "past_days": 10,
                    "forecast_days": 1,
                    "timezone": "Europe/Madrid",
                },
                headers={"Accept": "application/json"},
            )
            if recent_resp.status_code == 200:
                r_daily = (recent_resp.json().get("daily") or {})
                r_dates = r_daily.get("time") or []
                r_rains = r_daily.get("precipitation_sum") or []
                for i, iso_d in enumerate(r_dates):
                    val = r_rains[i] if i < len(r_rains) else None
                    if val is not None and iso_d not in daily_map:
                        daily_map[iso_d] = round(max(0.0, float(val)), 2)
        except Exception as exc:
            logger.info("No se pudieron completar los últimos días de lluvia desde forecast: %s", exc)

    aggregated = aggregate_rainfall_by_year(daily_map, today=today)
    result = {
        "source": "Open-Meteo Historical Archive (ERA5-Land)",
        "latitude": lat_r,
        "longitude": lon_r,
        "elevation_m": elevation_m,
        "location_label": location_label,
        "location_source": location_source,
        "cached": False,
        **aggregated,
    }
    _RAINFALL_CACHE[cache_key] = (now, result)
    return result
