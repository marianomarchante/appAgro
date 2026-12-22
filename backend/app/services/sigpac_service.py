"""
Servicio de integración oficial con SIGPAC España (FEGA / MAPA — SIGPAC HubCloud).

Consume los servicios públicos oficiales sin API Key:
- Catálogo oficial de provincias y municipios (`sigpac-hubcloud.es/codigossigpac/...`)
- OGC API - Features (`sigpac-hubcloud.es/ogcapi/collections/recintos/items`)
- Servicio REST de consultas SIGPAC (`sigpac-hubcloud.es/servicioconsultassigpac/query/...`)

Permite localizar recintos tanto por referencia oficial (Provincia · Municipio · Polígono ·
Parcela · Recinto) como por coordenadas GPS / clic en el mapa satélite PNOA, devolviendo
hectáreas exactas, uso agrícola traducido a lenguaje llano, secano/regadío, pendiente media
y geometría GeoJSON lista para pintar sobre el mapa.
"""

from __future__ import annotations

import logging
import re
import time
from typing import Any

import httpx

logger = logging.getLogger(__name__)

OGC_RECINTOS_URL = "https://sigpac-hubcloud.es/ogcapi/collections/recintos/items"
REST_QUERY_BASE = "https://sigpac-hubcloud.es/servicioconsultassigpac/query"
CODIGOS_BASE = "https://sigpac-hubcloud.es/codigossigpac"

_MUNICIPIOS_CACHE: dict[int, tuple[float, list[dict[str, Any]]]] = {}
CACHE_TTL = 24 * 3600

# 52 provincias oficiales de España (código INE/SIGPAC)
SPAIN_PROVINCES: list[dict[str, Any]] = [
    {"code": 1, "name": "Álava / Araba"},
    {"code": 2, "name": "Albacete"},
    {"code": 3, "name": "Alicante"},
    {"code": 4, "name": "Almería"},
    {"code": 5, "name": "Ávila"},
    {"code": 6, "name": "Badajoz"},
    {"code": 7, "name": "Illes Balears"},
    {"code": 8, "name": "Barcelona"},
    {"code": 9, "name": "Burgos"},
    {"code": 10, "name": "Cáceres"},
    {"code": 11, "name": "Cádiz"},
    {"code": 12, "name": "Castellón"},
    {"code": 13, "name": "Ciudad Real"},
    {"code": 14, "name": "Córdoba"},
    {"code": 15, "name": "A Coruña"},
    {"code": 16, "name": "Cuenca"},
    {"code": 17, "name": "Girona"},
    {"code": 18, "name": "Granada"},
    {"code": 19, "name": "Guadalajara"},
    {"code": 20, "name": "Gipuzkoa"},
    {"code": 21, "name": "Huelva"},
    {"code": 22, "name": "Huesca"},
    {"code": 23, "name": "Jaén"},
    {"code": 24, "name": "León"},
    {"code": 25, "name": "Lleida"},
    {"code": 26, "name": "La Rioja"},
    {"code": 27, "name": "Lugo"},
    {"code": 28, "name": "Madrid"},
    {"code": 29, "name": "Málaga"},
    {"code": 30, "name": "Murcia"},
    {"code": 31, "name": "Navarra"},
    {"code": 32, "name": "Ourense"},
    {"code": 33, "name": "Asturias"},
    {"code": 34, "name": "Palencia"},
    {"code": 35, "name": "Las Palmas"},
    {"code": 36, "name": "Pontevedra"},
    {"code": 37, "name": "Salamanca"},
    {"code": 38, "name": "Santa Cruz de Tenerife"},
    {"code": 39, "name": "Cantabria"},
    {"code": 40, "name": "Segovia"},
    {"code": 41, "name": "Sevilla"},
    {"code": 42, "name": "Soria"},
    {"code": 43, "name": "Tarragona"},
    {"code": 44, "name": "Teruel"},
    {"code": 45, "name": "Toledo"},
    {"code": 46, "name": "Valencia"},
    {"code": 47, "name": "Valladolid"},
    {"code": 48, "name": "Bizkaia"},
    {"code": 49, "name": "Zamora"},
    {"code": 50, "name": "Zaragoza"},
    {"code": 51, "name": "Ceuta"},
    {"code": 52, "name": "Melilla"},
]

# Diccionario oficial de usos SIGPAC traducido a lenguaje claro agrícola
SIGPAC_USO_LABELS: dict[str, str] = {
    "VI": "Viñedo",
    "OV": "Olivar",
    "VO": "Viñedo - Olivar",
    "VF": "Viñedo - Frutal",
    "OF": "Olivar - Frutal",
    "TA": "Tierra arable (cereal / cultivo herbáceo)",
    "TH": "Huerta",
    "FS": "Frutos secos (almendro / pistacho)",
    "FL": "Frutos secos y olivar",
    "FV": "Frutos secos y viñedo",
    "FY": "Frutal",
    "CI": "Cítricos",
    "CF": "Asociación cítricos - frutales",
    "CS": "Asociación cítricos - frutos secos",
    "CV": "Asociación cítricos - viñedo",
    "IV": "Invernadero y cultivos bajo plástico",
    "PS": "Pastizal",
    "PR": "Pasto arbustivo",
    "PA": "Pasto con arbolado",
    "FO": "Forestal",
    "IM": "Improductivo",
    "CA": "Viales / Caminos",
    "AG": "Corrientes y superficies de agua",
    "ED": "Edificaciones",
    "ZU": "Zona urbana",
}


def list_provinces() -> list[dict[str, Any]]:
    return SPAIN_PROVINCES


def list_municipalities(province_code: int) -> list[dict[str, Any]]:
    prov = int(province_code)
    now = time.time()
    if prov in _MUNICIPIOS_CACHE:
        ts, cached = _MUNICIPIOS_CACHE[prov]
        if now - ts < CACHE_TTL:
            return cached

    url = f"{CODIGOS_BASE}/municipio{prov}.json"
    try:
        with httpx.Client(timeout=12.0, follow_redirects=True) as client:
            resp = client.get(url, headers={"Accept": "application/json"})
            resp.raise_for_status()
            payload = resp.json()
            raw_list = payload.get("codigos") or []
            result = [
                {"code": int(item["codigo"]), "name": str(item["descripcion"]).strip()}
                for item in raw_list
                if "codigo" in item and "descripcion" in item
            ]
            result.sort(key=lambda x: x["name"])
            _MUNICIPIOS_CACHE[prov] = (now, result)
            return result
    except Exception as exc:
        logger.warning("No se pudo cargar el listado de municipios SIGPAC (%s): %s", url, exc)
        raise RuntimeError(
            "No se pudo conectar con SIGPAC para obtener los municipios de esa provincia. "
            "Puedes introducir el código numérico del municipio manualmente."
        ) from exc


def _parse_wkt_to_geojson(wkt: str) -> dict[str, Any] | None:
    """Convierte geometría WKT básica (POLYGON / MULTIPOLYGON) a GeoJSON si el endpoint REST devuelve WKT."""
    if not wkt or not isinstance(wkt, str):
        return None
    text = wkt.strip()
    upper = text.upper()

    def _parse_ring(ring_str: str) -> list[list[float]]:
        pts = []
        for pair in ring_str.split(","):
            parts = pair.strip().split()
            if len(parts) >= 2:
                try:
                    pts.append([float(parts[0]), float(parts[1])])
                except ValueError:
                    pass
        return pts

    if upper.startswith("POLYGON"):
        inner = text[text.find("((") + 2 : text.rfind("))")]
        rings = [_parse_ring(r) for r in re.split(r"\)\s*,\s*\(", inner)]
        rings = [r for r in rings if len(r) >= 3]
        if rings:
            return {"type": "Polygon", "coordinates": rings}
    elif upper.startswith("MULTIPOLYGON"):
        inner = text[text.find("(((") + 3 : text.rfind(")))")]
        polys = []
        for poly_str in re.split(r"\)\)\s*,\s*\(\(", inner):
            rings = [_parse_ring(r) for r in re.split(r"\)\s*,\s*\(", poly_str)]
            rings = [r for r in rings if len(r) >= 3]
            if rings:
                polys.append(rings)
        if polys:
            return {"type": "MultiPolygon", "coordinates": polys}
    return None


def _compute_centroid(geometry: dict[str, Any] | None) -> tuple[float | None, float | None]:
    if not geometry or not isinstance(geometry, dict):
        return None, None
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    pts: list[list[float]] = []
    try:
        if gtype == "Polygon" and coords and coords[0]:
            pts = coords[0]
        elif gtype == "MultiPolygon" and coords and coords[0] and coords[0][0]:
            pts = coords[0][0]
    except Exception:
        return None, None
    if not pts:
        return None, None
    lon = sum(p[0] for p in pts) / len(pts)
    lat = sum(p[1] for p in pts) / len(pts)
    return round(lat, 6), round(lon, 6)


def _normalize_feature(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Normaliza un recinto procedente de OGC API Features o del servicio REST clásico."""
    props = raw.get("properties") if isinstance(raw.get("properties"), dict) else raw
    geometry = raw.get("geometry")
    if not geometry and isinstance(props.get("wkt"), str):
        geometry = _parse_wkt_to_geojson(props["wkt"])

    pr = props.get("provincia")
    mu = props.get("municipio")
    ag = props.get("agregado", 0) or 0
    zo = props.get("zona", 0) or 0
    po = props.get("poligono")
    pa = props.get("parcela")
    re_num = props.get("recinto", 1) or 1

    if pr is None or mu is None or po is None or pa is None:
        return None

    # Superficie: OGC API devuelve dn_surface en m²; REST devuelve superficie en ha
    hectares = 0.0
    for surf_key in ("superficie", "sup_sigpac", "dn_surface"):
        if props.get(surf_key) is not None:
            try:
                s = float(props[surf_key])
                if surf_key == "dn_surface":
                    hectares = s / 10000.0
                else:
                    hectares = s / 10000.0 if s > 5000 else s
                if hectares > 0:
                    break
            except (TypeError, ValueError):
                continue

    uso_code = str(props.get("uso_sigpac") or props.get("uso") or "TA").strip().upper()
    uso_label = SIGPAC_USO_LABELS.get(uso_code, f"Uso SIGPAC {uso_code}")

    slope_raw = props.get("pendiente_media")
    if slope_raw is None:
        slope_raw = props.get("pend_media")
    slope_pct: float | None = None
    if slope_raw is not None:
        try:
            val = float(slope_raw)
            slope_pct = round(val / 10.0 if val > 100 else val, 1)
        except (TypeError, ValueError):
            slope_pct = None

    reg_raw = props.get("coef_regadio")
    if reg_raw is None:
        reg_raw = props.get("regadio")
    reg_coef: float | None = None
    if reg_raw is not None:
        try:
            reg_coef = round(float(reg_raw), 1)
        except (TypeError, ValueError):
            reg_coef = None

    irrigation_type = "goteo" if (reg_coef is not None and reg_coef >= 50) else "secano"
    sigpac_ref = f"{int(pr):02d}:{int(mu):03d}:{int(ag)}:{int(zo)}:{int(po)}:{int(pa)}:{int(re_num)}"
    lat, lon = _compute_centroid(geometry)

    slope_warning = None
    if slope_pct is not None and slope_pct >= 15.0:
        slope_warning = f"Pendiente alta ({slope_pct}%): puede dificultar o encarecer la mecanización."

    return {
        "sigpac_ref": sigpac_ref,
        "provincia": int(pr),
        "municipio": int(mu),
        "agregado": int(ag),
        "zona": int(zo),
        "poligono": int(po),
        "parcela": int(pa),
        "recinto": int(re_num),
        "hectares": round(max(0.01, hectares), 4),
        "uso_sigpac": uso_code,
        "uso_label": uso_label,
        "irrigation_type": irrigation_type,
        "coef_regadio": reg_coef,
        "pendiente_media": slope_pct,
        "slope_warning": slope_warning,
        "admisibilidad": props.get("admisibilidad"),
        "centroid_lat": lat,
        "centroid_lon": lon,
        "suggested_name": f"Pol. {int(po)} · Parc. {int(pa)} (Rec. {int(re_num)})",
        "geometry": geometry,
    }


def lookup_by_reference(
    provincia: int,
    municipio: int,
    poligono: int,
    parcela: int,
    recinto: int | None = None,
    agregado: int = 0,
    zona: int = 0,
) -> list[dict[str, Any]]:
    """Consulta uno o todos los recintos de una parcela oficial en SIGPAC HubCloud."""
    results: list[dict[str, Any]] = []

    with httpx.Client(timeout=12.0, follow_redirects=True) as client:
        # 1. Vía primaria VERIFICADA: servicio REST JSON (devuelve superficie, uso_sigpac, pendiente, regadío y WKT en <0.4s)
        if recinto is not None:
            urls = [
                f"{REST_QUERY_BASE}/recinfo/{int(provincia)}/{int(municipio)}/{int(agregado)}/{int(zona)}/{int(poligono)}/{int(parcela)}/{int(recinto)}.json",
                f"{REST_QUERY_BASE}/recinfo/{int(provincia)}/{int(municipio)}/{int(agregado)}/{int(zona)}/{int(poligono)}/{int(parcela)}/{int(recinto)}.geojson",
            ]
        else:
            urls = [
                f"{REST_QUERY_BASE}/recinfoparc/{int(provincia)}/{int(municipio)}/{int(agregado)}/{int(zona)}/{int(poligono)}/{int(parcela)}.json",
                f"{REST_QUERY_BASE}/recinfoparc/{int(provincia)}/{int(municipio)}/{int(agregado)}/{int(zona)}/{int(poligono)}/{int(parcela)}.geojson",
            ]

        for url in urls:
            try:
                resp = client.get(url, headers={"Accept": "application/json"})
                if resp.status_code == 200:
                    data = resp.json()
                    items = data.get("features") if isinstance(data, dict) else data
                    if isinstance(items, list):
                        for item in items:
                            norm = _normalize_feature(item)
                            if norm and (recinto is None or norm["recinto"] == int(recinto)):
                                results.append(norm)
                    elif isinstance(data, dict):
                        norm = _normalize_feature(data)
                        if norm:
                            results.append(norm)
                    if results:
                        break
            except Exception as exc:
                logger.warning("Error consultando SIGPAC REST %s: %s", url, exc)

        # 2. Respaldo: OGC API - Features si el servicio REST no devolvió nada
        if not results:
            params: dict[str, Any] = {
                "provincia": int(provincia),
                "municipio": int(municipio),
                "poligono": int(poligono),
                "parcela": int(parcela),
                "f": "json",
                "limit": 40,
            }
            if recinto is not None:
                params["recinto"] = int(recinto)
            try:
                resp = client.get(OGC_RECINTOS_URL, params=params, headers={"Accept": "application/json"})
                if resp.status_code == 200:
                    for feat in resp.json().get("features") or []:
                        norm = _normalize_feature(feat)
                        if norm and (recinto is None or norm["recinto"] == int(recinto)):
                            results.append(norm)
            except Exception as exc:
                logger.info("SIGPAC OGC API fallback error: %s", exc)

    results.sort(key=lambda r: r["recinto"])
    return results


def _point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _point_in_geojson(lon: float, lat: float, geom: dict[str, Any] | None) -> bool:
    if not geom or not isinstance(geom, dict):
        return False
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    try:
        if gtype == "Polygon" and coords:
            return _point_in_ring(lon, lat, coords[0])
        if gtype == "MultiPolygon" and coords:
            return any(_point_in_ring(lon, lat, poly[0]) for poly in coords if poly)
    except Exception:
        return False
    return False


def lookup_by_point(lat: float, lon: float) -> list[dict[str, Any]]:
    """Localiza el recinto SIGPAC exacto bajo unas coordenadas GPS (lat, lon WGS84)."""
    results: list[dict[str, Any]] = []

    with httpx.Client(timeout=12.0, follow_redirects=True) as client:
        # 1. Vía primaria VERIFICADA: recinfobypoint .json (devuelve todos los campos + WKT en <0.4s)
        for ext in ("json", "geojson"):
            for srid in (4326, 4258):
                url = f"{REST_QUERY_BASE}/recinfobypoint/{srid}/{lon:.7f}/{lat:.7f}.{ext}"
                try:
                    resp = client.get(url, headers={"Accept": "application/json"})
                    if resp.status_code == 200:
                        data = resp.json()
                        items = data.get("features") if isinstance(data, dict) else data
                        if isinstance(items, list):
                            for item in items:
                                norm = _normalize_feature(item)
                                if norm:
                                    results.append(norm)
                        elif isinstance(data, dict):
                            norm = _normalize_feature(data)
                            if norm:
                                results.append(norm)
                        if results:
                            return results
                except Exception as exc:
                    logger.info("SIGPAC recinfobypoint(%s.%s) fallo: %s", srid, ext, exc)

        # 2. Respaldo: OGC API - Features con bbox estrecho
        delta = 0.00025
        params = {
            "bbox": f"{lon - delta:.6f},{lat - delta:.6f},{lon + delta:.6f},{lat + delta:.6f}",
            "f": "json",
            "limit": 10,
        }
        try:
            resp = client.get(OGC_RECINTOS_URL, params=params, headers={"Accept": "application/json"})
            if resp.status_code == 200:
                candidates = [
                    norm
                    for feat in (resp.json().get("features") or [])
                    if (norm := _normalize_feature(feat))
                ]
                exact = [c for c in candidates if _point_in_geojson(lon, lat, c.get("geometry"))]
                return exact or candidates[:3]
        except Exception as exc:
            logger.warning("SIGPAC OGC bbox fallo: %s", exc)

    return results
