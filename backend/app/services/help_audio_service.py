"""
Servicio de Ayuda por Audio para cada opción de AgroCopiloto.

Genera locuciones naturales en español de España usando Gemini 2.5 Flash TTS
y las almacena en caché persistente en disco (`/app/uploads/help_audio/`) con
hash del texto, de forma que cada sección se sintetiza una única vez y después
se sirve al instante sin consumir cuota ni latencia.
"""

from __future__ import annotations

import hashlib
import io
import logging
import os
import re
import threading
import wave
from pathlib import Path
from typing import Any

from google.genai import types

from app.core.config import get_settings
from app.services.ai_service import _get_gemini_client

logger = logging.getLogger(__name__)

TTS_MODEL = "gemini-2.5-flash-preview-tts"
TTS_VOICE = "Kore"
DEFAULT_SAMPLE_RATE = 24000

_SECTION_LOCKS: dict[str, threading.Lock] = {}
_LOCK_GUARD = threading.Lock()

HELP_SECTIONS: dict[str, dict[str, str]] = {
    "inicio": {
        "key": "inicio",
        "route": "/",
        "title": "Inicio",
        "script": (
            "Bienvenido a la pantalla de Inicio de AgroCopiloto. "
            "Aquí ves de un vistazo el tiempo actual en tu explotación, el semáforo para saber si es buen momento "
            "para sulfatar y las hectáreas totales. "
            "Justo debajo tienes el botón Dime, que sirve tanto para dictar una labor o gasto nuevo como para "
            "preguntar cualquier dato de tu explotación, por ejemplo qué fincas has arado este mes o cuántas horas "
            "llevas trabajadas. Si dictas una labor o gasto, podrás confirmarlo ahí mismo en un toque sin cambiar "
            "de pantalla. Debajo tienes los desplegables de cultivo, labor, finca y horas en tramos de media "
            "hora: al elegir tu cultivo entre vid, olivo, almendro, pistacho o cereal, la lista de labores se adapta "
            "automáticamente y se recuerda para la próxima sesión."
        ),
    },
    "cuentas": {
        "key": "cuentas",
        "route": "/cuentas",
        "title": "Cuentas (Ingresos y Gastos)",
        "script": (
            "En Cuentas llevas el seguimiento completo de todos tus ingresos y gastos en un solo lugar. "
            "Arriba ves el resumen de lo que entra, lo que sale y tu beneficio limpio, y puedes filtrar por año "
            "o por finca y exportar tus cuentas a Excel para la gestoría. "
            "En la pestaña Movimientos puedes buscar, filtrar, editar o borrar cualquier apunte y ver mes a mes "
            "en qué se va el dinero. En la pestaña Añadir ingreso o gasto puedes apuntar un cobro o gasto a mano "
            "en segundos, hacer una foto a una factura o PDF o subir una hoja de Excel. Y en Pendientes revisas "
            "y confirmas las facturas o notas antes de sumarlas a tus cuentas."
        ),
    },
    "buzon": {
        "key": "buzon",
        "route": "/cuentas",
        "title": "Cuentas (Ingresos y Gastos)",
        "script": (
            "En Cuentas llevas el seguimiento completo de todos tus ingresos y gastos en un solo lugar. "
            "Puedes apuntar un cobro o gasto a mano, hacer una foto a una factura o PDF o subir un Excel, "
            "revisar tus movimientos por año, finca o categoría y confirmar los apuntes pendientes."
        ),
    },
    "radiografia": {
        "key": "radiografia",
        "route": "/radiografia",
        "title": "Fincas",
        "script": (
            "En Fincas tienes organizada toda tu explotación en tres pestañas muy sencillas. "
            "En Parcelas y Mapa puedes importar tus recintos tocando directamente sobre el mapa satélite del SIGPAC "
            "o buscándolos por polígono y parcela, agrupar varias parcelas bajo un mismo nombre y consultar las "
            "cuentas o las labores y tratamientos de cada finca. "
            "En Horas y Perfil ves tu gráfica de horas reales trabajadas mes a mes frente a tus horas libres y "
            "puedes ajustar tus ahorros o exportar una copia de tus datos. "
            "Y en Tiempo y Lluvias tienes la previsión a siete días y el histórico de lluvias de los últimos diez años."
        ),
    },
    "cuaderno": {
        "key": "cuaderno",
        "route": "/cuaderno",
        "title": "Cuaderno de explotación",
        "script": (
            "En el Cuaderno ves directamente el listado de todas tus anotaciones de la campaña: labores confirmadas, "
            "tratamientos fitosanitarios, abonados, riegos y cosechas. "
            "Cuando necesites añadir un apunte técnico con número de registro MAPA, dosis, caldo o foto de etiqueta, "
            "pulsa en Nuevo apunte. Además, la aplicación controla los plazos de seguridad activos, calcula el balance "
            "de nitrógeno, fósforo, potasio y agua, vigila la caducidad de carnés ROPO y equipos ITEAF, y te permite "
            "imprimir en PDF o exportar a Excel y SIEX."
        ),
    },
    "planing": {
        "key": "planing",
        "route": "/planing",
        "title": "Planing mensual",
        "script": (
            "En Planing mensual ves el mes actual en formato calendario con todas las labores, tratamientos "
            "fitosanitarios, abonados, riegos y cosechas incorporados desde Inicio, Cuentas y el Cuaderno Digital, "
            "junto con las tareas que programes. "
            "Puedes cambiar de mes deslizando el calendario con el dedo a izquierda o derecha, o con las flechas "
            "superiores. Cada labor aparece representada por su propio icono en el día correspondiente, y al pulsar "
            "cualquier día se abre una ventana con el detalle completo y la opción de añadir o editar tareas."
        ),
    },
    "estudios": {
        "key": "estudios",
        "route": "/estudios",
        "title": "Estudio de cultivos",
        "script": (
            "En Estudio de cultivos puedes analizar qué cultivos encajan mejor y resultan más rentables en cualquiera "
            "de tus parcelas. "
            "Al elegir una finca, AgroCopiloto consulta automáticamente su clima histórico real y el tipo de suelo, "
            "te hace unas pocas preguntas prácticas sobre heladas, encharcamientos o agua disponible, y te presenta un "
            "ranking de cultivos recomendados con la inversión necesaria, los años para recuperarla, las horas de trabajo "
            "y un informe claro que puedes guardar o imprimir."
        ),
    },
    "simuladores": {
        "key": "simuladores",
        "route": "/simuladores",
        "title": "Tus decisiones",
        "script": (
            "En Tus decisiones puedes simular con tus propios números cuatro grandes decisiones del campo antes de "
            "comprometer dinero: mecanizar la recolección frente a cuadrilla, comprar maquinaria frente a alquilar, "
            "instalar o modernizar el riego con subvención, o cambiar y ampliar cultivo. "
            "Puedes escribir tu duda arriba con tus palabras o elegir directamente el simulador, ajustar las cifras "
            "y ver una comparación honesta con pros, riesgos y alternativas más conservadoras."
        ),
    },
    "precios": {
        "key": "precios",
        "route": "/precios",
        "title": "Precios agrarios",
        "script": (
            "En Precios agrarios puedes consultar la evolución histórica de los precios oficiales en origen de los "
            "principales productos agrícolas españoles, obtenidos de la Comisión Europea y Eurostat, como aceite de oliva, "
            "vino, trigo, cebada, maíz, almendra o pistacho. "
            "Puedes elegir el rango de años, comparar el precio actual frente a la media histórica y leer un resumen "
            "claro sobre la tendencia del mercado para ayudarte a decidir cuándo vender."
        ),
    },
    "admin": {
        "key": "admin",
        "route": "/admin",
        "title": "Administración",
        "script": (
            "En el panel de Administración puedes dar de alta, editar o eliminar empresas agrícolas y usuarios, "
            "asignar permisos de administrador o usuario normal, y cambiar rápidamente de empresa activa desde la barra "
            "superior para consultar o gestionar cada explotación por separado con sus datos completamente aislados."
        ),
    },
}


def _get_lock(section_key: str) -> threading.Lock:
    with _LOCK_GUARD:
        if section_key not in _SECTION_LOCKS:
            _SECTION_LOCKS[section_key] = threading.Lock()
        return _SECTION_LOCKS[section_key]


def _extract_sample_rate(mime_type: str | None) -> int:
    if not mime_type:
        return DEFAULT_SAMPLE_RATE
    m = re.search(r"rate=(\d+)", mime_type)
    if m:
        try:
            rate = int(m.group(1))
            if 8000 <= rate <= 96000:
                return rate
        except ValueError:
            pass
    return DEFAULT_SAMPLE_RATE


def pcm16_to_wav_bytes(pcm_bytes: bytes, sample_rate: int = DEFAULT_SAMPLE_RATE) -> bytes:
    """Envuelve audio PCM 16-bit mono sin cabecera en un archivo WAV estándar."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit signed little-endian (L16)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _cache_file_for_section(section_key: str, script: str) -> Path:
    settings = get_settings()
    digest = hashlib.sha256(f"{TTS_MODEL}:{TTS_VOICE}:{script}".encode("utf-8")).hexdigest()[:12]
    target_dir = settings.upload_path / "help_audio"
    target_dir.mkdir(parents=True, exist_ok=True)
    return target_dir / f"{section_key}_{digest}.wav"


def list_help_sections() -> list[dict[str, Any]]:
    return [
        {
            "key": meta["key"],
            "route": meta["route"],
            "title": meta["title"],
            "script": meta["script"],
            "audio_url": f"/api/help/audio/{meta['key']}",
        }
        for meta in HELP_SECTIONS.values()
    ]


def get_or_generate_help_audio(section_key: str) -> Path:
    """Devuelve el fichero WAV en caché para la sección o lo sintetiza con Gemini TTS."""
    key = (section_key or "").strip().lower()
    if key not in HELP_SECTIONS:
        raise KeyError(f"Sección de ayuda desconocida: {section_key}")

    meta = HELP_SECTIONS[key]
    script = meta["script"]
    target_path = _cache_file_for_section(key, script)

    if target_path.exists() and target_path.stat().st_size > 1000:
        return target_path

    lock = _get_lock(key)
    with lock:
        if target_path.exists() and target_path.stat().st_size > 1000:
            return target_path

        settings = get_settings()
        if not settings.has_valid_gemini_key:
            raise RuntimeError("GEMINI_API_KEY no configurada para generar el audio de ayuda.")

        prompt = (
            "Lee exactamente el siguiente texto en voz alta en español de España (castellano peninsular), "
            "con tono cercano, claro, tranquilo y natural, como un asesor agrícola explicando la aplicación "
            "a un agricultor. No añadas introducciones ni comentarios extra:\n\n"
            f"{script}"
        )

        cfg = types.GenerateContentConfig(
            response_modalities=["AUDIO"],
            speech_config=types.SpeechConfig(
                voice_config=types.VoiceConfig(
                    prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=TTS_VOICE)
                )
            ),
        )

        primary_vertex = settings.use_vertexai
        last_exc: Exception | None = None
        wav_bytes: bytes | None = None

        for use_vertex in (primary_vertex, not primary_vertex):
            try:
                client = _get_gemini_client(force_vertexai=use_vertex)
                response = client.models.generate_content(
                    model=TTS_MODEL,
                    contents=prompt,
                    config=cfg,
                )
                candidates = getattr(response, "candidates", None) or []
                if not candidates or not getattr(candidates[0], "content", None):
                    raise ValueError("Respuesta TTS sin contenido de audio.")
                parts = getattr(candidates[0].content, "parts", None) or []
                audio_part = next(
                    (p.inline_data for p in parts if getattr(p, "inline_data", None) and p.inline_data.data),
                    None,
                )
                if audio_part is None:
                    raise ValueError("No se encontró pista de audio en la respuesta TTS.")

                raw_data = bytes(audio_part.data)
                mime = (audio_part.mime_type or "").lower()
                if "wav" in mime and raw_data[:4] == b"RIFF":
                    wav_bytes = raw_data
                else:
                    rate = _extract_sample_rate(mime)
                    wav_bytes = pcm16_to_wav_bytes(raw_data, sample_rate=rate)
                break
            except Exception as exc:
                last_exc = exc
                logger.warning("Fallo generando audio de ayuda (%s, vertexai=%s): %s", key, use_vertex, exc)
                continue

        if wav_bytes is None:
            assert last_exc is not None
            raise last_exc

        # Limpiar versiones antiguas en caché de la misma sección y guardar de forma atómica
        for old_file in target_path.parent.glob(f"{key}_*.wav"):
            if old_file != target_path:
                try:
                    old_file.unlink()
                except OSError:
                    pass

        tmp_path = target_path.with_suffix(".wav.tmp")
        tmp_path.write_bytes(wav_bytes)
        os.replace(tmp_path, target_path)
        logger.info("Audio de ayuda generado y guardado en caché: %s (%d bytes)", target_path.name, len(wav_bytes))
        return target_path
