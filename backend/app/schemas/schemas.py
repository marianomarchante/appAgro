import re
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_password_strength(value: str) -> str:
    if len(value) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres.")
    if any(ch.isspace() for ch in value):
        raise ValueError("La contraseña no puede contener espacios.")
    if not re.search(r"[A-ZÁÉÍÓÚÜÑ]", value):
        raise ValueError("La contraseña debe incluir al menos una letra mayúscula.")
    if not re.search(r"[a-záéíóúüñ]", value):
        raise ValueError("La contraseña debe incluir al menos una letra minúscula.")
    if not re.search(r"\d", value):
        raise ValueError("La contraseña debe incluir al menos un número.")
    return value


# ==============================================================================
# EMPRESAS (MULTI-TENANT) Y USUARIOS / AUTENTICACIÓN
# ==============================================================================


class CompanyBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    nif: str = Field(..., min_length=4, max_length=30)
    address: str | None = Field(default=None, max_length=240)
    municipality: str | None = Field(default=None, max_length=120)
    province: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    phone: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    is_active: bool = True
    enable_crop_studies: bool = False
    enable_decisions: bool = False


class CompanyCreate(CompanyBase):
    seed_demo: bool = False


class CompanyUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    nif: str | None = Field(default=None, min_length=4, max_length=30)
    address: str | None = Field(default=None, max_length=240)
    municipality: str | None = Field(default=None, max_length=120)
    province: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    phone: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    is_active: bool | None = None
    enable_crop_studies: bool | None = None
    enable_decisions: bool | None = None


class CompanyOut(CompanyBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    users_count: int = 0
    parcels_count: int = 0
    created_at: datetime


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    full_name: str
    role: Literal["admin", "user"]
    company_id: int | None = None
    company_name: str | None = None
    company_nif: str | None = None
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime


class UserCreateAdmin(BaseModel):
    email: str = Field(..., min_length=4, max_length=180)
    full_name: str = Field(..., min_length=2, max_length=140)
    password: str = Field(..., min_length=8, max_length=120)
    role: Literal["admin", "user"] = "user"
    company_id: int | None = None
    is_active: bool = True

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)


class UserUpdateAdmin(BaseModel):
    email: str | None = Field(default=None, min_length=4, max_length=180)
    full_name: str | None = Field(default=None, min_length=2, max_length=140)
    password: str | None = Field(default=None, max_length=120)
    role: Literal["admin", "user"] | None = None
    company_id: int | None = None
    is_active: bool | None = None

    @field_validator("password")
    @classmethod
    def check_optional_password_strength(cls, v: str | None) -> str | None:
        if v is None or v == "":
            return None
        return _validate_password_strength(v)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=180)
    password: str = Field(..., min_length=1, max_length=120)


class InitialAdminSetupRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str = Field(..., min_length=4, max_length=180)
    password: str = Field(..., min_length=8, max_length=120)
    company_name: str = Field(default="Explotación Familiar Principal", min_length=2, max_length=160)
    company_nif: str = Field(default="B00000000", min_length=4, max_length=30)

    @field_validator("password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=120)
    new_password: str = Field(..., min_length=8, max_length=120)

    @field_validator("new_password")
    @classmethod
    def check_password_strength(cls, v: str) -> str:
        return _validate_password_strength(v)


# ==============================================================================
# PERFIL ECONÓMICO Y DE HORAS (FARM PROFILE)
# ==============================================================================


class FarmProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    farmer_name: str
    farm_name: str
    has_other_job: bool
    savings_eur: float
    annual_debts_eur: float
    free_hours_per_month: float
    peak_month: str
    monthly_hours_json: dict[str, float]


class FarmProfileUpdate(BaseModel):
    farmer_name: str | None = Field(default=None, min_length=1, max_length=80)
    farm_name: str | None = Field(default=None, min_length=1, max_length=120)
    has_other_job: bool | None = None
    savings_eur: float | None = Field(default=None, ge=0, le=10_000_000)
    annual_debts_eur: float | None = Field(default=None, ge=0, le=5_000_000)
    free_hours_per_month: float | None = Field(default=None, gt=0, le=400)
    peak_month: str | None = Field(default=None, max_length=20)
    monthly_hours_json: dict[str, float] | None = None


# ==============================================================================
# PARCELAS / CULTIVOS
# ==============================================================================


class ParcelBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    crop_type: str = Field(..., min_length=1, max_length=80)
    hectares: float = Field(..., gt=0, le=50000)
    irrigation_type: str = Field(default="secano", max_length=40)
    sigpac_ref: str | None = Field(default=None, max_length=64)
    sigpac_uso: str | None = Field(default=None, max_length=20)
    sigpac_slope_pct: float | None = Field(default=None, ge=0, le=100)
    sigpac_irrigation_coef: float | None = Field(default=None, ge=0, le=100)
    sigpac_geojson: dict[str, Any] | None = None
    notes: str | None = None


class ParcelCreate(ParcelBase):
    pass


class ParcelUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    crop_type: str | None = Field(default=None, min_length=1, max_length=80)
    hectares: float | None = Field(default=None, gt=0, le=50000)
    irrigation_type: str | None = Field(default=None, max_length=40)
    sigpac_ref: str | None = Field(default=None, max_length=64)
    sigpac_uso: str | None = Field(default=None, max_length=20)
    sigpac_slope_pct: float | None = Field(default=None, ge=0, le=100)
    sigpac_irrigation_coef: float | None = Field(default=None, ge=0, le=100)
    sigpac_geojson: dict[str, Any] | None = None
    notes: str | None = None


class ParcelGroupRenameRequest(BaseModel):
    parcel_ids: list[int] = Field(..., min_length=1)
    new_name: str = Field(..., min_length=1, max_length=120)


class ParcelOut(ParcelBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime


# ==============================================================================
# MOVIMIENTOS (TRANSACTIONS)
# ==============================================================================


CategoryLiteral = Literal[
    "semillas",
    "abono",
    "gasoil",
    "fitosanitarios",
    "agua",
    "maquinaria",
    "mano_de_obra",
    "arrendamiento",
    "seguro_agrario",
    "otros_gastos",
    "venta_cosecha",
    "subvencion_pac",
    "otros_ingresos",
]


class TransactionBase(BaseModel):
    tx_date: date
    concept: str = Field(..., min_length=1, max_length=240)
    tx_type: Literal["ingreso", "gasto"]
    category: CategoryLiteral
    amount: float = Field(..., ge=0)
    parcel_id: int | None = None
    status: Literal["pendiente", "confirmado"] = "confirmado"
    source: Literal["texto", "audio", "imagen", "pdf", "excel", "manual"] = "manual"
    is_estimated: bool = False
    labor_hours: float | None = Field(default=None, ge=0, le=5000)
    ai_confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    ai_notes: str | None = None


class TransactionCreate(TransactionBase):
    pass


class TransactionUpdate(BaseModel):
    tx_date: date | None = None
    concept: str | None = Field(default=None, min_length=1, max_length=240)
    tx_type: Literal["ingreso", "gasto"] | None = None
    category: CategoryLiteral | None = None
    amount: float | None = Field(default=None, ge=0)
    parcel_id: int | None = None
    status: Literal["pendiente", "confirmado"] | None = None
    is_estimated: bool | None = None
    labor_hours: float | None = Field(default=None, ge=0, le=5000)
    ai_notes: str | None = None


class TransactionOut(TransactionBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    parcel_name: str | None = None
    file_path: str | None = None
    original_filename: str | None = None
    raw_input: str | None = None
    created_at: datetime


# ==============================================================================
# INGESTA MULTIMODAL Y STRUCTURED OUTPUTS DE GEMINI
# ==============================================================================


class TextIngestRequest(BaseModel):
    text: str = Field(..., min_length=2, max_length=5000)


class ExtractedMovementAI(BaseModel):
    """Esquema JSON estricto que devuelve Gemini por cada movimiento o labor detectada."""

    fecha: str = Field(description="Fecha en formato YYYY-MM-DD. Si no consta, usar la fecha de hoy.")
    concepto: str = Field(description="Descripción clara y corta en español sin jerga contable.")
    tipo: Literal["ingreso", "gasto"] = Field(description="Si entra dinero es 'ingreso'; si sale es 'gasto'.")
    categoria: CategoryLiteral = Field(description="Categoría agrícola exacta de la lista permitida.")
    importe: float = Field(description="Importe total en euros (puede ser 0 si solo es un parte de horas propias).")
    parcela_o_cultivo: str = Field(
        description="Nombre exacto de la parcela del usuario si se menciona o deduce; si es general o no aplica, cadena vacía ''."
    )
    es_estimado: bool = Field(
        description="True si el agricultor da una cifra aproximada o a ojo; False si es factura o dato real."
    )
    horas_trabajo: float = Field(
        description="Horas totales de labor mencionadas (ej. 2 personas x 6 horas = 12), o 0 si no se mencionan horas."
    )
    confianza: float = Field(description="Confianza de la extracción entre 0.0 y 1.0.")
    nota_para_agricultor: str = Field(
        description="Pregunta corta y amable sobre lo que falta (ej. '¿Para qué parcela es?' o '¿Una de las personas era contratada?'), o cadena vacía ''."
    )


class ExtractedBatchAI(BaseModel):
    """Lote de movimientos extraídos de una nota, audio, factura o Excel."""

    movimientos: list[ExtractedMovementAI]
    resumen_corto: str = Field(
        description="Una frase breve confirmando qué se ha leído del documento o nota."
    )


class VoiceQueryMatchItemAI(BaseModel):
    """Elemento concreto devuelto por el asistente al responder una consulta sobre la explotación."""

    fecha: str = Field(default="", description="Fecha YYYY-MM-DD o periodo (ej. Diciembre 2026) si aplica.")
    finca: str = Field(default="", description="Nombre de la finca o 'General' si aplica.")
    titulo: str = Field(description="Título corto del registro o finca encontrada.")
    tipo: str = Field(
        default="labor",
        description="Tipo: labor, tratamiento, abonado, riego, cosecha, finca, gasto, ingreso o aviso.",
    )
    detalle: str = Field(default="", description="Detalle conciso (origen, producto, estado o hectáreas).")
    horas: float | None = Field(default=None, description="Horas asociadas si existen.")
    importe_eur: float | None = Field(default=None, description="Importe en euros si existe.")


class VoiceQueryAnswerAI(BaseModel):
    """Respuesta estructurada a una pregunta del agricultor sobre cualquier dato de su explotación."""

    pregunta_entendida: str = Field(description="Frase corta resumiendo lo que preguntó el agricultor.")
    respuesta_corta: str = Field(
        description="Respuesta directa, clara y en español de España basada únicamente en los datos reales."
    )
    fincas_destacadas: list[str] = Field(
        default_factory=list,
        description="Lista sin duplicados de nombres de fincas relevantes a la consulta.",
    )
    elementos: list[VoiceQueryMatchItemAI] = Field(
        default_factory=list,
        description="Registros o fincas exactas encontradas en los datos reales de la explotación.",
    )
    ruta_sugerida: str = Field(
        default="",
        description="Sección recomendada de la app: /planing, /cuaderno, /radiografia, /cuentas, /precios o '' si no aplica.",
    )
    texto_boton_ruta: str = Field(
        default="",
        description="Texto corto del botón hacia la sección recomendada (ej. 'Ver en Planing').",
    )


class VoiceUnifiedAI(BaseModel):
    """Respuesta unificada de Dime: decide si hay audio inteligible, consulta o registro."""

    modo: Literal["registro", "consulta", "sin_audio"] = Field(
        description=(
            "'sin_audio' si el audio está en silencio, solo hay ruido o no contiene ningún mensaje hablado entendible; "
            "'consulta' si pregunta/pide ver datos de la app; "
            "'registro' si apunta un gasto, cobro o labor nueva."
        )
    )
    resumen_corto: str = Field(description="Frase breve resumiendo la respuesta o lo apuntado.")
    movimientos: list[ExtractedMovementAI] = Field(default_factory=list)
    consulta: VoiceQueryAnswerAI | None = None


class IngestResponse(BaseModel):
    intent: Literal["registro", "consulta", "vacio"] = "registro"
    ai_mode: Literal["gemini", "fallback"]
    model_used: str
    summary: str
    warning: str | None = None
    transactions: list[TransactionOut] = Field(default_factory=list)
    query_answer: VoiceQueryAnswerAI | None = None


# ==============================================================================
# DECISIÓN CONVERSACIONAL ("TU NUEVA DECISIÓN")
# ==============================================================================


class DecisionParseRequest(BaseModel):
    question: str = Field(..., min_length=4, max_length=2000)


class DecisionParseAI(BaseModel):
    simulator_type: Literal[
        "mechanize_harvest",
        "machinery_vs_rent",
        "irrigation_investment",
        "crop_change_or_expansion",
    ]
    parcel_name_match: str = Field(description="Nombre exacto de la parcela mencionada o cadena vacía ''.")
    budget_eur: float = Field(description="Presupuesto o coste mencionado en euros, o 0 si no lo dijo.")
    savings_to_use_eur: float = Field(description="Ahorros que pondría de entrada si los mencionó, o 0.")
    hectares: float = Field(description="Hectáreas mencionadas, o 0 si no las dijo.")
    reply_intro: str = Field(
        description="Respuesta cercana de 1-2 frases confirmando lo que ya sabes de su finca para contestar."
    )
    missing_summary: str = Field(
        description="Frase breve explicando qué dato falta y qué supondrá la app si elige 'No lo sé'."
    )


# ==============================================================================
# SIMULADORES ECONÓMICOS (4 ESCENARIOS + 5 PREGUNTAS + EXPLICACIÓN IA)
# ==============================================================================


class MechanizeHarvestSimRequest(BaseModel):
    nombre_parcela: str = Field(default="La Vega", min_length=1, max_length=120)
    hectareas: float = Field(default=4.0, gt=0, le=50_000)
    coste_obra_inversion: float = Field(default=36000.0, gt=0, le=5_000_000)
    ahorros_que_pone: float = Field(default=12000.0, ge=0, le=5_000_000)
    ahorros_totales: float | None = Field(default=None, ge=0, le=10_000_000)
    anos_financiacion: int = Field(default=10, ge=0, le=25)
    interes_anual_pct: float = Field(default=4.5, ge=0, le=25)
    coste_actual_recoleccion_anual: float = Field(default=4480.0, ge=0, le=2_000_000)
    coste_maquina_anual: float = Field(default=1600.0, ge=0, le=2_000_000)
    coste_cuadrilla_completa_anual: float = Field(default=5880.0, ge=0, le=2_000_000)
    horas_mes_punta_actual: float = Field(default=90.0, ge=0, le=500)
    horas_mes_punta_cuadrilla: float = Field(default=40.0, ge=0, le=500)
    horas_mes_punta_maquina: float = Field(default=30.0, ge=0, le=500)
    horas_libres_mes: float | None = Field(default=None, gt=0, le=400)
    mes_punta: str = Field(default="Septiembre", max_length=30)
    horizonte_anos: int = Field(default=10, ge=1, le=30)
    caida_mal_ano_pct: float = Field(default=30.0, ge=0, le=80)
    ingreso_parcela_anual: float = Field(default=11200.0, ge=0, le=5_000_000)
    tasa_descuento_pct: float = Field(default=4.0, ge=0, le=20)
    save_history: bool = False


class MachinerySimRequest(BaseModel):
    precio_maquina: float = Field(..., gt=0, le=2_000_000)
    entrada: float = Field(default=0.0, ge=0)
    anos_financiacion: int = Field(default=5, ge=0, le=20)
    interes_anual_pct: float = Field(default=4.5, ge=0, le=25)
    hectareas_actuales: float = Field(..., gt=0, le=50_000)
    coste_alquiler_por_ha: float = Field(..., gt=0, le=10_000)
    mantenimiento_seguro_anual: float = Field(default=1200.0, ge=0, le=200_000)
    gasoil_propio_por_ha: float = Field(default=18.0, ge=0, le=2_000)
    horas_por_hectarea: float = Field(default=2.0, gt=0, le=50)
    vida_util_anos: int = Field(default=10, ge=1, le=30)
    valor_residual_pct: float = Field(default=20.0, ge=0, le=80)
    tasa_descuento_pct: float = Field(default=4.0, ge=0, le=20)
    save_history: bool = False


class IrrigationSimRequest(BaseModel):
    coste_instalacion: float = Field(..., gt=0, le=2_000_000)
    subvencion_pct: float = Field(default=30.0, ge=0, le=95)
    ahorro_anual_agua_luz: float = Field(default=1800.0, ge=0, le=500_000)
    aumento_cosecha_anual_eur: float = Field(default=3500.0, ge=0, le=2_000_000)
    coste_mantenimiento_anual: float = Field(default=400.0, ge=0, le=200_000)
    horizonte_anos: int = Field(default=15, ge=1, le=35)
    hectareas_afectadas: float = Field(default=10.0, gt=0, le=50_000)
    tasa_descuento_pct: float = Field(default=4.0, ge=0, le=20)
    save_history: bool = False


class CropChangeSimRequest(BaseModel):
    modo: Literal["cambio_cultivo", "ampliacion"] = "cambio_cultivo"
    parcel_id: int | None = None
    nombre_cultivo_actual: str = Field(default="Cultivo actual", min_length=1, max_length=120)
    hectareas_actuales: float = Field(..., gt=0, le=50_000)
    ingreso_actual_por_ha: float = Field(..., ge=0, le=100_000)
    coste_actual_por_ha: float = Field(..., ge=0, le=100_000)
    nombre_cultivo_nuevo: str = Field(default="Almendro Regadío", min_length=1, max_length=120)
    hectareas_objetivo: float = Field(..., gt=0, le=50_000)
    ingreso_nuevo_por_ha: float = Field(..., ge=0, le=100_000)
    coste_nuevo_por_ha: float = Field(..., ge=0, le=100_000)
    coste_implantacion_por_ha: float = Field(default=0.0, ge=0, le=100_000)
    anos_sin_produccion: int = Field(default=0, ge=0, le=8)
    horizonte_anos: int = Field(default=10, ge=1, le=30)
    tasa_descuento_pct: float = Field(default=4.0, ge=0, le=20)
    save_history: bool = False


class SimulationExplainRequest(BaseModel):
    simulator_type: Literal[
        "mechanize_harvest",
        "machinery_vs_rent",
        "irrigation_investment",
        "crop_change_or_expansion",
    ]
    inputs: dict[str, Any]
    results: dict[str, Any]


class SimulationVerdictAI(BaseModel):
    """Respuesta estructurada de Gemini en 3 párrafos sencillos sin jerga contable."""

    titular: str = Field(description="Frase corta de titular (máx 14 palabras) resumiendo el veredicto.")
    pros: str = Field(description="Párrafo 1: Lo positivo de esta decisión basado en los números exactos y horas.")
    riesgos: str = Field(description="Párrafo 2: Los riesgos, escenarios de mal año y lo que no está comprobado.")
    consejo_asesor: str = Field(description="Párrafo 3: Qué haría un buen asesor agrícola de confianza (sin empujar a invertir).")


class SimulationExplainResponse(BaseModel):
    ai_mode: Literal["gemini", "fallback"]
    model_used: str
    warning: str | None = None
    verdict: SimulationVerdictAI


class MarketExplainRequest(BaseModel):
    product_name: str
    unit: str
    stats: dict[str, Any]
    series: list[dict[str, Any]]


class MarketSummaryAI(BaseModel):
    titular: str = Field(description="Frase corta (máx 14 palabras) resumiendo cómo se ha movido este precio.")
    lectura: str = Field(description="Párrafo claro explicando los máximos, mínimos y estabilidad sin jerga.")
    para_decidir: str = Field(description="Consejo práctico sobre cómo usar esta serie al planificar inversiones o un mal año.")


# ==============================================================================
# ESTUDIO DE RENTABILIDAD DE CULTIVOS POR PARCELA (AGROCLIMA + SUELO + MEDIOS)
# ==============================================================================


class CropStudyAnalyzeRequest(BaseModel):
    parcel_id: int | None = None
    parcel_name: str = Field(default="Mi parcela", min_length=1, max_length=120)
    hectares: float = Field(..., gt=0, le=50_000)
    municipality: str = Field(default="", max_length=120)
    province: str = Field(default="", max_length=120)
    current_crop: str = Field(default="", max_length=120)
    slope_pct: float = Field(default=3.0, ge=0, le=60)

    # Clima ratificado
    elevation_m: int = Field(default=620, ge=0, le=3000)
    annual_rain_mm: int = Field(default=410, ge=50, le=3000)
    mean_temp_c: float = Field(default=15.2, ge=-5, le=35)
    abs_min_temp_c: float = Field(default=-6.0, ge=-30, le=15)
    frost_days_per_year: float = Field(default=25.0, ge=0, le=250)
    late_frost_days_per_year: float = Field(default=1.5, ge=0, le=60)
    hot_days_per_year: float = Field(default=35.0, ge=0, le=200)
    chilling_hours: int = Field(default=1000, ge=0, le=3500)
    annual_et0_mm: int = Field(default=1280, ge=300, le=2500)

    # Suelo ratificado
    soil_ph: float = Field(default=7.6, ge=3.5, le=10.0)
    texture_code: Literal[
        "franco",
        "franco_arcilloso",
        "arcilloso",
        "franco_arenoso",
        "arenoso",
        "limoso",
    ] = "franco"
    organic_matter_pct: float = Field(default=1.6, ge=0.1, le=20.0)
    drainage: Literal["bueno", "lento", "rapido"] = "bueno"

    # Agua, sistema y medios propios vs ajenos
    irrigation_mode: Literal["secano", "riego_apoyo", "regadio_completo"] = "secano"
    water_cost_eur_ha: float | None = Field(default=None, ge=0, le=5000)
    farming_system: Literal["convencional", "ecologico"] = "convencional"
    machinery_mode: Literal["propia", "mixta", "ajena"] = "propia"
    harvest_mode: Literal["propia", "ajena"] = "ajena"
    labor_mode: Literal["familiar", "mixta", "contratada"] = "familiar"

    # Tierra, horizonte y capital
    land_tenure: Literal["propia", "arrendada"] = "propia"
    annual_rent_eur_ha: float = Field(default=0.0, ge=0, le=5000)
    horizon_years: int = Field(default=10, ge=3, le=15)
    max_initial_budget_eur: float | None = Field(default=None, ge=0, le=10_000_000)

    # Respuestas a preguntas de campo específicas
    frost_pocket: Literal["si", "no", "no_se"] = "no_se"
    waterlogging: Literal["si", "no", "no_se"] = "no_se"
    shallow_stony_soil: Literal["profundo", "medio", "somero"] = "medio"
    mechanizable: Literal["si", "parcial", "no"] = "si"
    water_security: Literal["segura", "limitada", "no_se"] = "segura"

    # Cultivo objetivo opcional (None = ranking completo para recomendar los mejores)
    target_crop_key: str | None = Field(default=None, max_length=60)
    custom_price_eur_kg: float | None = Field(default=None, gt=0, le=200)
    save_history: bool = False


class CropStudyExplainRequest(BaseModel):
    parcel_summary: dict[str, Any]
    focused_crop: dict[str, Any]
    top_recommendations: list[dict[str, Any]]


# ==============================================================================
# CUADERNO DIGITAL DE EXPLOTACIÓN AGRÍCOLA (CUE · ANEXO V SIEX)
# ==============================================================================


class CueConfigUpdate(BaseModel):
    rea_code: str | None = Field(default=None, max_length=60)
    campaign_year: int = Field(default=2026, ge=2020, le=2035)
    advisor_name: str | None = Field(default=None, max_length=140)
    advisor_ropo: str | None = Field(default=None, max_length=60)
    integrated_pest_mgmt: bool = True


class CueApplicatorCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    nif: str | None = Field(default=None, max_length=30)
    ropo_number: str = Field(..., min_length=2, max_length=60)
    ropo_level: Literal["basico", "cualificado", "fumigador", "piloto"] = "cualificado"
    ropo_expiry: date | None = None
    is_default: bool = False


class CueEquipmentCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    equipment_type: Literal[
        "atomizador",
        "pulverizador_hidraulico",
        "espolvoreador",
        "abonadora",
        "riego_fertirrigacion",
        "otro",
    ] = "atomizador"
    roma_number: str | None = Field(default=None, max_length=60)
    iteaf_last_date: date | None = None
    iteaf_next_date: date | None = None
    is_default: bool = False


class CueEntryCreate(BaseModel):
    entry_type: Literal["fitosanitario", "fertilizacion", "riego", "cosecha", "labor"]
    entry_date: date
    parcel_id: int | None = None
    sigpac_ref: str | None = Field(default=None, max_length=64)
    crop_name: str | None = Field(default=None, max_length=100)
    treated_area_ha: float | None = Field(default=None, gt=0, le=50_000)

    product_name: str | None = Field(default=None, max_length=160)
    mapa_reg_number: str | None = Field(default=None, max_length=40)
    active_substance: str | None = Field(default=None, max_length=160)
    pest_target: str | None = Field(default=None, max_length=140)
    dose_value: float | None = Field(default=None, ge=0, le=100_000)
    dose_unit: str | None = Field(default="kg/ha", max_length=30)
    broth_volume_l_ha: float | None = Field(default=None, ge=0, le=10_000)
    safety_days: int | None = Field(default=None, ge=0, le=365)
    applicator_id: int | None = None
    equipment_id: int | None = None

    fertilizer_type: str | None = Field(default=None, max_length=60)
    n_pct: float | None = Field(default=None, ge=0, le=100)
    p_pct: float | None = Field(default=None, ge=0, le=100)
    k_pct: float | None = Field(default=None, ge=0, le=100)

    water_m3_ha: float | None = Field(default=None, ge=0, le=50_000)
    irrigation_system: str | None = Field(default=None, max_length=40)

    harvest_kg: float | None = Field(default=None, ge=0, le=50_000_000)
    harvest_destination: str | None = Field(default=None, max_length=140)
    batch_lot: str | None = Field(default=None, max_length=80)

    cost_eur: float | None = Field(default=None, ge=0, le=5_000_000)
    create_transaction: bool = False
    capture_weather: bool = True
    source: Literal["manual", "voz", "foto"] = "manual"
    notes: str | None = None


class CueTextExtractRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=3000)


class CueEntryExtractedAI(BaseModel):
    """Estructura extraída por Gemini desde nota de voz, texto o foto de envase/albarán."""

    has_content: bool = Field(
        default=True,
        description="False únicamente si es un audio en silencio, con solo ruido o sin ningún mensaje hablado entendible.",
    )
    entry_type: Literal["fitosanitario", "fertilizacion", "riego", "cosecha", "labor"]
    entry_date: str = Field(description="Fecha en formato YYYY-MM-DD (si dice hoy, usar fecha actual).")
    parcel_name: str = Field(default="", description="Nombre de la parcela mencionada si coincide con alguna.")
    crop_name: str = Field(default="", description="Cultivo mencionado.")
    treated_area_ha: float | None = Field(default=None, description="Superficie tratada en hectáreas.")
    product_name: str = Field(default="", description="Nombre comercial del fitosanitario o abono.")
    mapa_reg_number: str = Field(default="", description="Número de registro MAPA si aparece en la etiqueta.")
    active_substance: str = Field(default="", description="Materia activa si aparece.")
    pest_target: str = Field(default="", description="Plaga, enfermedad o mala hierba combatida.")
    dose_value: float | None = Field(default=None, description="Dosis numérica aplicada.")
    dose_unit: str = Field(default="kg/ha", description="Unidad de dosis (kg/ha, l/ha, cc/hl, kg).")
    broth_volume_l_ha: float | None = Field(default=None, description="Caldo en litros por hectárea.")
    safety_days: int | None = Field(default=None, description="Plazo de seguridad en días si se menciona.")
    fertilizer_type: str = Field(default="", description="mineral, organico, estiercol_purin o fertirrigacion.")
    n_pct: float | None = Field(default=None, description="Porcentaje Nitrógeno (N) si es abono.")
    p_pct: float | None = Field(default=None, description="Porcentaje Fósforo (P2O5) si es abono.")
    k_pct: float | None = Field(default=None, description="Porcentaje Potasio (K2O) si es abono.")
    water_m3_ha: float | None = Field(default=None, description="Volumen de riego en m3/ha si es riego.")
    harvest_kg: float | None = Field(default=None, description="Kilos recolectados si es cosecha.")
    harvest_destination: str = Field(default="", description="Cooperativa o comprador si es cosecha.")
    cost_eur: float | None = Field(default=None, description="Importe económico en euros si lo menciona.")
    notes: str = Field(default="", description="Resumen breve o aclaración para que el agricultor revise.")


# ==============================================================================
# PLANING MENSUAL DE LABORES Y TRATAMIENTOS
# ==============================================================================

PlannedTaskKind = Literal["labor", "tratamiento", "abonado", "riego", "cosecha"]
PlannedTaskStatus = Literal["pendiente", "en_curso", "hecha", "cancelada"]


class PlannedTaskCreate(BaseModel):
    campaign_year: int = Field(..., ge=2020, le=2040)
    month: int = Field(..., ge=1, le=12)
    planned_day: int | None = Field(default=None, ge=1, le=31)
    task_kind: PlannedTaskKind = "labor"
    title: str = Field(..., min_length=2, max_length=180)
    parcel_id: int | None = None
    parcel_group_name: str | None = Field(default=None, max_length=140)
    estimated_hours: float | None = Field(default=None, ge=0, le=1000)
    product_or_detail: str | None = Field(default=None, max_length=200)
    status: PlannedTaskStatus = "pendiente"
    notes: str | None = Field(default=None, max_length=2000)


class PlannedTaskUpdate(BaseModel):
    campaign_year: int | None = Field(default=None, ge=2020, le=2040)
    month: int | None = Field(default=None, ge=1, le=12)
    planned_day: int | None = Field(default=None, ge=1, le=31)
    task_kind: PlannedTaskKind | None = None
    title: str | None = Field(default=None, min_length=2, max_length=180)
    parcel_id: int | None = None
    parcel_group_name: str | None = Field(default=None, max_length=140)
    clear_parcel: bool = False
    estimated_hours: float | None = Field(default=None, ge=0, le=1000)
    product_or_detail: str | None = Field(default=None, max_length=200)
    status: PlannedTaskStatus | None = None
    notes: str | None = Field(default=None, max_length=2000)


class PlanningSuggestRequest(BaseModel):
    campaign_year: int = Field(..., ge=2020, le=2040)
    parcel_group_name: str | None = Field(default=None, max_length=140)



