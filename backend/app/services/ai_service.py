"""
Servicio de Inteligencia Artificial Multimodal (Google Gemini vía google-genai).

REGLA DE ORO (Separación estricta IA vs. Matemáticas):
- `gemini-2.5-flash`: Extrae JSON estructurado (Structured Outputs) de textos,
  audios, fotos/PDFs de facturas y Excel/CSV, e interpreta preguntas de decisión.
- `gemini-2.5-pro`: Redacta explicaciones claras, empáticas y honestas (que también
  saben decir "no te conviene") a partir de los resultados exactos del motor Python.
- La IA NUNCA realiza cálculos financieros ni sustituye al motor determinista.
"""

from __future__ import annotations

import io
import json
import logging
import re
import unicodedata
from datetime import date
from typing import Any

import pandas as pd
from google import genai
from google.genai import types

from app.core.config import get_settings
from app.schemas.schemas import (
    CueEntryExtractedAI,
    DecisionParseAI,
    ExtractedBatchAI,
    ExtractedMovementAI,
    MarketSummaryAI,
    SimulationVerdictAI,
    VoiceQueryAnswerAI,
    VoiceQueryMatchItemAI,
    VoiceUnifiedAI,
)

logger = logging.getLogger(__name__)


EXTRACTION_SYSTEM_PROMPT = """
Eres el asistente de entrada de datos de AgroCopiloto, una app para pequeños y medianos agricultores en España.
Tu ÚNICA función es leer/escuchar lo que envía el agricultor (notas de voz, mensajes escritos, partes de horas de poda/vendimia, fotos/PDFs de facturas o tickets, o tablas Excel/CSV sin formato fijo) y devolver JSON estructurado.

REGLAS ESTRICTAS:
1. NO inventes importes. Si el agricultor solo cuenta horas de trabajo (ej. "Hemos podado La Hoya, dos personas, seis horas cada una"), calcula `horas_trabajo` (12), pon `importe` = 0, categoría `mano_de_obra`, y en `nota_para_agricultor` haz una pregunta clara como: "Apuntado: poda en La Hoya, 12 horas. ¿Una de las dos personas era contratada? Si hubo gasto, añade el importe."
2. Usa SIEMPRE una de estas categorías exactas:
   - Gastos: semillas, abono, gasoil, fitosanitarios, agua, maquinaria, mano_de_obra, arrendamiento, seguro_agrario, otros_gastos
   - Ingresos: venta_cosecha, subvencion_pac, otros_ingresos
3. Marca `es_estimado` = true si el usuario dice "unos...", "más o menos", "aproximadamente" o da una cifra a ojo; false si viene de factura, ticket o dato exacto.
4. Si la parcela no queda clara, deja `parcela_o_cultivo` en "" y pregunta en `nota_para_agricultor`: "¿Para qué parcela es?".
5. Usa palabras de la calle, cero jerga contable, frases cortas y directas.
"""


UNIFIED_ASSISTANT_SYSTEM_PROMPT = """
Eres AgroCopiloto, el asistente de voz y texto para agricultores en España.
Cuando el agricultor pulsa «Dime..» o escribe un mensaje, decide primero en cuál de estos TRES casos está:

0) `modo = "sin_audio"`: El audio está en silencio, solo contiene ruido ambiente, viento, golpes, respiración o NO contiene ningún mensaje hablado inteligible.
   REGLAS ESTRICTAS PARA `modo = "sin_audio"`:
   - `movimientos` DEBE ir vacío (`[]`) y `consulta` DEBE ser `null`.
   - `resumen_corto` DEBE ser exactamente: "No se ha recibido ningún mensaje."
   - AUNQUE haya opciones seleccionadas en los desplegables de Inicio (cultivo, labor, finca u horas), si en el audio NO se oye ningún mensaje hablado real, devuelve SIEMPRE `modo = "sin_audio"`. NUNCA inventes una labor, un movimiento ni una consulta si el usuario no ha hablado.

1) `modo = "consulta"`: Está PREGUNTANDO, CONSULTANDO o PIDIENDO VER información sobre su explotación
   (ej.: "muéstrame las fincas aradas en diciembre", "¿qué fincas he podado?", "¿qué fincas faltan por arar?",
   "¿cuántas horas llevo en Baíco?", "¿cuándo fue el último tratamiento?", "¿cuánto llevo gastado en abono?",
   "¿qué beneficio llevo?", "¿qué avisos tengo en el cuaderno?", "¿qué fincas tengo?", "¿qué tengo pendiente?").

   REGLAS ESTRICTAS PARA `modo = "consulta"`:
   - POR DEFECTO, TODAS LAS FINCAS: Cuando pregunte sin nombrar fincas concretas (ej. "fincas aradas en diciembre",
     "qué fincas faltan por podar", "horas de este mes"), analiza SIEMPRE TODAS las fincas de la explotación.
     NUNCA digas que «faltan detalles» ni preguntes a qué fincas se refiere.
   - CERO INVENCIONES: Responde EXCLUSIVAMENTE usando el JSON `DATOS REALES DE LA EXPLOTACIÓN` adjunto.
     Si no hay ningún registro que cumpla lo pedido, dilo claramente y sin rodeos.
   - SI PREGUNTA QUÉ FINCAS FALTAN POR HACER UNA LABOR: compara `fincas` (todas) frente a
     `labores_tratamientos_y_planing` en el periodo pedido y lista exactamente las fincas que NO tienen esa labor.
   - `movimientos` DEBE ir vacío (`[]`).
   - Rellena `consulta`:
     * `pregunta_entendida`: reformulación corta y clara de la pregunta.
     * `respuesta_corta`: respuesta directa en español de España (2-4 frases claras, incluyendo totales exactos de fincas, horas o euros si aplican).
     * `fincas_destacadas`: lista sin duplicados con los nombres exactos de las fincas que responden a la pregunta.
     * `elementos`: lista detallada con cada registro o finca exacta encontrada (fecha, finca, titulo, tipo, detalle, horas, importe_eur).
     * `ruta_sugerida` y `texto_boton_ruta`: sugiere la sección más útil (`/planing`, `/cuaderno`, `/radiografia`, `/cuentas` o `/precios`).
   - Pon en `resumen_corto` un titular claro de la respuesta.

2) `modo = "registro"`: Está APUNTANDO o REGISTRANDO una labor realizada, un tratamiento, unas horas, un gasto o un cobro nuevo
   (ej.: "hoy he arado Baíco tres horas", "hemos podado Esteban", "factura de abono 620 euros", "he vendido pistacho").

   REGLAS ESTRICTAS PARA `modo = "registro"`:
   - `consulta` DEBE ser `null`.
   - NO inventes importes. Si solo cuenta horas de trabajo, pon `importe` = 0 y calcula `horas_trabajo`.
   - Usa SIEMPRE categorías exactas: semillas, abono, gasoil, fitosanitarios, agua, maquinaria, mano_de_obra,
     arrendamiento, seguro_agrario, otros_gastos, venta_cosecha, subvencion_pac, otros_ingresos.
   - Si el agricultor eligió opciones en los desplegables de Inicio (labor, finca, horas), respétalas en `modo = "registro"`.
   - Si el audio es claramente una pregunta o consulta, elige SIEMPRE `modo = "consulta"` aunque haya desplegables marcados.
"""


DECISION_PARSE_SYSTEM_PROMPT = """
Eres el copiloto de decisiones agrícolas de AgroCopiloto.
El agricultor plantea una duda económica o de trabajo con sus propias palabras (ej. "Quiero preparar La Vega para vendimiarla a máquina, ¿me compensa?").
Tu trabajo es clasificar qué escenario encaja mejor y extraer los datos que ya ha dicho, sin inventar los que no dijo.
Escenarios permitidos:
- mechanize_harvest: mecanizar vendimia/recolección, poner espaldera, contratar cuadrilla vs máquina, falta de horas en campaña.
- machinery_vs_rent: comprar tractor, apero, atomizador, cosechadora frente a alquilar o contratar servicio.
- irrigation_investment: instalar o modernizar riego por goteo, placas solares de bombeo, balsas o mejoras con subvención.
- crop_change_or_expansion: cambiar de cultivo, arrancar y replantar, o comprar/arrendar más hectáreas.
Usa lenguaje llano y cercano en español.
"""


ADVISOR_SYSTEM_PROMPT = """
Eres AgroCopiloto, un asesor económico agrícola cercano, independiente y honesto que habla de tú a tú a agricultores familiares en España.

REGLAS DE ORO:
1. TODOS los cálculos ya los ha hecho el motor matemático en Python. NUNCA recalcules, NUNCA contradigas las cifras ni inventes números nuevos. Usa ÚNICAMENTE los números del JSON recibido.
2. PROHIBIDA la jerga contable o financiera técnica: NO uses "EBITDA", "amortización acumulada", "fondo de maniobra", "VAN", "TIR", "CAPEX", "OPEX", "cashflow" ni "tasa de descuento". Habla de "lo que te deja", "cuota al mes", "colchón para un mal año", "horas libres" y "años para recuperar lo gastado".
3. INDEPENDENCIA TOTAL: Nunca empujes a invertir si los números son justos o negativos. Si algo quita trabajo pero apenas da dinero, o si hay una alternativa sin inversión que se puede probar un año (como cuadrilla completa o alquiler), dilo sin rodeos.
4. Responde con los 4 campos JSON solicitados:
   - `titular`: frase directa de máximo 14 palabras.
   - `pros`: 1 párrafo claro (3-4 frases) explicando tanto el dinero como las horas ganadas.
   - `riesgos`: 1 párrafo claro (3-4 frases) explicando qué pasa en un mal año y qué supuestos no están comprobados.
   - `consejo_asesor`: 1 párrafo claro (3-4 frases) con opciones concretas para hablarlo en casa, con la gestoría o el técnico antes de decidir.
"""


def _build_parcel_context(parcels: list[dict[str, Any]]) -> str:
    if not parcels:
        return "El agricultor aún no ha registrado parcelas concretas."
    lines = [
        f"- {p['name']} (cultivo: {p['crop_type']}, {p['hectares']} ha, {p.get('irrigation_type', 'secano')})"
        for p in parcels
    ]
    return "Parcelas actuales del agricultor:\n" + "\n".join(lines)


def _dedupe_models(candidates: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for m in candidates:
        name = (m or "").strip()
        if name and name not in seen:
            seen.add(name)
            out.append(name)
    return out


def _fast_models() -> list[str]:
    settings = get_settings()
    return _dedupe_models([
        settings.gemini_model_fast,
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
        "gemini-3.5-flash",
    ])


def _pro_models() -> list[str]:
    settings = get_settings()
    return _dedupe_models([
        settings.gemini_model_pro,
        "gemini-3.5-flash",
        settings.gemini_model_fast,
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
    ])


def _get_gemini_client(force_vertexai: bool | None = None) -> genai.Client:
    settings = get_settings()
    api_key = settings.gemini_api_key.strip()
    use_vertex = settings.use_vertexai if force_vertexai is None else force_vertexai
    http_opts = types.HttpOptions(timeout=35_000)
    if use_vertex:
        return genai.Client(vertexai=True, api_key=api_key, http_options=http_opts)
    return genai.Client(api_key=api_key, http_options=http_opts)


def _generate_structured_resilient(
    models: list[str],
    contents: Any,
    config: types.GenerateContentConfig,
    schema_cls: Any,
) -> tuple[Any, str]:
    """
    Intenta llamar a Gemini probando en orden la lista de modelos (ej. 2.5-pro -> 2.5-flash)
    y si falla por autenticación/ruta de Vertex vs AI Studio, prueba el modo alternativo.
    """
    settings = get_settings()
    primary_vertex = settings.use_vertexai
    last_exc: Exception | None = None

    # Orden de intentos: primero el modo detectado (Vertex Express o AI Studio), luego el alternativo
    vertex_modes = [primary_vertex, not primary_vertex]
    for use_vertex in vertex_modes:
        client = _get_gemini_client(force_vertexai=use_vertex)
        for model_name in models:
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
                return _parse_structured_response(response, schema_cls), model_name
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "Intento Gemini fallido (vertexai=%s, model=%s): %s",
                    use_vertex,
                    model_name,
                    exc,
                )
                continue

    assert last_exc is not None
    raise last_exc


def _parse_structured_response(response: Any, schema_cls: Any) -> Any:
    if getattr(response, "parsed", None) is not None:
        return response.parsed
    raw_text = (getattr(response, "text", None) or "").strip()
    if raw_text.startswith("```"):
        raw_text = re.sub(r"^```(?:json)?\s*", "", raw_text)
        raw_text = re.sub(r"\s*```$", "", raw_text)
    return schema_cls.model_validate_json(raw_text)


# ==============================================================================
# EXTRACCIÓN MULTIMODAL (GEMINI 2.5 FLASH + FALLBACK)
# ==============================================================================


def _heuristic_extract_text(text: str, parcels: list[dict[str, Any]]) -> ExtractedBatchAI:
    lower = text.lower()
    today_str = date.today().isoformat()

    # Detectar horas mencionadas (ej. "dos personas, seis horas" o "12 horas")
    hours_val = 0.0
    h_match = re.search(r"(\d+(?:[.,]\d+)?)\s*h(?:oras?)?", lower)
    if h_match:
        hours_val = float(h_match.group(1).replace(",", "."))
    elif "dos personas" in lower and ("seis horas" in lower or "6 horas" in lower):
        hours_val = 12.0

    # Buscar importe numérico en euros
    matches = re.findall(r"(\d+(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)", lower)
    if not matches and hours_val == 0:
        matches = re.findall(r"(\d+(?:[.,]\d{1,2})?)", lower)
    amount = 0.0
    for m in matches:
        val = float(m.replace(",", "."))
        if val > 0:
            amount = val
            break

    keyword_map: list[tuple[list[str], str, str]] = [
        (["pac", "subvencion", "subvención", "ayuda"], "subvencion_pac", "ingreso"),
        (["venta", "vendido", "vendí", "cosecha", "cooperativa", "uva", "aceituna", "almendra", "cobr"], "venta_cosecha", "ingreso"),
        (["gasoil", "gasóleo", "diésel", "diesel", "combustible"], "gasoil", "gasto"),
        (["abono", "fertilizante", "urea", "triple 15", "nitrato", "estiércol"], "abono", "gasto"),
        (["semilla", "plantón", "plantones", "siembra"], "semillas", "gasto"),
        (["fitosanitario", "herbicida", "fungicida", "cobre", "azufre", "tratamiento", "sulfato"], "fitosanitarios", "gasto"),
        (["agua", "riego", "luz", "eléctrica", "bomba", "comunidad de regantes"], "agua", "gasto"),
        (["tractor", "taller", "apero", "cosechadora", "alquiler", "maquinaria", "reparación"], "maquinaria", "gasto"),
        (["poda", "podado", "recolección", "jornal", "cuadrilla", "mano de obra", "vareo", "vendimia"], "mano_de_obra", "gasto"),
        (["renta", "arrendamiento", "alquiler tierra"], "arrendamiento", "gasto"),
        (["seguro", "agroseguro", "póliza"], "seguro_agrario", "gasto"),
    ]

    category = "otros_gastos"
    tx_type = "gasto"
    for kws, cat, ttype in keyword_map:
        if any(k in lower for k in kws):
            category = cat
            tx_type = ttype
            break

    parcel_match = ""
    for p in parcels:
        if p["name"].lower() in lower or p["crop_type"].lower() in lower:
            parcel_match = p["name"]
            break

    is_est = any(w in lower for w in ["aprox", "unos", "unas", "más o menos", "mas o menos", "ojo", "estim"])
    note = (
        f"Apuntado con {hours_val:g} horas. ¿Había alguien contratado? Si hubo coste, indica el importe."
        if hours_val > 0 and amount == 0
        else "¿Para qué parcela es este movimiento? Elige una parcela o déjalo para todas."
        if not parcel_match
        else "Revisa si es dato real o estimado antes de confirmar."
    )

    return ExtractedBatchAI(
        movimientos=[
            ExtractedMovementAI(
                fecha=today_str,
                concepto=text.strip()[:120],
                tipo=tx_type,  # type: ignore[arg-type]
                categoria=category,  # type: ignore[arg-type]
                importe=round(amount, 2),
                parcela_o_cultivo=parcel_match,
                es_estimado=is_est,
                horas_trabajo=hours_val,
                confianza=0.72,
                nota_para_agricultor=note,
            )
        ],
        resumen_corto="He entendido tu apunte. Confirma los detalles abajo antes de guardarlo.",
    )


def extract_from_text(text: str, parcels: list[dict[str, Any]]) -> tuple[ExtractedBatchAI, str, str, str | None]:
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        batch = _heuristic_extract_text(text, parcels)
        return (
            batch,
            "fallback",
            "heuristic-demo",
            "GEMINI_API_KEY no configurada. Usando lectura básica.",
        )

    prompt = (
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}\n\n"
        f"Nota enviada por el agricultor:\n\"\"\"{text}\"\"\""
    )
    cfg = types.GenerateContentConfig(
        system_instruction=EXTRACTION_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=ExtractedBatchAI,
        temperature=0.1,
    )
    try:
        batch, used_model = _generate_structured_resilient(
            models=_fast_models(),
            contents=prompt,
            config=cfg,
            schema_cls=ExtractedBatchAI,
        )
        return batch, "gemini", used_model, None
    except Exception as exc:
        logger.warning("Fallback en extract_from_text tras error Gemini: %s", exc)
        batch = _heuristic_extract_text(text, parcels)
        return (
            batch,
            "fallback",
            "heuristic-fallback",
            f"Gemini no respondió en este momento ({str(exc)[:140]}). Lectura básica aplicada; revisa los datos antes de confirmar.",
        )


VOICE_LABOR_HINTS: dict[str, dict[str, Any]] = {
    "arado": {
        "label": "Arado",
        "category": "maquinaria",
        "allowed_categories": {"maquinaria", "mano_de_obra", "gasoil"},
        "allow_income": False,
        "keywords": ["arad", "arar", "labr", "cultivador", "vertedera", "chisel", "grada", "pase"],
    },
    "tratamiento": {
        "label": "Tratamiento",
        "category": "fitosanitarios",
        "allowed_categories": {"fitosanitarios", "mano_de_obra"},
        "allow_income": False,
        "keywords": [
            "tratamient",
            "sulfat",
            "fitosanit",
            "cobre",
            "azufre",
            "herbicid",
            "fungicid",
            "insecticid",
            "curar",
            "aplicac",
            "fumig",
        ],
    },
    "poda": {
        "label": "Poda",
        "category": "mano_de_obra",
        "allowed_categories": {"mano_de_obra", "maquinaria"},
        "allow_income": False,
        "keywords": ["poda", "podar", "podad", "tijera", "despunt", "aclar"],
    },
    "sarmentar": {
        "label": "Sarmentar",
        "category": "mano_de_obra",
        "allowed_categories": {"mano_de_obra", "maquinaria"},
        "allow_income": False,
        "keywords": ["sarment", "sarmient", "ramon", "restos de poda"],
    },
    "recolectar": {
        "label": "Recolectar",
        "category": "mano_de_obra",
        "allowed_categories": {"mano_de_obra", "maquinaria", "venta_cosecha"},
        "allow_income": True,
        "keywords": ["recolect", "recog", "cosech", "vendimi", "vareo", "recolec"],
    },
}


def _normalize_match_text(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (text or "").lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def _resolve_labor_hint_meta(labor_raw: str | None) -> dict[str, Any] | None:
    clean = (labor_raw or "").strip()
    if not clean:
        return None
    norm = _normalize_match_text(clean)
    if norm in VOICE_LABOR_HINTS:
        return VOICE_LABOR_HINTS[norm]

    # Clasificación inteligente para labores dinámicas por cultivo
    tokens = [t for t in re.split(r"[\s/,;-]+", norm) if len(t) >= 4] or [norm]
    if any(k in norm for k in ("tratamient", "fitosanit", "herbicid", "fungicid", "insecticid", "plaga")):
        return {
            "label": clean,
            "category": "fitosanitarios",
            "allowed_categories": {"fitosanitarios", "mano_de_obra"},
            "allow_income": False,
            "keywords": tokens + ["tratamient", "sulfat", "herbicid", "fungicid"],
        }
    if any(k in norm for k in ("abonad", "foliar", "cobertera", "fondo")):
        return {
            "label": clean,
            "category": "abono",
            "allowed_categories": {"abono", "mano_de_obra", "maquinaria"},
            "allow_income": False,
            "keywords": tokens + ["abono", "abonad", "fertiliz"],
        }
    if any(k in norm for k in ("riego", "fertirrig")):
        return {
            "label": clean,
            "category": "agua",
            "allowed_categories": {"agua", "abono", "mano_de_obra"},
            "allow_income": False,
            "keywords": tokens + ["riego", "regar", "fertirrig"],
        }
    if any(k in norm for k in ("vendimi", "recolecc", "cosech", "siega")):
        return {
            "label": clean,
            "category": "mano_de_obra",
            "allowed_categories": {"mano_de_obra", "maquinaria", "venta_cosecha"},
            "allow_income": True,
            "keywords": tokens + ["recolect", "cosech", "vendimi", "siega"],
        }
    if any(k in norm for k in ("siembr", "sementer", "plantac", "reposic", "marras", "injert")):
        return {
            "label": clean,
            "category": "semillas",
            "allowed_categories": {"semillas", "mano_de_obra", "maquinaria"},
            "allow_income": False,
            "keywords": tokens + ["siembr", "plant", "injert"],
        }
    if any(k in norm for k in ("arad", "laboreo", "picado", "rulado", "empacad")):
        return {
            "label": clean,
            "category": "maquinaria",
            "allowed_categories": {"maquinaria", "mano_de_obra", "gasoil"},
            "allow_income": False,
            "keywords": tokens + ["arad", "labr", "picad", "rulo", "empac"],
        }
    return {
        "label": clean,
        "category": "mano_de_obra",
        "allowed_categories": {"mano_de_obra", "maquinaria", "fitosanitarios", "abono", "agua", "semillas"},
        "allow_income": False,
        "keywords": tokens,
    }


def _format_hours_es(hours: float) -> str:
    rounded = round(float(hours), 2)
    if rounded.is_integer():
        return f"{int(rounded)} h"
    return f"{rounded:g}".replace(".", ",") + " h"


def _build_voice_hints_prompt_block(hints: dict[str, Any] | None) -> str:
    if not hints:
        return ""
    lines: list[str] = []
    crop = (hints.get("crop") or "").strip()
    labor = (hints.get("labor") or "").strip()
    parcel_name = (hints.get("parcel_name") or "").strip()
    hours = hints.get("hours")
    if crop:
        lines.append(f"- Cultivo habitual seleccionado: {crop}")
    if labor:
        lines.append(f"- Labor seleccionada: {labor}")
    if parcel_name:
        lines.append(f"- Finca / parcela seleccionada: {parcel_name}")
    if hours is not None and float(hours) > 0:
        lines.append(f"- Duración seleccionada: {_format_hours_es(float(hours))}")
    if not lines:
        return ""
    return (
        "\n\nDATOS SELECCIONADOS POR EL AGRICULTOR EN LOS DESPLEGABLES (CONTEXTO PRIORITARIO Y FIABLE):\n"
        + "\n".join(lines)
        + "\nUsa estos datos para interpretar correctamente el audio y evitar confusiones fonéticas "
        "(por ejemplo, si seleccionó 'Arado', interpreta referencias a 'arar'/'arado' correctamente). "
        "Respeta siempre la labor, la finca y las horas seleccionadas, y añade cualquier detalle extra "
        "que diga en voz (importe en euros, producto, personas, fecha u observaciones)."
    )


def build_batch_from_voice_hints(hints: dict[str, Any]) -> ExtractedBatchAI:
    """Construye un apunte determinista usando las opciones elegidas en los desplegables."""
    labor_meta = _resolve_labor_hint_meta(hints.get("labor"))
    parcel_name = (hints.get("parcel_name") or "").strip()
    raw_hours = hints.get("hours")
    hours_val = round(float(raw_hours), 2) if raw_hours is not None and float(raw_hours) > 0 else 0.0

    label = labor_meta["label"] if labor_meta else "Labor agrícola"
    concept = f"{label} en {parcel_name}" if parcel_name else label
    category = labor_meta["category"] if labor_meta else "mano_de_obra"

    summary_parts = [concept]
    if hours_val > 0:
        summary_parts.append(f"({_format_hours_es(hours_val)})")
    summary = "Apuntado: " + " ".join(summary_parts) + ". Revísalo y confirma para guardarlo."

    note = (
        "Apunte creado con tus opciones seleccionadas en pantalla. "
        "Puedes añadir importe en euros o cualquier detalle antes de confirmar."
    )
    return ExtractedBatchAI(
        movimientos=[
            ExtractedMovementAI(
                fecha=date.today().isoformat(),
                concepto=concept[:120],
                tipo="gasto",
                categoria=category,  # type: ignore[arg-type]
                importe=0.0,
                parcela_o_cultivo=parcel_name,
                es_estimado=False,
                horas_trabajo=hours_val,
                confianza=0.92,
                nota_para_agricultor=note,
            )
        ],
        resumen_corto=summary,
    )


def apply_voice_hints_override(
    batch: ExtractedBatchAI,
    hints: dict[str, Any] | None,
) -> ExtractedBatchAI:
    """
    Aplica la prevalencia determinista de los desplegables (labor, finca, horas)
    sobre la extracción del audio cuando el usuario ha preseleccionado opciones.
    """
    if not hints:
        return batch

    labor_meta = _resolve_labor_hint_meta(hints.get("labor"))
    parcel_name = (hints.get("parcel_name") or "").strip()
    raw_hours = hints.get("hours")
    hours_val = round(float(raw_hours), 2) if raw_hours is not None and float(raw_hours) > 0 else None

    if not labor_meta and not parcel_name and hours_val is None:
        return batch

    if not batch.movimientos:
        return build_batch_from_voice_hints(hints)

    overridden_any = False
    updated_movements: list[ExtractedMovementAI] = []

    for m in batch.movimientos:
        concept = (m.concepto or "").strip()
        concept_norm = _normalize_match_text(concept)
        tx_type = m.tipo
        category = m.categoria
        parcel_out = m.parcela_o_cultivo
        hours_out = m.horas_trabajo
        note = (m.nota_para_agricultor or "").strip()
        confidence = m.confianza

        # 1. La finca seleccionada en el desplegable siempre prevalece
        if parcel_name:
            if _normalize_match_text(parcel_out) != _normalize_match_text(parcel_name):
                overridden_any = True
            parcel_out = parcel_name
            note = re.sub(r"¿?Para qué parcela es\??", "", note, flags=re.IGNORECASE).strip()

        # 2. Las horas seleccionadas en el desplegable siempre prevalecen
        if hours_val is not None:
            if abs((hours_out or 0.0) - hours_val) > 0.01:
                overridden_any = True
            hours_out = hours_val

        # 3. La labor seleccionada prevalece si el audio se interpretó mal o de forma incoherente
        if labor_meta:
            label = labor_meta["label"]
            matches_labor = any(kw in concept_norm for kw in labor_meta["keywords"])
            if not matches_labor:
                overridden_any = True
                concept = f"{label} en {parcel_name}" if parcel_name else label
                if not note:
                    note = f"Se ha aplicado la labor seleccionada ({label}). Revisa si quieres ajustar importe o notas."
                confidence = max(confidence, 0.88)
            elif parcel_name and _normalize_match_text(parcel_name) not in concept_norm:
                concept = f"{concept} ({parcel_name})"

            if tx_type == "ingreso" and not labor_meta["allow_income"]:
                tx_type = "gasto"
                overridden_any = True

            if tx_type == "ingreso" and labor_meta["allow_income"]:
                category = "venta_cosecha"
            elif category not in labor_meta["allowed_categories"]:
                category = labor_meta["category"]  # type: ignore[assignment]
                overridden_any = True

        updated_movements.append(
            ExtractedMovementAI(
                fecha=m.fecha,
                concepto=concept[:240] or (labor_meta["label"] if labor_meta else "Movimiento agrícola"),
                tipo=tx_type,
                categoria=category,
                importe=m.importe,
                parcela_o_cultivo=parcel_out,
                es_estimado=m.es_estimado,
                horas_trabajo=hours_out,
                confianza=confidence,
                nota_para_agricultor=note,
            )
        )

    summary = (batch.resumen_corto or "").strip()
    if overridden_any or not summary:
        first = updated_movements[0]
        parts = [first.concepto]
        if first.horas_trabajo and first.horas_trabajo > 0:
            parts.append(f"({_format_hours_es(first.horas_trabajo)})")
        if first.importe and first.importe > 0:
            parts.append(f"· {first.importe:g} €")
        summary = "Apuntado: " + " ".join(parts) + "."

    return ExtractedBatchAI(movimientos=updated_movements, resumen_corto=summary)


def extract_from_media(
    file_bytes: bytes,
    mime_type: str,
    filename: str,
    media_kind: str,
    parcels: list[dict[str, Any]],
    hints: dict[str, Any] | None = None,
) -> tuple[ExtractedBatchAI, str, str, str | None]:
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        raise RuntimeError(
            "Para leer fotos de facturas, PDFs o notas de voz necesitas configurar "
            "tu GEMINI_API_KEY en el archivo .env."
        )

    instruction = (
        "Escucha esta nota de voz del agricultor y extrae gastos, ingresos o partes de horas mencionados."
        if media_kind == "audio"
        else "Lee esta foto o PDF de factura/ticket agrícola y extrae el movimiento principal (o varios si son conceptos distintos)."
    )
    hints_block = _build_voice_hints_prompt_block(hints) if media_kind == "audio" else ""
    prompt = (
        f"{instruction}\n"
        f"Nombre del archivo: {filename}\n"
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}"
        f"{hints_block}"
    )
    cfg = types.GenerateContentConfig(
        system_instruction=EXTRACTION_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=ExtractedBatchAI,
        temperature=0.1,
    )
    batch, used_model = _generate_structured_resilient(
        models=_fast_models(),
        contents=[prompt, types.Part.from_bytes(data=file_bytes, mime_type=mime_type)],
        config=cfg,
        schema_cls=ExtractedBatchAI,
    )
    return batch, "gemini", used_model, None


def _looks_like_farm_query(text: str) -> bool:
    norm = _normalize_match_text(text)
    if "?" in text or "¿" in text:
        return True
    starters = (
        "muestra",
        "muestrame",
        "ensename",
        "dime",
        "dame",
        "lista",
        "ver ",
        "consulta",
        "cuales",
        "cual ",
        "que fincas",
        "que parcelas",
        "que labores",
        "que tratamientos",
        "cuantas ",
        "cuantos ",
        "cuanto ",
        "cuando ",
        "donde ",
        "tengo algun",
        "faltan por",
        "falta por",
    )
    return any(norm.startswith(s) or f" {s}" in norm for s in starters)


def process_voice_assistant_audio(
    file_bytes: bytes,
    mime_type: str,
    filename: str,
    parcels: list[dict[str, Any]],
    farm_snapshot: dict[str, Any],
    hints: dict[str, Any] | None = None,
) -> tuple[VoiceUnifiedAI, str, str, str | None]:
    """
    Escucha la nota de voz de «Cuéntame...» y decide en una sola llamada a Gemini si el
    agricultor está registrando un apunte nuevo o haciendo una consulta sobre su explotación.
    """
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        raise RuntimeError(
            "Para escuchar notas de voz y responder consultas necesitas configurar "
            "tu GEMINI_API_KEY en el archivo .env."
        )

    hints_block = _build_voice_hints_prompt_block(hints)
    snapshot_json = json.dumps(farm_snapshot, ensure_ascii=False)
    prompt = (
        "Escucha atentamente el audio del agricultor.\n"
        "PASO 1 OBLIGATORIO: Comprueba primero si realmente se oye voz humana con un mensaje hablado inteligible. "
        "Si el audio es silencio, solo ruido de fondo o no contiene ningún mensaje hablado, devuelve OBLIGATORIAMENTE "
        "`modo = 'sin_audio'`, `movimientos = []`, `consulta = null` y `resumen_corto = 'No se ha recibido ningún mensaje.'` "
        "(ignora cualquier desplegable de apoyo en ese caso).\n"
        "PASO 2: Si sí hay un mensaje hablado real, decide si está haciendo una CONSULTA sobre su explotación "
        "(`modo = 'consulta'`) o si está REGISTRANDO una labor/tratamiento/gasto/cobro nuevo (`modo = 'registro'`).\n"
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"Nombre del archivo: {filename}\n"
        f"{_build_parcel_context(parcels)}"
        f"{hints_block}\n\n"
        "DATOS REALES DE LA EXPLOTACIÓN (úsalos EXCLUSIVAMENTE para responder si `modo = 'consulta'`; "
        "si pregunta sin indicar fincas, incluye TODAS las fincas por defecto):\n"
        f"{snapshot_json}"
    )
    cfg = types.GenerateContentConfig(
        system_instruction=UNIFIED_ASSISTANT_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=VoiceUnifiedAI,
        temperature=0.1,
    )
    unified, used_model = _generate_structured_resilient(
        models=_fast_models(),
        contents=[prompt, types.Part.from_bytes(data=file_bytes, mime_type=mime_type)],
        config=cfg,
        schema_cls=VoiceUnifiedAI,
    )
    return unified, "gemini", used_model, None


def process_text_assistant(
    text: str,
    parcels: list[dict[str, Any]],
    farm_snapshot: dict[str, Any],
) -> tuple[VoiceUnifiedAI, str, str, str | None]:
    """Procesa un texto del agricultor como consulta sobre su explotación o como apunte nuevo."""
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        if _looks_like_farm_query(text):
            fincas = [f["nombre"] for f in farm_snapshot.get("fincas", [])]
            return (
                VoiceUnifiedAI(
                    modo="consulta",
                    resumen_corto="Consulta detectada (requiere Gemini activo para respuestas inteligentes).",
                    movimientos=[],
                    consulta=VoiceQueryAnswerAI(
                        pregunta_entendida=text.strip(),
                        respuesta_corta=(
                            f"Tienes {len(fincas)} finca(s) registrada(s). Configura GEMINI_API_KEY para "
                            "responder consultas en lenguaje natural sobre tus labores y cuentas."
                        ),
                        fincas_destacadas=fincas,
                        elementos=[],
                        ruta_sugerida="/planing",
                        texto_boton_ruta="Ver en Planing",
                    ),
                ),
                "fallback",
                "heuristic-demo",
                "GEMINI_API_KEY no configurada.",
            )
        batch = _heuristic_extract_text(text, parcels)
        return (
            VoiceUnifiedAI(
                modo="registro",
                resumen_corto=batch.resumen_corto,
                movimientos=batch.movimientos,
                consulta=None,
            ),
            "fallback",
            "heuristic-demo",
            "GEMINI_API_KEY no configurada. Usando lectura básica.",
        )

    snapshot_json = json.dumps(farm_snapshot, ensure_ascii=False)
    prompt = (
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}\n\n"
        "DATOS REALES DE LA EXPLOTACIÓN (úsalos EXCLUSIVAMENTE si `modo = 'consulta'`; "
        "por defecto incluye TODAS las fincas cuando no se nombren fincas concretas):\n"
        f"{snapshot_json}\n\n"
        f"Mensaje del agricultor:\n\"\"\"{text}\"\"\""
    )
    cfg = types.GenerateContentConfig(
        system_instruction=UNIFIED_ASSISTANT_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=VoiceUnifiedAI,
        temperature=0.1,
    )
    try:
        unified, used_model = _generate_structured_resilient(
            models=_fast_models(),
            contents=prompt,
            config=cfg,
            schema_cls=VoiceUnifiedAI,
        )
        return unified, "gemini", used_model, None
    except Exception as exc:
        logger.warning("Fallback en process_text_assistant tras error Gemini: %s", exc)
        batch = _heuristic_extract_text(text, parcels)
        return (
            VoiceUnifiedAI(
                modo="registro",
                resumen_corto=batch.resumen_corto,
                movimientos=batch.movimientos,
                consulta=None,
            ),
            "fallback",
            "heuristic-fallback",
            f"Gemini no respondió en este momento ({str(exc)[:140]}). Lectura básica aplicada.",
        )


def extract_from_spreadsheet(
    file_bytes: bytes,
    filename: str,
    parcels: list[dict[str, Any]],
) -> tuple[ExtractedBatchAI, str, str, str | None]:
    lower_name = filename.lower()
    try:
        if lower_name.endswith(".csv"):
            try:
                df = pd.read_csv(io.BytesIO(file_bytes), sep=None, engine="python")
            except Exception:
                df = pd.read_csv(io.BytesIO(file_bytes), encoding="latin-1", sep=None, engine="python")
        else:
            df = pd.read_excel(io.BytesIO(file_bytes))
    except Exception as exc:
        raise ValueError(f"No se pudo leer el archivo Excel/CSV ({exc}).") from exc

    df = df.dropna(how="all").head(60)
    if df.empty:
        raise ValueError("El archivo Excel/CSV no contiene filas con datos.")

    table_csv = df.fillna("").to_csv(index=False)
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        movements: list[ExtractedMovementAI] = []
        today_str = date.today().isoformat()
        for _, row in df.head(15).iterrows():
            row_text = " | ".join(f"{col}: {val}" for col, val in row.items() if str(val).strip())
            partial = _heuristic_extract_text(row_text, parcels)
            if partial.movimientos:
                m = partial.movimientos[0]
                m.fecha = today_str
                movements.append(m)
        return (
            ExtractedBatchAI(
                movimientos=movements,
                resumen_corto=f"Se leyeron {len(movements)} filas del archivo {filename}.",
            ),
            "fallback",
            "heuristic-demo",
            "GEMINI_API_KEY no configurada.",
        )

    prompt = (
        f"El agricultor ha subido el archivo '{filename}' sin formato fijo.\n"
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}\n\n"
        f"Contenido tabular (máximo 60 filas):\n```csv\n{table_csv[:18000]}\n```\n\n"
        "Extrae cada fila de ingreso o gasto real ignorando filas de totales."
    )
    cfg = types.GenerateContentConfig(
        system_instruction=EXTRACTION_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=ExtractedBatchAI,
        temperature=0.1,
    )
    batch, used_model = _generate_structured_resilient(
        models=_fast_models(),
        contents=prompt,
        config=cfg,
        schema_cls=ExtractedBatchAI,
    )
    return batch, "gemini", used_model, None


# ==============================================================================
# INTERPRETACIÓN CONVERSACIONAL DE NUEVA DECISIÓN ("TU NUEVA DECISIÓN")
# ==============================================================================


def parse_decision_question(
    question: str,
    parcels: list[dict[str, Any]],
) -> tuple[DecisionParseAI, str]:
    lower = question.lower()
    settings = get_settings()

    if settings.has_valid_gemini_key:
        try:
            prompt = f"{_build_parcel_context(parcels)}\n\nPregunta del agricultor:\n\"\"\"{question}\"\"\""
            cfg = types.GenerateContentConfig(
                system_instruction=DECISION_PARSE_SYSTEM_PROMPT,
                response_mime_type="application/json",
                response_schema=DecisionParseAI,
                temperature=0.1,
            )
            parsed, _used = _generate_structured_resilient(
                models=_fast_models(),
                contents=prompt,
                config=cfg,
                schema_cls=DecisionParseAI,
            )
            return parsed, "gemini"
        except Exception as exc:
            logger.warning("Fallback en parse_decision_question: %s", exc)

    # Clasificación heurística determinista
    sim_type = "mechanize_harvest"
    if any(w in lower for w in ["riego", "goteo", "pozo", "placa", "bombeo", "balsa", "agua"]):
        sim_type = "irrigation_investment"
    elif any(w in lower for w in ["tractor", "apero", "atomizador", "comprar máquina", "comprar maquina", "alquilar máquina"]):
        sim_type = "machinery_vs_rent"
    elif any(w in lower for w in ["cambiar", "cultivo", "ampliar", "arrendar", "plantar", "arrancar", "almendro", "olivar"]):
        sim_type = "crop_change_or_expansion"

    parcel_match = ""
    for p in parcels:
        if p["name"].lower() in lower:
            parcel_match = p["name"]
            break

    nums = [float(x.replace(".", "").replace(",", ".")) for x in re.findall(r"\d+(?:[.,]\d+)?", lower)]
    budget = next((n for n in nums if n >= 1000), 0.0)
    hectares = next((n for n in nums if 0 < n <= 500), 0.0)

    return (
        DecisionParseAI(
            simulator_type=sim_type,  # type: ignore[arg-type]
            parcel_name_match=parcel_match,
            budget_eur=budget,
            savings_to_use_eur=0.0,
            hectares=hectares,
            reply_intro="Lo miramos enseguida con los datos que ya tengo de tu explotación.",
            missing_summary="Si no sabes algún dato, pulsa «No lo sé» y supondré cifras habituales de tu zona.",
        ),
        "fallback",
    )


# ==============================================================================
# EXPLICACIÓN CLARA DE SIMULACIONES (GEMINI 2.5 PRO + FALLBACK)
# ==============================================================================


def _fallback_explain_simulation(
    simulator_type: str,
    results: dict[str, Any],
) -> SimulationVerdictAI:
    headline = results.get("headline") or "Resumen de tu decisión con tus números"
    five = results.get("five_questions") or []
    sens = results.get("sensitivity_note") or "Vigila sobre todo el precio de venta y los años secos."

    q_map = {item["key"]: item["detail"] for item in five}
    pros = f"{q_map.get('sale_a_cuenta', '')}. {q_map.get('tengo_horas', '')}.".strip(". ") + "."
    riesgos = f"{q_map.get('aguanto_mal_ano', '')}. {sens}".strip()
    consejo = (
        f"{q_map.get('hay_algo_mejor', 'Compara siempre con la opción intermedia sin endeudarte')}. "
        "Lleva la hoja de resumen para comentarlo con calma en casa o con tu gestoría antes de firmar."
    )
    return SimulationVerdictAI(titular=headline, pros=pros, riesgos=riesgos, consejo_asesor=consejo)


def explain_simulation(
    simulator_type: str,
    inputs: dict[str, Any],
    results: dict[str, Any],
) -> tuple[SimulationVerdictAI, str, str, str | None]:
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        return (
            _fallback_explain_simulation(simulator_type, results),
            "fallback",
            "deterministic-template",
            "Configura GEMINI_API_KEY en .env para activar la redacción personalizada con Gemini 2.5 Pro.",
        )

    payload = {
        "tipo_simulador": simulator_type,
        "datos_agricultor": inputs,
        "resultados_exactos_motor_python": {
            "titular_motor": results.get("headline"),
            "veredicto_numerico": results.get("veredicto_numerico"),
            "kpis": results.get("kpis"),
            "cinco_preguntas": results.get("five_questions"),
            "tres_opciones": results.get("three_options"),
            "lo_que_mas_cambia": results.get("sensitivity_note"),
            "no_comprobado": results.get("unchecked_assumptions"),
        },
    }
    prompt = (
        "Explica esta decisión al agricultor usando SOLO las cifras exactas del motor Python.\n"
        f"```json\n{json.dumps(payload, ensure_ascii=False, indent=2)}\n```"
    )
    cfg = types.GenerateContentConfig(
        system_instruction=ADVISOR_SYSTEM_PROMPT,
        response_mime_type="application/json",
        response_schema=SimulationVerdictAI,
        temperature=0.3,
    )
    try:
        verdict, used_model = _generate_structured_resilient(
            models=_pro_models(),
            contents=prompt,
            config=cfg,
            schema_cls=SimulationVerdictAI,
        )
        return verdict, "gemini", used_model, None
    except Exception as exc:
        logger.warning("Fallback en explain_simulation tras error Gemini: %s", exc)
        return (
            _fallback_explain_simulation(simulator_type, results),
            "fallback",
            "deterministic-fallback",
            f"Gemini no respondió en este intento ({str(exc)[:160]}). Te mostramos el resumen basado en tus números exactos.",
        )


def explain_market_prices(
    product_name: str,
    unit: str,
    stats: dict[str, Any],
    series: list[dict[str, Any]],
) -> tuple[MarketSummaryAI, str, str]:
    """
    Explica en lenguaje llano qué significa la evolución histórica de un precio agrario
    para las cuentas de una finca, sin adivinar precios futuros ni usar jerga económica.
    """
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        avg_p = stats.get("avg_price", 0)
        min_p = stats.get("min_price", 0)
        min_y = stats.get("min_year", "")
        max_p = stats.get("max_price", 0)
        max_y = stats.get("max_year", "")
        drop = stats.get("worst_year_drop_pct", 25)
        stab = stats.get("stability_label", "Sube y baja")
        return (
            MarketSummaryAI(
                titular=f"{product_name}: precio {stab.lower()} con media de {avg_p} {unit}",
                lectura=(
                    f"En los últimos años el precio ha rondado una media de {avg_p} {unit}, "
                    f"con su peor campaña en {min_y} ({min_p} {unit}) y su techo en {max_y} ({max_p} {unit})."
                ),
                para_decidir=(
                    f"Antes de hacer una inversión fija, comprueba en el simulador si aguantas "
                    f"una caída de al menos un {drop}% como la de tu peor año histórico."
                ),
            ),
            "fallback",
            "deterministic-template",
        )

    payload = {
        "producto": product_name,
        "unidad": unit,
        "estadisticas_exactas": stats,
        "serie_anual": series,
    }
    system = (
        "Eres un asesor agrícola cercano y prudente en España. "
        "Explica la serie histórica de precios usando SOLO los números exactos del JSON. "
        "PROHIBIDO predecir el precio futuro o usar jerga financiera ('volatilidad implícita', 'desviación típica'). "
        "Habla en lenguaje llano de campo para ayudar al agricultor a no hacerse cuentas solo con los años buenos."
    )
    cfg = types.GenerateContentConfig(
        system_instruction=system,
        response_mime_type="application/json",
        response_schema=MarketSummaryAI,
        temperature=0.3,
    )
    try:
        parsed, used_model = _generate_structured_resilient(
            models=_pro_models(),
            contents=f"Resume esta evolución histórica para el agricultor:\n```json\n{json.dumps(payload, ensure_ascii=False)}\n```",
            config=cfg,
            schema_cls=MarketSummaryAI,
        )
        return parsed, "gemini", used_model
    except Exception as exc:
        logger.warning("Fallback en explain_market_prices tras error Gemini: %s", exc)
        avg_p = stats.get("avg_price", 0)
        min_p = stats.get("min_price", 0)
        min_y = stats.get("min_year", "")
        max_p = stats.get("max_price", 0)
        max_y = stats.get("max_year", "")
        drop = stats.get("worst_year_drop_pct", 25)
        stab = stats.get("stability_label", "Sube y baja")
        return (
            MarketSummaryAI(
                titular=f"{product_name}: precio {stab.lower()} con media de {avg_p} {unit}",
                lectura=(
                    f"En los últimos años el precio ha rondado una media de {avg_p} {unit}, "
                    f"con su peor campaña en {min_y} ({min_p} {unit}) y su techo en {max_y} ({max_p} {unit})."
                ),
                para_decidir=(
                    f"Comprueba en Tus decisiones si tu explotación aguanta una caída de un {drop}% "
                    "como la del peor año histórico."
                ),
            ),
            "fallback",
            "deterministic-fallback",
        )


def _fallback_explain_crop_study(
    parcel_summary: dict[str, Any],
    focused_crop: dict[str, Any],
    top_recommendations: list[dict[str, Any]],
) -> SimulationVerdictAI:
    crop_name = focused_crop.get("name", "el cultivo seleccionado")
    parcel_name = parcel_summary.get("parcel_name", "tu parcela")
    ha = parcel_summary.get("hectares", 1)
    net_full = float(focused_crop.get("net_annual_full_total", 0))
    net_ha = float(focused_crop.get("net_annual_full_ha", 0))
    inv = float(focused_crop.get("initial_investment_total", 0))
    payback = focused_crop.get("payback_years")
    bad_yr = float(focused_crop.get("bad_year_net_total", 0))
    fit = focused_crop.get("agronomic_fit_score", 70)
    hours = focused_crop.get("family_hours_year_total", 0)
    top_names = ", ".join(c.get("name", "") for c in top_recommendations[:3] if c.get("name"))

    pb_txt = (
        f"recuperas la inversión de {inv:,.0f} € en unos {payback} años"
        if inv > 0 and payback is not None
        else f"requiere {inv:,.0f} € iniciales que tardarían más del horizonte elegido en recuperarse"
        if inv > 0
        else "no exige inversión fija de plantación y da cosecha desde el primer año"
    )
    red_checks = [
        c.get("detail", "")
        for c in (focused_crop.get("agronomic_checks") or [])
        if c.get("status") in ("rojo", "amarillo")
    ]
    risk_agro = f" Ojo al encaje de campo: {red_checks[0]}" if red_checks else ""

    return SimulationVerdictAI(
        titular=f"{crop_name} en {parcel_name}: {net_ha:,.0f} €/ha limpios (encaje {fit}/100)",
        pros=(
            f"En tus {ha} ha, {crop_name} estima unos {net_full:,.0f} € limpios al año en plena producción "
            f"({net_ha:,.0f} €/ha) con unas {hours} horas de trabajo familiar al año, y {pb_txt}."
        ),
        riesgos=(
            f"Si viene un mal año (-30% en ingresos de cosecha), el resultado bajaría a {bad_yr:,.0f} €.{risk_agro} "
            "Recuerda que los precios de lonja cambian cada campaña y los leñosos pasan varios años sin dar fruto."
        ),
        consejo_asesor=(
            f"Las opciones mejor puntuadas para esta parcela son: {top_names}. "
            "Antes de plantar o cambiar de cultivo, haz un análisis de suelo en laboratorio, confirma la disponibilidad "
            "real de agua/maquinaria en tu zona y pide dos presupuestos cerrados de vivero o servicios."
        ),
    )


def explain_crop_study(
    parcel_summary: dict[str, Any],
    focused_crop: dict[str, Any],
    top_recommendations: list[dict[str, Any]],
) -> tuple[SimulationVerdictAI, str, str, str | None]:
    """
    Traduce el estudio agronómico-financiero determinista a un veredicto claro,
    honesto y accionable en lenguaje de campo (sin jerga contable).
    """
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        return (
            _fallback_explain_crop_study(parcel_summary, focused_crop, top_recommendations),
            "fallback",
            "deterministic-template",
            "Configura GEMINI_API_KEY para explicaciones redactadas por Gemini.",
        )

    compact_payload = {
        "parcela": parcel_summary,
        "cultivo_analizado": {
            "nombre": focused_crop.get("name"),
            "encaje_agronomico_sobre_100": focused_crop.get("agronomic_fit_score"),
            "puntuacion_global_sobre_100": focused_crop.get("recommendation_score"),
            "veredicto_motor": focused_crop.get("verdict_label"),
            "rendimiento_kg_ha": focused_crop.get("expected_yield_kg_ha"),
            "precio_usado_eur_kg": focused_crop.get("price_eur_kg"),
            "dinero_limpio_plena_produccion_total_eur": focused_crop.get("net_annual_full_total"),
            "dinero_limpio_plena_produccion_eur_ha": focused_crop.get("net_annual_full_ha"),
            "inversion_inicial_eur": focused_crop.get("initial_investment_total"),
            "anos_recuperar_inversion": focused_crop.get("payback_years"),
            "anos_sin_cosecha": max(0, int(focused_crop.get("years_to_first_harvest", 1)) - 1),
            "resultado_ano_malo_eur": focused_crop.get("bad_year_net_total"),
            "horas_familiares_ano": focused_crop.get("family_hours_year_total"),
            "euros_por_hora_familiar": focused_crop.get("eur_per_family_hour"),
            "impacto_medios_propios_vs_ajenos": focused_crop.get("medios_comparison"),
            "chequeos_clima_suelo": focused_crop.get("agronomic_checks"),
        },
        "top_3_recomendados": [
            {
                "nombre": c.get("name"),
                "encaje_100": c.get("agronomic_fit_score"),
                "puntuacion_100": c.get("recommendation_score"),
                "limpio_anual_total_eur": c.get("net_annual_full_total"),
                "inversion_eur": c.get("initial_investment_total"),
                "payback_anos": c.get("payback_years"),
                "veredicto": c.get("verdict_label"),
            }
            for c in top_recommendations[:3]
        ],
    }

    system = (
        "Eres un ingeniero agrónomo y asesor económico independiente de AgroCopiloto en España. "
        "Hablas de tú a tú al agricultor en lenguaje llano, SIN jerga financiera ('VAN', 'TIR', 'EBITDA', 'CAPEX'). "
        "Usa EXCLUSIVAMENTE las cifras exactas del JSON recibido; NUNCA recalcules ni inventes cifras. "
        "Si el cultivo tiene bloqueos de agua, heladas, suelo o encharcamiento, o si otro cultivo del Top 3 encaja mejor "
        "con sus medios propios/ajenos y su horizonte, dilo claramente y sin rodeos. "
        "Responde en los 4 campos JSON: titular (máx 14 palabras), pros (dinero, encaje y ventaja de sus medios), "
        "riesgos (suelo, clima/heladas, años de espera y año malo) y consejo_asesor (pasos prácticos concretos antes de plantar)."
    )

    cfg = types.GenerateContentConfig(
        system_instruction=system,
        response_mime_type="application/json",
        response_schema=SimulationVerdictAI,
        temperature=0.35,
    )
    try:
        verdict, used_model = _generate_structured_resilient(
            models=_pro_models(),
            contents=(
                "Explica con claridad al agricultor este estudio de rentabilidad de cultivo en su parcela:\n"
                f"```json\n{json.dumps(compact_payload, ensure_ascii=False)}\n```"
            ),
            config=cfg,
            schema_cls=SimulationVerdictAI,
        )
        return verdict, "gemini", used_model, None
    except Exception as exc:
        logger.warning("Fallback en explain_crop_study tras error Gemini: %s", exc)
        return (
            _fallback_explain_crop_study(parcel_summary, focused_crop, top_recommendations),
            "fallback",
            "deterministic-fallback",
            f"Gemini no respondió en este intento ({str(exc)[:140]}). Te mostramos el resumen con tus números exactos.",
        )


# ==============================================================================
# EXTRACCIÓN MULTIMODAL PARA CUADERNO DIGITAL DE EXPLOTACIÓN (CUE · SIEX)
# ==============================================================================

CUE_EXTRACTION_PROMPT = """
Eres el asistente del Cuaderno Digital de Explotación Agrícola (CUE / SIEX) de AgroCopiloto en España.
Tu ÚNICA tarea es leer o escuchar un parte de campo (nota de voz, mensaje escrito o foto de etiqueta/envase de fitosanitario, saco de abono o albarán) y devolver un JSON estructurado listo para que el agricultor lo revise y guarde con un toque.

REGLAS ESTRICTAS:
1. Clasifica `entry_type` en uno de: `fitosanitario`, `fertilizacion`, `riego`, `cosecha`, `labor`.
2. Si ves una etiqueta de fitosanitario, extrae `product_name`, `mapa_reg_number` (nº de registro oficial MAPA), `active_substance`, `safety_days` (plazo de seguridad en días) si aparecen visibles.
3. Si es un abono (ej. "triple 15", "urea 46", "NAC 27", "8-15-15"), rellena `n_pct`, `p_pct`, `k_pct` según la fórmula que indique.
4. Si dice "hoy" o no menciona fecha, usa la fecha actual indicada en el contexto.
5. NO inventes datos que no estén en el texto/audio/foto; deja en null o "" lo que falte y anota brevemente en `notes` qué conviene revisar antes de guardar.
"""


def _heuristic_extract_cue(text: str, parcels: list[dict[str, Any]]) -> CueEntryExtractedAI:
    lower = text.lower()
    today_str = date.today().isoformat()

    if any(k in lower for k in ["sulfat", "cobre", "azufre", "herbicid", "fungicid", "insecticid", "glifosat", "mildiu", "oidio", "oídio", "plaga", "tratamiento", "fitosanit"]):
        etype = "fitosanitario"
    elif any(k in lower for k in ["abon", "urea", "triple 15", "nac", "estiercol", "estiércol", "purin", "purín", "fertiliz", "nitrato", "npk"]):
        etype = "fertilizacion"
    elif any(k in lower for k in ["rieg", "regad", "goteo", "m3", "metros cúbicos", "metros cubicos", "horas de riego"]):
        etype = "riego"
    elif any(k in lower for k in ["cosech", "vendimi", "recolec", "recogido", "kilos", "kg entregados", "cooperativa"]):
        etype = "cosecha"
    else:
        etype = "labor"

    parcel_match = ""
    crop_match = ""
    for p in parcels:
        if p["name"].lower() in lower:
            parcel_match = p["name"]
            crop_match = p["crop_type"]
            break

    ha_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:ha|hect[aá]reas?)", lower)
    ha_val = float(ha_m.group(1).replace(",", ".")) if ha_m else None

    cost_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:€|eur|euros)", lower)
    cost_val = float(cost_m.group(1).replace(",", ".")) if cost_m else None

    dose_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(kg/ha|l/ha|cc/hl|g/hl|kilos por hect|litros por hect)", lower)
    dose_val = float(dose_m.group(1).replace(",", ".")) if dose_m else None
    dose_unit = "l/ha" if (dose_m and "l" in dose_m.group(2)) else "kg/ha"

    water_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:m3|metros c[uú]bicos)", lower)
    water_val = float(water_m.group(1).replace(",", ".")) if (etype == "riego" and water_m) else None

    kg_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:kg|kilos)", lower)
    harvest_kg = float(kg_m.group(1).replace(",", ".")) if (etype == "cosecha" and kg_m) else None

    n_pct = p_pct = k_pct = None
    if "triple 15" in lower or "15-15-15" in lower:
        n_pct, p_pct, k_pct = 15.0, 15.0, 15.0
    elif "urea" in lower:
        n_pct, p_pct, k_pct = 46.0, 0.0, 0.0
    elif "nac 27" in lower or "nitrato am" in lower:
        n_pct, p_pct, k_pct = 27.0, 0.0, 0.0

    return CueEntryExtractedAI(
        entry_type=etype,  # type: ignore[arg-type]
        entry_date=today_str,
        parcel_name=parcel_match,
        crop_name=crop_match,
        treated_area_ha=ha_val,
        dose_value=dose_val,
        dose_unit=dose_unit,
        n_pct=n_pct,
        p_pct=p_pct,
        k_pct=k_pct,
        water_m3_ha=water_val,
        harvest_kg=harvest_kg,
        cost_eur=cost_val,
        notes=f"Extraído de tu mensaje: «{text[:180]}». Revisa el producto y nº de registro MAPA antes de guardar.",
    )


def extract_cue_entry_from_text(
    text: str, parcels: list[dict[str, Any]]
) -> tuple[CueEntryExtractedAI, str, str]:
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        return _heuristic_extract_cue(text, parcels), "fallback", "heuristic"

    prompt = (
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}\n\n"
        f"Parte de campo del agricultor:\n\"\"\"{text}\"\"\""
    )
    cfg = types.GenerateContentConfig(
        system_instruction=CUE_EXTRACTION_PROMPT,
        response_mime_type="application/json",
        response_schema=CueEntryExtractedAI,
        temperature=0.1,
    )
    try:
        parsed, used_model = _generate_structured_resilient(
            models=_fast_models(),
            contents=prompt,
            config=cfg,
            schema_cls=CueEntryExtractedAI,
        )
        return parsed, "gemini", used_model
    except Exception as exc:
        logger.warning("Fallback en extract_cue_entry_from_text: %s", exc)
        return _heuristic_extract_cue(text, parcels), "fallback", "heuristic-fallback"


def extract_cue_entry_from_media(
    content: bytes,
    mime_type: str,
    filename: str,
    parcels: list[dict[str, Any]],
    caption: str = "",
) -> tuple[CueEntryExtractedAI, str, str]:
    settings = get_settings()
    if not settings.has_valid_gemini_key:
        return _heuristic_extract_cue(caption or filename, parcels), "fallback", "heuristic"

    audio_silence_rule = (
        "\nIMPORTANTE: Si el audio está en silencio, solo contiene ruido ambiente o no se escucha ningún mensaje "
        "hablado inteligible (y no hay nota escrita), devuelve obligatoriamente `has_content = false` sin inventar datos."
        if mime_type.startswith("audio/") and not caption.strip()
        else ""
    )
    prompt = (
        f"Fecha de hoy: {date.today().isoformat()}\n"
        f"{_build_parcel_context(parcels)}\n"
        f"Archivo adjunto: {filename} ({mime_type})\n"
        f"Nota del agricultor: {caption or '(sin nota adicional)'}\n"
        f"Extrae los datos para el Cuaderno Digital de Explotación (CUE).{audio_silence_rule}"
    )
    part = types.Part.from_bytes(data=content, mime_type=mime_type)
    cfg = types.GenerateContentConfig(
        system_instruction=CUE_EXTRACTION_PROMPT,
        response_mime_type="application/json",
        response_schema=CueEntryExtractedAI,
        temperature=0.1,
    )
    try:
        parsed, used_model = _generate_structured_resilient(
            models=_fast_models(),
            contents=[part, prompt],
            config=cfg,
            schema_cls=CueEntryExtractedAI,
        )
        return parsed, "gemini", used_model
    except Exception as exc:
        logger.warning("Fallback en extract_cue_entry_from_media: %s", exc)
        return _heuristic_extract_cue(caption or filename, parcels), "fallback", "heuristic-fallback"


