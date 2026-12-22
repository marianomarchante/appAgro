"""
Motor Determinista de Estudios de Rentabilidad de Cultivos por Parcela.

REGLA DE ORO:
Todos los cálculos agronómicos (encaje por clima, horas frío, heladas, pH, textura,
drenaje, pendiente y agua) y todos los cálculos económicos (ingresos con precios
oficiales reales de market_prices.py, costes ajustados por medios propios vs ajenos,
flujo de caja a 10–15 años, payback y escenario de año malo) se ejecutan en Python
determinista. La IA (Gemini) NUNCA calcula ni modifica ninguna cifra.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any

import numpy as np

from app.services.market_prices import MARKET_CATALOG, get_market_price_evolution


@dataclass
class CropStudyInput:
    # Datos de la parcela
    parcel_name: str
    hectares: float
    municipality: str = ""
    province: str = ""
    current_crop: str = ""
    slope_pct: float = 3.0

    # Clima ratificado por el agricultor (pre-rellenado de Open-Meteo 5 años)
    elevation_m: int = 620
    annual_rain_mm: int = 410
    mean_temp_c: float = 15.2
    abs_min_temp_c: float = -6.0
    frost_days_per_year: float = 25.0
    late_frost_days_per_year: float = 1.5
    hot_days_per_year: float = 35.0
    chilling_hours: int = 1000
    annual_et0_mm: int = 1280

    # Suelo ratificado por el agricultor (pre-rellenado de ISRIC SoilGrids)
    soil_ph: float = 7.6
    texture_code: str = "franco"  # franco, franco_arcilloso, arcilloso, franco_arenoso, arenoso, limoso
    organic_matter_pct: float = 1.6
    drainage: str = "bueno"  # bueno, lento, rapido

    # Agua y explotación
    irrigation_mode: str = "secano"  # secano, riego_apoyo, regadio_completo
    water_cost_eur_ha: float | None = None  # opcional: override del agricultor
    farming_system: str = "convencional"  # convencional, ecologico

    # Medios propios vs ajenos (pregunta clave del usuario)
    machinery_mode: str = "propia"  # propia, mixta, ajena
    harvest_mode: str = "ajena"  # propia, ajena
    labor_mode: str = "familiar"  # familiar, mixta, contratada

    # Tierra, horizonte y presupuesto
    land_tenure: str = "propia"  # propia, arrendada
    annual_rent_eur_ha: float = 0.0
    horizon_years: int = 10
    max_initial_budget_eur: float | None = None

    # Preguntas de campo específicas (ratificación fina)
    frost_pocket: str = "no_se"  # si, no, no_se
    waterlogging: str = "no_se"  # si, no, no_se
    shallow_stony_soil: str = "medio"  # profundo, medio, somero
    mechanizable: str = "si"  # si, parcial, no
    water_security: str = "segura"  # segura, limitada, no_se

    # Estudio dirigido a un cultivo concreto (None = comparar todos y proponer los mejores)
    target_crop_key: str | None = None
    # Override opcional de precio por el agricultor (€/kg) si estudia un cultivo concreto
    custom_price_eur_kg: float | None = None
    # Si se consultan precios en vivo (True) o solo referencia rápida
    use_live_prices: bool = True


# ==============================================================================
# CATÁLOGO AGRONÓMICO Y ECONÓMICO DE REFERENCIA ESPAÑA (12 CULTIVOS CLAVE)
# Referencias técnicas orientativas MAPA / ITAP / IRIAF (todas auditables)
# ==============================================================================

CROP_PROFILES: list[dict[str, Any]] = [
    {
        "key": "pistacho",
        "name": "Pistacho",
        "group": "lenoso",
        "group_label": "Leñoso (fruto seco)",
        "market_key": "pistacho",
        "unit_divisor": 1.0,
        "price_realization": 0.84,  # mezcla realista abierto + cerrado/vacío en secadero
        "fallback_price_eur_kg": 7.15,
        "eco_price_premium": 1.22,
        "yield_kg_ha": {"secano": 950.0, "riego_apoyo": 1550.0, "regadio_completo": 2050.0},
        "ramp_up": [0.0, 0.0, 0.0, 0.0, 0.15, 0.40, 0.70, 0.90, 1.0],  # año 1..9+
        "setup_cost_ha": {"secano": 4800.0, "riego_apoyo": 6900.0, "regadio_completo": 7400.0},
        "pac_aid_ha": 180.0,
        "eco_aid_ha": 240.0,
        "costs_ha": {
            "insumos": 380.0,
            "laboreo_propio": 190.0,
            "laboreo_ajeno": 410.0,
            "recoleccion_propia": 260.0,
            "recoleccion_ajena": 620.0,
            "mano_obra_contratada": 480.0,  # poda formación/producción + injerto/manejo
            "agua_apoyo": 220.0,
            "agua_completo": 420.0,
            "seguro_otros": 240.0,
        },
        "family_hours_ha": {"laboreo": 14.0, "recoleccion": 16.0, "manejo": 32.0},
        "agronomy": {
            "ph_min": 6.8,
            "ph_max": 8.6,
            "min_rain_secano": 300,
            "min_chilling_hours": 650,
            "max_chilling_hours": 2400,
            "late_frost_sensitivity": "media",  # floración más tardía que almendro
            "waterlogging_sensitivity": "muy_alta",
            "max_slope_mech": 14.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arenoso", "franco_arcilloso"],
            "cold_tolerance_c": -12.0,
            "heat_bonus": True,
        },
        "summary_note": "Muy rentable a medio-largo plazo en zonas continentales con frío invernal y verano caluroso; exige paciencia (5-7 años) y suelo que no se encharque.",
    },
    {
        "key": "almendro",
        "name": "Almendro (floración tardía)",
        "group": "lenoso",
        "group_label": "Leñoso (fruto seco)",
        "market_key": "almendra",
        "unit_divisor": 1.0,
        "price_realization": 1.0,  # precio en grano/pepita; rendimientos abajo ya en grano
        "fallback_price_eur_kg": 4.45,
        "eco_price_premium": 1.25,
        "yield_kg_ha": {"secano": 420.0, "riego_apoyo": 1050.0, "regadio_completo": 1750.0},
        "ramp_up": [0.0, 0.0, 0.25, 0.65, 0.90, 1.0],
        "setup_cost_ha": {"secano": 3200.0, "riego_apoyo": 5400.0, "regadio_completo": 6200.0},
        "pac_aid_ha": 180.0,
        "eco_aid_ha": 240.0,
        "costs_ha": {
            "insumos": 420.0,
            "laboreo_propio": 180.0,
            "laboreo_ajeno": 390.0,
            "recoleccion_propia": 230.0,
            "recoleccion_ajena": 520.0,
            "mano_obra_contratada": 390.0,
            "agua_apoyo": 260.0,
            "agua_completo": 580.0,
            "seguro_otros": 230.0,
        },
        "family_hours_ha": {"laboreo": 14.0, "recoleccion": 14.0, "manejo": 26.0},
        "agronomy": {
            "ph_min": 6.5,
            "ph_max": 8.5,
            "min_rain_secano": 320,
            "min_chilling_hours": 350,
            "max_chilling_hours": 2200,
            "late_frost_sensitivity": "muy_alta",
            "waterlogging_sensitivity": "alta",
            "max_slope_mech": 14.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arenoso", "franco_arcilloso"],
            "cold_tolerance_c": -10.0,
            "heat_bonus": False,
        },
        "summary_note": "Entra en producción antes que el pistacho (año 3-4) y con menos inversión, pero el principal riesgo son las heladas de primavera y el precio variable de la pepita.",
    },
    {
        "key": "olivar_intensivo",
        "name": "Olivar intensivo (1 pie)",
        "group": "lenoso",
        "group_label": "Leñoso (olivar)",
        "market_key": "aceituna_almazara",
        "unit_divisor": 1.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.90,
        "eco_price_premium": 1.15,
        "yield_kg_ha": {"secano": 3200.0, "riego_apoyo": 6200.0, "regadio_completo": 8800.0},
        "ramp_up": [0.0, 0.0, 0.25, 0.60, 0.85, 1.0],
        "setup_cost_ha": {"secano": 3100.0, "riego_apoyo": 5200.0, "regadio_completo": 5800.0},
        "pac_aid_ha": 240.0,
        "eco_aid_ha": 230.0,
        "costs_ha": {
            "insumos": 450.0,
            "laboreo_propio": 200.0,
            "laboreo_ajeno": 430.0,
            "recoleccion_propia": 420.0,
            "recoleccion_ajena": 960.0,
            "mano_obra_contratada": 480.0,
            "agua_apoyo": 240.0,
            "agua_completo": 480.0,
            "seguro_otros": 210.0,
        },
        "family_hours_ha": {"laboreo": 15.0, "recoleccion": 28.0, "manejo": 28.0},
        "agronomy": {
            "ph_min": 6.0,
            "ph_max": 8.6,
            "min_rain_secano": 330,
            "min_chilling_hours": 250,
            "max_chilling_hours": 1800,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "media",
            "max_slope_mech": 16.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arcilloso", "franco_arenoso", "limoso"],
            "cold_tolerance_c": -8.0,
            "heat_bonus": False,
        },
        "summary_note": "Muy resistente a sequía y heladas primaverales; buena rentabilidad estable y gran respuesta al riego de apoyo.",
    },
    {
        "key": "olivar_seto",
        "name": "Olivar en seto (superintensivo)",
        "group": "lenoso",
        "group_label": "Leñoso (olivar)",
        "market_key": "aceituna_almazara",
        "unit_divisor": 1.0,
        "price_realization": 0.96,
        "fallback_price_eur_kg": 0.90,
        "eco_price_premium": 1.14,
        "yield_kg_ha": {"secano": 3600.0, "riego_apoyo": 7800.0, "regadio_completo": 11200.0},
        "ramp_up": [0.0, 0.25, 0.70, 0.95, 1.0],
        "setup_cost_ha": {"secano": 6800.0, "riego_apoyo": 9200.0, "regadio_completo": 9800.0},
        "pac_aid_ha": 240.0,
        "eco_aid_ha": 230.0,
        "costs_ha": {
            "insumos": 680.0,
            "laboreo_propio": 210.0,
            "laboreo_ajeno": 460.0,
            "recoleccion_propia": 260.0,
            "recoleccion_ajena": 540.0,  # cabalgante rápida y barata
            "mano_obra_contratada": 290.0,
            "agua_apoyo": 320.0,
            "agua_completo": 640.0,
            "seguro_otros": 280.0,
        },
        "family_hours_ha": {"laboreo": 14.0, "recoleccion": 8.0, "manejo": 18.0},
        "agronomy": {
            "ph_min": 6.2,
            "ph_max": 8.5,
            "min_rain_secano": 480,
            "min_chilling_hours": 250,
            "max_chilling_hours": 1700,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "media",
            "max_slope_mech": 9.0,
            "needs_irrigation": True,  # muy recomendable riego
            "preferred_textures": ["franco", "franco_arcilloso", "franco_arenoso"],
            "cold_tolerance_c": -7.0,
            "heat_bonus": False,
        },
        "summary_note": "Ahorra muchísima mano de obra gracias a la cosechadora cabalgante y entra pronto en cosecha (año 3), pero exige inversión alta, terreno llano y riego.",
    },
    {
        "key": "vinedo_espaldera",
        "name": "Viñedo en espaldera",
        "group": "lenoso",
        "group_label": "Leñoso (viñedo)",
        "market_key": "uva_vinificacion",
        "unit_divisor": 1.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.44,
        "eco_price_premium": 1.15,
        "yield_kg_ha": {"secano": 6200.0, "riego_apoyo": 10500.0, "regadio_completo": 13500.0},
        "ramp_up": [0.0, 0.0, 0.45, 0.85, 1.0],
        "setup_cost_ha": {"secano": 7500.0, "riego_apoyo": 9600.0, "regadio_completo": 10200.0},
        "pac_aid_ha": 170.0,
        "eco_aid_ha": 220.0,
        "costs_ha": {
            "insumos": 480.0,
            "laboreo_propio": 230.0,
            "laboreo_ajeno": 480.0,
            "recoleccion_propia": 210.0,
            "recoleccion_ajena": 430.0,  # vendimiadora mecánica
            "mano_obra_contratada": 560.0,  # poda + despunte/verde
            "agua_apoyo": 230.0,
            "agua_completo": 440.0,
            "seguro_otros": 240.0,
        },
        "family_hours_ha": {"laboreo": 18.0, "recoleccion": 10.0, "manejo": 38.0},
        "agronomy": {
            "ph_min": 5.8,
            "ph_max": 8.6,
            "min_rain_secano": 300,
            "min_chilling_hours": 200,
            "max_chilling_hours": 2400,
            "late_frost_sensitivity": "alta",
            "waterlogging_sensitivity": "media",
            "max_slope_mech": 12.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arenoso", "franco_arcilloso"],
            "cold_tolerance_c": -14.0,
            "heat_bonus": False,
        },
        "summary_note": "Permite vendimia mecánica rápida y buena producción con riego de apoyo; requiere autorización de plantación de viñedo y vigilar el precio de la uva en tu zona.",
    },
    {
        "key": "vinedo_vaso",
        "name": "Viñedo tradicional en vaso",
        "group": "lenoso",
        "group_label": "Leñoso (viñedo)",
        "market_key": "uva_vinificacion",
        "unit_divisor": 1.0,
        "price_realization": 1.04,  # ligero plus calidad en ciertas DO
        "fallback_price_eur_kg": 0.44,
        "eco_price_premium": 1.16,
        "yield_kg_ha": {"secano": 5200.0, "riego_apoyo": 7400.0, "regadio_completo": 8600.0},
        "ramp_up": [0.0, 0.0, 0.35, 0.75, 1.0],
        "setup_cost_ha": {"secano": 4200.0, "riego_apoyo": 6000.0, "regadio_completo": 6500.0},
        "pac_aid_ha": 170.0,
        "eco_aid_ha": 220.0,
        "costs_ha": {
            "insumos": 340.0,
            "laboreo_propio": 210.0,
            "laboreo_ajeno": 440.0,
            "recoleccion_propia": 360.0,
            "recoleccion_ajena": 890.0,  # vendimia manual por cuadrilla
            "mano_obra_contratada": 520.0,
            "agua_apoyo": 180.0,
            "agua_completo": 320.0,
            "seguro_otros": 190.0,
        },
        "family_hours_ha": {"laboreo": 17.0, "recoleccion": 42.0, "manejo": 36.0},
        "agronomy": {
            "ph_min": 5.8,
            "ph_max": 8.6,
            "min_rain_secano": 280,
            "min_chilling_hours": 200,
            "max_chilling_hours": 2400,
            "late_frost_sensitivity": "alta",
            "waterlogging_sensitivity": "media",
            "max_slope_mech": 20.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arenoso", "franco_arcilloso"],
            "cold_tolerance_c": -14.0,
            "heat_bonus": False,
        },
        "summary_note": "Menos inversión inicial y aguanta bien el secano duro y las laderas, pero exige muchas horas o cuadrilla cara en vendimia.",
    },
    {
        "key": "trigo_blando",
        "name": "Trigo blando",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (cereal)",
        "market_key": "trigo_blando",
        "unit_divisor": 1000.0,  # €/t -> €/kg
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.23,
        "eco_price_premium": 1.32,
        "yield_kg_ha": {"secano": 2900.0, "riego_apoyo": 4900.0, "regadio_completo": 6400.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 185.0,
        "eco_aid_ha": 165.0,
        "costs_ha": {
            "insumos": 285.0,
            "laboreo_propio": 125.0,
            "laboreo_ajeno": 265.0,
            "recoleccion_propia": 55.0,
            "recoleccion_ajena": 95.0,
            "mano_obra_contratada": 60.0,
            "agua_apoyo": 160.0,
            "agua_completo": 320.0,
            "seguro_otros": 65.0,
        },
        "family_hours_ha": {"laboreo": 7.0, "recoleccion": 2.0, "manejo": 3.0},
        "agronomy": {
            "ph_min": 6.0,
            "ph_max": 8.4,
            "min_rain_secano": 340,
            "min_chilling_hours": 100,
            "max_chilling_hours": 3000,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "baja",
            "max_slope_mech": 14.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arcilloso", "limoso", "arcilloso"],
            "cold_tolerance_c": -16.0,
            "heat_bonus": False,
        },
        "summary_note": "Cosecha desde el primer año sin inversión fija y muy pocas horas de trabajo; margen ajustado por hectárea pero alta liquidez y bajo riesgo.",
    },
    {
        "key": "cebada",
        "name": "Cebada",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (cereal)",
        "market_key": "cebada",
        "unit_divisor": 1000.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.21,
        "eco_price_premium": 1.30,
        "yield_kg_ha": {"secano": 3100.0, "riego_apoyo": 5000.0, "regadio_completo": 6200.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 185.0,
        "eco_aid_ha": 165.0,
        "costs_ha": {
            "insumos": 255.0,
            "laboreo_propio": 120.0,
            "laboreo_ajeno": 255.0,
            "recoleccion_propia": 55.0,
            "recoleccion_ajena": 95.0,
            "mano_obra_contratada": 55.0,
            "agua_apoyo": 140.0,
            "agua_completo": 280.0,
            "seguro_otros": 60.0,
        },
        "family_hours_ha": {"laboreo": 6.5, "recoleccion": 2.0, "manejo": 3.0},
        "agronomy": {
            "ph_min": 6.2,
            "ph_max": 8.6,
            "min_rain_secano": 290,
            "min_chilling_hours": 100,
            "max_chilling_hours": 3000,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "baja",
            "max_slope_mech": 15.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arcilloso", "franco_arenoso", "limoso"],
            "cold_tolerance_c": -15.0,
            "heat_bonus": False,
        },
        "summary_note": "El cereal más seguro en secanos áridos y suelos calizos de España; ciclo más corto que el trigo y menores gastos de siembra.",
    },
    {
        "key": "avena",
        "name": "Avena",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (cereal)",
        "market_key": "avena",
        "unit_divisor": 1000.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.195,
        "eco_price_premium": 1.38,  # gran demanda en ecológico
        "yield_kg_ha": {"secano": 2650.0, "riego_apoyo": 4100.0, "regadio_completo": 5000.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 185.0,
        "eco_aid_ha": 165.0,
        "costs_ha": {
            "insumos": 195.0,
            "laboreo_propio": 110.0,
            "laboreo_ajeno": 235.0,
            "recoleccion_propia": 55.0,
            "recoleccion_ajena": 90.0,
            "mano_obra_contratada": 45.0,
            "agua_apoyo": 130.0,
            "agua_completo": 250.0,
            "seguro_otros": 55.0,
        },
        "family_hours_ha": {"laboreo": 6.0, "recoleccion": 2.0, "manejo": 2.5},
        "agronomy": {
            "ph_min": 5.2,
            "ph_max": 8.2,
            "min_rain_secano": 280,
            "min_chilling_hours": 50,
            "max_chilling_hours": 3000,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "baja",
            "max_slope_mech": 16.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arenoso", "arenoso", "franco_arcilloso"],
            "cold_tolerance_c": -12.0,
            "heat_bonus": False,
        },
        "summary_note": "Muy rústica, aguanta suelos pobres o ácidos con pocos gastos y funciona especialmente bien en cultivo ecológico o como forraje/rotación.",
    },
    {
        "key": "girasol",
        "name": "Girasol",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (oleaginosa)",
        "market_key": "girasol",
        "unit_divisor": 1000.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.45,
        "eco_price_premium": 1.28,
        "yield_kg_ha": {"secano": 1150.0, "riego_apoyo": 2450.0, "regadio_completo": 3250.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 185.0,
        "eco_aid_ha": 165.0,
        "costs_ha": {
            "insumos": 225.0,
            "laboreo_propio": 115.0,
            "laboreo_ajeno": 245.0,
            "recoleccion_propia": 55.0,
            "recoleccion_ajena": 100.0,
            "mano_obra_contratada": 50.0,
            "agua_apoyo": 180.0,
            "agua_completo": 360.0,
            "seguro_otros": 60.0,
        },
        "family_hours_ha": {"laboreo": 6.5, "recoleccion": 2.0, "manejo": 3.0},
        "agronomy": {
            "ph_min": 6.0,
            "ph_max": 8.4,
            "min_rain_secano": 330,
            "min_chilling_hours": 0,
            "max_chilling_hours": 3000,
            "late_frost_sensitivity": "media",
            "waterlogging_sensitivity": "media",
            "max_slope_mech": 13.0,
            "needs_irrigation": False,
            "preferred_textures": ["franco", "franco_arcilloso", "limoso"],
            "cold_tolerance_c": -20.0,  # cultivo de primavera-verano
            "heat_bonus": False,
        },
        "summary_note": "Excelente cultivo de rotación para limpiar parcelas de cereal con gasto muy bajo y cumplimiento de ecorregímenes PAC.",
    },
    {
        "key": "maiz_grano",
        "name": "Maíz grano",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (regadío)",
        "market_key": "maiz",
        "unit_divisor": 1000.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 0.225,
        "eco_price_premium": 1.32,
        "yield_kg_ha": {"secano": 2400.0, "riego_apoyo": 7200.0, "regadio_completo": 12800.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 230.0,
        "eco_aid_ha": 180.0,
        "costs_ha": {
            "insumos": 860.0,  # semilla híbrida + abonado fuerte + herbicida
            "laboreo_propio": 180.0,
            "laboreo_ajeno": 370.0,
            "recoleccion_propia": 85.0,
            "recoleccion_ajena": 155.0,
            "mano_obra_contratada": 130.0,
            "agua_apoyo": 420.0,
            "agua_completo": 860.0,  # alto consumo de agua y luz
            "seguro_otros": 130.0,
        },
        "family_hours_ha": {"laboreo": 10.0, "recoleccion": 3.0, "manejo": 11.0},
        "agronomy": {
            "ph_min": 5.8,
            "ph_max": 8.2,
            "min_rain_secano": 720,
            "min_chilling_hours": 0,
            "max_chilling_hours": 3000,
            "late_frost_sensitivity": "media",
            "waterlogging_sensitivity": "baja",
            "max_slope_mech": 10.0,
            "needs_irrigation": True,
            "preferred_textures": ["franco", "franco_arcilloso", "limoso"],
            "cold_tolerance_c": -20.0,
            "heat_bonus": False,
        },
        "summary_note": "Solo viable con regadío completo y agua abundante y barata (5.500–6.500 m³/ha); exige mucho adelanto de abono y luz.",
    },
    {
        "key": "ajo_morado",
        "name": "Ajo (hortícola extensiva)",
        "group": "herbaceo",
        "group_label": "Herbáceo anual (hortícola)",
        "market_key": None,
        "unit_divisor": 1.0,
        "price_realization": 1.0,
        "fallback_price_eur_kg": 1.55,
        "eco_price_premium": 1.25,
        "yield_kg_ha": {"secano": 2800.0, "riego_apoyo": 7200.0, "regadio_completo": 10200.0},
        "ramp_up": [1.0],
        "setup_cost_ha": {"secano": 0.0, "riego_apoyo": 0.0, "regadio_completo": 0.0},
        "pac_aid_ha": 180.0,
        "eco_aid_ha": 320.0,
        "costs_ha": {
            "insumos": 4600.0,  # semilla certificada muy cara + abono + fito
            "laboreo_propio": 380.0,
            "laboreo_ajeno": 790.0,
            "recoleccion_propia": 950.0,
            "recoleccion_ajena": 2150.0,
            "mano_obra_contratada": 2400.0,
            "agua_apoyo": 360.0,
            "agua_completo": 680.0,
            "seguro_otros": 420.0,
        },
        "family_hours_ha": {"laboreo": 24.0, "recoleccion": 65.0, "manejo": 80.0},
        "agronomy": {
            "ph_min": 6.3,
            "ph_max": 8.2,
            "min_rain_secano": 650,
            "min_chilling_hours": 150,
            "max_chilling_hours": 2800,
            "late_frost_sensitivity": "baja",
            "waterlogging_sensitivity": "alta",
            "max_slope_mech": 8.0,
            "needs_irrigation": True,
            "preferred_textures": ["franco", "franco_arenoso", "limoso"],
            "cold_tolerance_c": -12.0,
            "heat_bonus": False,
        },
        "summary_note": "Gran potencial de ingresos en un solo año con regadío y suelo suelto, pero requiere adelantar mucho dinero en semilla/jornales y tiene fuerte riesgo de precios.",
    },
]


def list_study_crops() -> list[dict[str, str]]:
    return [
        {
            "key": c["key"],
            "name": c["name"],
            "group": c["group"],
            "group_label": c["group_label"],
            "summary_note": c["summary_note"],
        }
        for c in CROP_PROFILES
    ]


def _fetch_single_market_price(mkey: str, use_live: bool) -> tuple[str, dict[str, Any]] | None:
    meta = MARKET_CATALOG.get(mkey)
    if not meta:
        return None
    series: list[dict[str, Any]] = []
    source_label = meta.get("reference_source_label") or "Referencia oficial MAPA / Eurostat"
    is_live = False
    if use_live:
        try:
            evo = get_market_price_evolution(mkey, years=5)
            series = evo.get("series") or []
            source_label = evo.get("source_label") or source_label
            is_live = evo.get("data_mode") == "live"
        except Exception:
            series = meta.get("reference_series") or []
    else:
        series = meta.get("reference_series") or []

    if not series:
        series = meta.get("reference_series") or []

    recent = series[-3:] if len(series) >= 3 else series
    avg_recent = float(np.mean([float(x["price"]) for x in recent])) if recent else 1.0
    latest = float(series[-1]["price"]) if series else avg_recent
    latest_year = int(series[-1]["year"]) if series else 2025
    return mkey, {
        "avg_3y": avg_recent,
        "latest": latest,
        "latest_year": latest_year,
        "unit": meta.get("unit", "€/kg"),
        "source": source_label,
        "is_live": is_live,
    }


def _resolve_market_prices(use_live: bool) -> dict[str, dict[str, Any]]:
    """
    Obtiene en paralelo el precio medio realista (media últimos 3 años + último año)
    para cada producto del catálogo market_prices.py usando su caché en memoria.
    """
    resolved: dict[str, dict[str, Any]] = {}
    unique_keys = [k for k in {c["market_key"] for c in CROP_PROFILES if c.get("market_key")}]
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(_fetch_single_market_price, k, use_live) for k in unique_keys]
        for fut in futures:
            try:
                item = fut.result(timeout=12.0)
                if item:
                    resolved[item[0]] = item[1]
            except Exception:
                continue
    return resolved


def _evaluate_agronomic_fit(
    crop: dict[str, Any], data: CropStudyInput
) -> tuple[int, float, list[dict[str, str]], bool]:
    """
    Evalúa de forma determinista el encaje agronómico (0–100) y el factor multiplicador
    de cosecha (0.25–1.15) a partir de los parámetros ratificados de clima, suelo, agua y pendiente.
    Devuelve: (score_0_100, yield_multiplier, checks_list, hard_blocker).
    """
    ag = crop["agronomy"]
    score = 100
    yield_mult = 1.0
    checks: list[dict[str, str]] = []
    hard_blocker = False

    # 1. Agua y lluvia
    if ag["needs_irrigation"] and data.irrigation_mode == "secano":
        if data.annual_rain_mm < ag["min_rain_secano"]:
            score -= 55
            yield_mult *= 0.42
            hard_blocker = True
            checks.append(
                {
                    "factor": "Agua y lluvia",
                    "status": "rojo",
                    "detail": (
                        f"Necesita riego o más de {ag['min_rain_secano']} mm/año; en secano con "
                        f"{data.annual_rain_mm} mm/año no es viable."
                    ),
                }
            )
        else:
            score -= 10
            checks.append(
                {
                    "factor": "Agua y lluvia",
                    "status": "amarillo",
                    "detail": f"Lluvia anual elevada ({data.annual_rain_mm} mm) permite probar sin riego, aunque con más riesgo.",
                }
            )
    elif data.irrigation_mode == "secano":
        if data.annual_rain_mm < ag["min_rain_secano"]:
            deficit_ratio = (ag["min_rain_secano"] - data.annual_rain_mm) / max(1, ag["min_rain_secano"])
            pen = min(30, int(15 + deficit_ratio * 35))
            score -= pen
            yield_mult *= max(0.68, 1.0 - deficit_ratio * 0.55)
            checks.append(
                {
                    "factor": "Agua y lluvia",
                    "status": "amarillo",
                    "detail": f"Secano justo ({data.annual_rain_mm} mm frente a {ag['min_rain_secano']} mm recomendables): la cosecha variará bastante según llueva.",
                }
            )
        else:
            checks.append(
                {
                    "factor": "Agua y lluvia",
                    "status": "verde",
                    "detail": f"La lluvia media ({data.annual_rain_mm} mm/año) encaja bien para secano en este cultivo.",
                }
            )
    else:
        # Riego apoyo o completo
        if data.water_security == "limitada" and crop["key"] in ("maiz_grano", "ajo_morado"):
            score -= 22
            yield_mult *= 0.80
            checks.append(
                {
                    "factor": "Agua y riego",
                    "status": "amarillo",
                    "detail": "Has indicado agua limitada en sequía: este cultivo sufre mucho si falta riego en julio-agosto.",
                }
            )
        else:
            checks.append(
                {
                    "factor": "Agua y riego",
                    "status": "verde",
                    "detail": (
                        "Dispones de regadío completo: permite alcanzar las producciones más altas."
                        if data.irrigation_mode == "regadio_completo"
                        else "El riego de apoyo estabiliza mucho la cosecha y reduce el riesgo de sequía."
                    ),
                }
            )

    # 2. Clima, frío invernal y calor estival
    min_chill = ag["min_chilling_hours"]
    if data.chilling_hours < min_chill:
        gap = (min_chill - data.chilling_hours) / max(1, min_chill)
        if gap > 0.35:
            score -= 42
            yield_mult *= 0.55
            hard_blocker = True
            status_c = "rojo"
            detail_c = f"Faltan horas de frío invernal ({data.chilling_hours} h frente a {min_chill} h mínimas): brotaría mal."
        else:
            score -= 18
            yield_mult *= 0.82
            status_c = "amarillo"
            detail_c = f"Horas de frío algo justas ({data.chilling_hours} h; ideal > {min_chill} h): elegir variedad con menos necesidad de frío."
        checks.append({"factor": "Frío invernal", "status": status_c, "detail": detail_c})
    elif data.abs_min_temp_c < ag["cold_tolerance_c"] - 2.0:
        score -= 24
        yield_mult *= 0.82
        checks.append(
            {
                "factor": "Frío invernal",
                "status": "amarillo",
                "detail": f"Mínimas muy frías en la zona ({data.abs_min_temp_c} °C): riesgo de daños por helada fuerte en madera.",
            }
        )
    else:
        bonus_txt = ""
        if ag.get("heat_bonus") and data.hot_days_per_year >= 20:
            yield_mult *= 1.06
            bonus_txt = " Además, el verano caluroso favorece el llenado y apertura del fruto."
        checks.append(
            {
                "factor": "Clima y horas frío",
                "status": "verde",
                "detail": f"Encaje climático excelente ({data.chilling_hours} h de frío, Tª media {data.mean_temp_c} °C).{bonus_txt}",
            }
        )

    # 3. Heladas tardías (abril-mayo) + hondonada
    eff_late_frost = data.late_frost_days_per_year * (1.7 if data.frost_pocket == "si" else 0.7 if data.frost_pocket == "no" else 1.0)
    sens = ag["late_frost_sensitivity"]
    if sens == "muy_alta" and eff_late_frost >= 1.5:
        pen = 32 if eff_late_frost >= 3.0 else 18
        score -= pen
        yield_mult *= 0.76 if eff_late_frost >= 3.0 else 0.87
        checks.append(
            {
                "factor": "Heladas tardías",
                "status": "rojo" if eff_late_frost >= 3.0 else "amarillo",
                "detail": "Riesgo importante de helada en floración. Imprescindible variedad de floración extra-tardía (ej. Penta/Makako) y seguro.",
            }
        )
    elif sens == "alta" and eff_late_frost >= 2.2:
        score -= 14
        yield_mult *= 0.90
        checks.append(
            {
                "factor": "Heladas tardías",
                "status": "amarillo",
                "detail": "Algún riesgo de helada en brotación primaveral; valorar seguro agrario y variedades de brotación tardía.",
            }
        )
    else:
        checks.append(
            {
                "factor": "Heladas tardías",
                "status": "verde",
                "detail": "Riesgo bajo de daños por heladas de primavera para este cultivo.",
            }
        )

    # 4. Suelo (pH, textura, encharcamiento y profundidad)
    soil_issues: list[str] = []
    soil_status = "verde"
    if data.soil_ph < ag["ph_min"] - 0.3 or data.soil_ph > ag["ph_max"] + 0.3:
        score -= 24
        yield_mult *= 0.80
        soil_status = "rojo" if abs(data.soil_ph - ag["ph_max"]) > 0.8 else "amarillo"
        soil_issues.append(f"pH {data.soil_ph} fuera del rango ideal ({ag['ph_min']}–{ag['ph_max']})")
    elif data.soil_ph < ag["ph_min"] or data.soil_ph > ag["ph_max"]:
        score -= 8
        yield_mult *= 0.94
        soil_status = "amarillo"
        soil_issues.append(f"pH {data.soil_ph} ligeramente en el límite (usar portainjerto adaptado)")

    is_wet = data.waterlogging == "si" or (data.waterlogging == "no_se" and data.drainage == "lento")
    if is_wet and ag["waterlogging_sensitivity"] == "muy_alta":
        score -= 38
        yield_mult *= 0.62
        hard_blocker = True
        soil_status = "rojo"
        soil_issues.append("riesgo alto de asfixia de raíces por encharcamiento")
    elif is_wet and ag["waterlogging_sensitivity"] == "alta":
        score -= 22
        yield_mult *= 0.80
        soil_status = "amarillo" if soil_status != "rojo" else "rojo"
        soil_issues.append("drenaje lento (conviene caballón o drenaje)")

    if data.shallow_stony_soil == "somero":
        if crop["group"] == "lenoso":
            score -= 12
            yield_mult *= 0.86
            soil_status = "amarillo" if soil_status == "verde" else soil_status
            soil_issues.append("suelo poco profundo o pedregoso reduce vigor en leñosos")
        else:
            score -= 6
            yield_mult *= 0.92
    elif data.shallow_stony_soil == "profundo":
        yield_mult *= 1.07

    if data.texture_code in ag["preferred_textures"] and not soil_issues:
        checks.append(
            {
                "factor": "Suelo y pH",
                "status": "verde",
                "detail": f"Suelo {data.texture_code.replace('_', '-')} con pH {data.soil_ph} y buen drenaje: muy favorable.",
            }
        )
    elif soil_issues:
        checks.append(
            {
                "factor": "Suelo y pH",
                "status": soil_status,
                "detail": "Atención al suelo: " + "; ".join(soil_issues) + ".",
            }
        )
    else:
        checks.append(
            {
                "factor": "Suelo y pH",
                "status": "verde",
                "detail": f"Suelo compatible (textura {data.texture_code.replace('_', '-')}, pH {data.soil_ph}).",
            }
        )

    # 5. Pendiente y mecanización
    if data.mechanizable == "no" or data.slope_pct > ag["max_slope_mech"] + 4.0:
        if crop["key"] in ("olivar_seto", "maiz_grano", "ajo_morado"):
            score -= 35
            hard_blocker = True
            checks.append(
                {
                    "factor": "Pendiente y maquinaria",
                    "status": "rojo",
                    "detail": f"Pendiente del {round(data.slope_pct, 1)}% o acceso difícil: impide mecanizar este cultivo de forma rentable.",
                }
            )
        else:
            score -= 14
            checks.append(
                {
                    "factor": "Pendiente y maquinaria",
                    "status": "amarillo",
                    "detail": f"Pendiente del {round(data.slope_pct, 1)}%: encarece las labores y dificulta cosechadora/vendimiadora.",
                }
            )
    elif data.mechanizable == "parcial" or data.slope_pct > ag["max_slope_mech"]:
        score -= 10
        checks.append(
            {
                "factor": "Pendiente y maquinaria",
                "status": "amarillo",
                "detail": f"Pendiente moderada ({round(data.slope_pct, 1)}%): revisar acceso de maquinaria de recolección.",
            }
        )
    else:
        checks.append(
            {
                "factor": "Pendiente y maquinaria",
                "status": "verde",
                "detail": f"Terreno apto para mecanización ({round(data.slope_pct, 1)}% de pendiente).",
            }
        )

    # Ajuste ecológico en rendimiento
    if data.farming_system == "ecologico":
        yield_mult *= 0.85

    score = max(10, min(100, int(round(score))))
    yield_mult = max(0.35, min(1.18, round(yield_mult, 3)))
    return score, yield_mult, checks, hard_blocker


def run_crop_profitability_study(data: CropStudyInput) -> dict[str, Any]:
    """
    Ejecuta el estudio completo determinista para la parcela dada:
    evalúa los 12 cultivos clave con datos climáticos/edáficos ratificados,
    precios oficiales de market_prices.py y estructura de medios propios vs ajenos.
    """
    hectares = max(0.1, float(data.hectares))
    horizon = max(3, min(15, int(data.horizon_years)))
    market_prices = _resolve_market_prices(use_live=data.use_live_prices)

    evaluated: list[dict[str, Any]] = []

    for crop in CROP_PROFILES:
        fit_score, yield_mult, checks, hard_blocker = _evaluate_agronomic_fit(crop, data)

        # Precio de venta (€/kg) desde market_prices.py
        mkey = crop.get("market_key")
        mp = market_prices.get(mkey) if mkey else None
        if mp:
            base_price_eur_kg = (mp["avg_3y"] / crop["unit_divisor"]) * crop["price_realization"]
            latest_price_eur_kg = (mp["latest"] / crop["unit_divisor"]) * crop["price_realization"]
            price_source = mp["source"]
            price_year = mp["latest_year"]
            price_is_live = mp["is_live"]
        else:
            base_price_eur_kg = crop["fallback_price_eur_kg"] * crop["price_realization"]
            latest_price_eur_kg = base_price_eur_kg
            price_source = "Referencia media MAPA España"
            price_year = 2025
            price_is_live = False

        # Prima ecológica
        if data.farming_system == "ecologico":
            base_price_eur_kg *= crop["eco_price_premium"]
            latest_price_eur_kg *= crop["eco_price_premium"]

        # Override manual si el usuario fijó un precio concreto para el cultivo objetivo
        if data.target_crop_key == crop["key"] and data.custom_price_eur_kg and data.custom_price_eur_kg > 0:
            used_price_eur_kg = float(data.custom_price_eur_kg)
            price_source = "Precio indicado por ti"
        else:
            used_price_eur_kg = base_price_eur_kg

        used_price_eur_kg = round(used_price_eur_kg, 3)

        # Producción esperada (kg/ha) en plena producción
        base_yield_ha = float(crop["yield_kg_ha"][data.irrigation_mode])
        expected_yield_ha = round(base_yield_ha * yield_mult, 0)

        # Ingresos anuales en plena producción (€/ha)
        sales_income_ha = expected_yield_ha * used_price_eur_kg
        pac_ha = float(crop["pac_aid_ha"]) + (float(crop["eco_aid_ha"]) if data.farming_system == "ecologico" else 0.0)
        gross_income_ha = sales_income_ha + pac_ha

        # Costes anuales (€/ha) ajustados por MEDIOS PROPIOS VS AJENOS
        c_cfg = crop["costs_ha"]
        insumos_ha = float(c_cfg["insumos"]) * (0.92 if data.farming_system == "ecologico" else 1.0)
        if data.irrigation_mode == "regadio_completo":
            insumos_ha *= 1.15
        elif data.irrigation_mode == "riego_apoyo":
            insumos_ha *= 1.06

        # Laboreo según maquinaria propia / mixta / ajena
        if data.machinery_mode == "propia":
            laboreo_ha = float(c_cfg["laboreo_propio"])
            lab_hours_factor = 1.0
        elif data.machinery_mode == "mixta":
            laboreo_ha = (float(c_cfg["laboreo_propio"]) + float(c_cfg["laboreo_ajeno"])) / 2.0
            lab_hours_factor = 0.5
        else:
            laboreo_ha = float(c_cfg["laboreo_ajeno"])
            lab_hours_factor = 0.0

        # Recolección según medios propios vs contratados
        slope_cost_mult = 1.25 if (data.mechanizable == "no" or data.slope_pct > crop["agronomy"]["max_slope_mech"] + 2) else 1.0
        if data.harvest_mode == "propia":
            recoleccion_ha = float(c_cfg["recoleccion_propia"]) * slope_cost_mult
            harv_hours_factor = 1.0
        else:
            recoleccion_ha = float(c_cfg["recoleccion_ajena"]) * slope_cost_mult
            harv_hours_factor = 0.15  # supervisión/acarreo

        # Mano de obra (familiar vs mixta vs contratada)
        if data.labor_mode == "familiar":
            mano_obra_pagada_ha = float(c_cfg["mano_obra_contratada"]) * 0.10  # pequeños apoyos puntuales
            mgmt_hours_factor = 1.0
        elif data.labor_mode == "mixta":
            mano_obra_pagada_ha = float(c_cfg["mano_obra_contratada"]) * 0.55
            mgmt_hours_factor = 0.5
        else:
            mano_obra_pagada_ha = float(c_cfg["mano_obra_contratada"])
            mgmt_hours_factor = 0.15

        # Agua y energía
        if data.irrigation_mode == "secano":
            agua_ha = 0.0
        elif data.water_cost_eur_ha is not None and data.water_cost_eur_ha >= 0:
            agua_ha = float(data.water_cost_eur_ha)
        elif data.irrigation_mode == "riego_apoyo":
            agua_ha = float(c_cfg["agua_apoyo"])
        else:
            agua_ha = float(c_cfg["agua_completo"])

        seguro_renta_ha = float(c_cfg["seguro_otros"]) + (
            float(data.annual_rent_eur_ha) if data.land_tenure == "arrendada" else 0.0
        )

        total_cost_ha = insumos_ha + laboreo_ha + recoleccion_ha + mano_obra_pagada_ha + agua_ha + seguro_renta_ha
        net_full_ha = gross_income_ha - total_cost_ha
        net_full_total = net_full_ha * hectares

        # Comparativa exacta: cuánto ahorras con tus medios actuales frente a contratar TODO a terceros
        all_hired_cost_ha = (
            insumos_ha
            + float(c_cfg["laboreo_ajeno"])
            + float(c_cfg["recoleccion_ajena"]) * slope_cost_mult
            + float(c_cfg["mano_obra_contratada"])
            + agua_ha
            + seguro_renta_ha
        )
        all_own_cost_ha = (
            insumos_ha
            + float(c_cfg["laboreo_propio"])
            + float(c_cfg["recoleccion_propia"]) * slope_cost_mult
            + float(c_cfg["mano_obra_contratada"]) * 0.10
            + agua_ha
            + seguro_renta_ha
        )
        savings_vs_all_hired_total = (all_hired_cost_ha - total_cost_ha) * hectares

        # Horas de trabajo propias/familiares al año
        h_cfg = crop["family_hours_ha"]
        family_hours_ha = (
            float(h_cfg["laboreo"]) * lab_hours_factor
            + float(h_cfg["recoleccion"]) * harv_hours_factor
            + float(h_cfg["manejo"]) * mgmt_hours_factor
        )
        family_hours_total = round(family_hours_ha * hectares, 0)
        eur_per_family_hour = round(net_full_total / max(1.0, family_hours_total), 2) if family_hours_total > 0 else 0.0

        # Inversión inicial y flujo de caja año a año (0..horizon)
        setup_cost_ha = float(crop["setup_cost_ha"][data.irrigation_mode])
        if data.shallow_stony_soil == "somero" and setup_cost_ha > 0:
            setup_cost_ha *= 1.15  # subsolado/despedregado extra
        initial_investment_total = round(setup_cost_ha * hectares, 2)

        ramp_up: list[float] = crop["ramp_up"]
        yearly_cashflow: list[dict[str, Any]] = [
            {
                "year": 0,
                "label": "Plantación",
                "prod_pct": 0,
                "ingresos_eur": 0.0,
                "gastos_eur": round(initial_investment_total, 2),
                "flujo_anual_eur": round(-initial_investment_total, 2),
                "acumulado_eur": round(-initial_investment_total, 2),
            }
        ]
        cumulative = -initial_investment_total
        payback_years: float | None = 0.0 if initial_investment_total == 0 and net_full_total > 0 else None

        for yr in range(1, horizon + 1):
            prod_factor = ramp_up[yr - 1] if yr - 1 < len(ramp_up) else 1.0
            yr_income = (sales_income_ha * prod_factor + pac_ha) * hectares
            # En años jóvenes sin cosecha no se paga recolección y los insumos son algo menores (~72%)
            if prod_factor == 0.0:
                yr_cost_ha = insumos_ha * 0.65 + laboreo_ha * 0.85 + mano_obra_pagada_ha * 0.65 + agua_ha * 0.55 + seguro_renta_ha * 0.65
            else:
                yr_cost_ha = (
                    insumos_ha * (0.75 + 0.25 * prod_factor)
                    + laboreo_ha
                    + recoleccion_ha * (0.35 + 0.65 * prod_factor)
                    + mano_obra_pagada_ha * (0.75 + 0.25 * prod_factor)
                    + agua_ha * (0.65 + 0.35 * prod_factor)
                    + seguro_renta_ha
                )
            yr_cost = yr_cost_ha * hectares
            yr_net = yr_income - yr_cost
            prev_cum = cumulative
            cumulative += yr_net
            if payback_years is None and initial_investment_total > 0 and cumulative >= 0 and yr_net > 0:
                frac = abs(prev_cum) / yr_net
                payback_years = round((yr - 1) + frac, 1)

            yearly_cashflow.append(
                {
                    "year": yr,
                    "label": f"Año {yr}",
                    "prod_pct": int(round(prod_factor * 100)),
                    "ingresos_eur": round(yr_income, 2),
                    "gastos_eur": round(yr_cost, 2),
                    "flujo_anual_eur": round(yr_net, 2),
                    "acumulado_eur": round(cumulative, 2),
                }
            )

        avg_annual_net_horizon = cumulative / horizon
        avg_annual_net_horizon_ha = avg_annual_net_horizon / hectares

        # Escenario de año malo (-30% en ingresos de cosecha, manteniendo PAC y gastos fijos)
        bad_year_income_ha = sales_income_ha * 0.70 + pac_ha
        bad_year_net_ha = bad_year_income_ha - total_cost_ha
        bad_year_net_total = round(bad_year_net_ha * hectares, 2)

        # Años sin cosecha comercial
        years_to_first_harvest = next((i + 1 for i, f in enumerate(ramp_up) if f > 0), 1)
        years_to_full_harvest = len(ramp_up)

        # Presupuesto inicial
        over_budget = (
            data.max_initial_budget_eur is not None
            and data.max_initial_budget_eur > 0
            and initial_investment_total > data.max_initial_budget_eur
        )

        # Puntuación global de recomendación (0–100) combinando encaje + rentabilidad + riesgo
        # Normalización determinista de €/ha/año promedio en el horizonte (-400 a +2800 €/ha)
        profit_score = float(np.clip((avg_annual_net_horizon_ha + 300.0) / 2600.0 * 100.0, 0.0, 100.0))
        resilience_score = float(np.clip((bad_year_net_ha + 400.0) / 1400.0 * 100.0, 0.0, 100.0))
        budget_penalty = 14.0 if over_budget else 0.0
        blocker_penalty = 35.0 if hard_blocker else 0.0
        negative_horizon_penalty = 20.0 if cumulative <= 0 else 0.0

        rec_score = int(
            round(
                max(
                    5.0,
                    min(
                        99.0,
                        fit_score * 0.45
                        + profit_score * 0.40
                        + resilience_score * 0.15
                        - budget_penalty
                        - blocker_penalty
                        - negative_horizon_penalty,
                    ),
                )
            )
        )

        if hard_blocker or rec_score < 40:
            verdict_badge = "no_recomendado"
            verdict_label = "No recomendable en esta parcela"
        elif rec_score >= 72 and not over_budget:
            verdict_badge = "muy_recomendable"
            verdict_label = "Muy recomendable"
        elif rec_score >= 55:
            verdict_badge = "viable_matices"
            verdict_label = "Viable con matices"
        else:
            verdict_badge = "justo"
            verdict_label = "Margen justo o arriesgado"

        evaluated.append(
            {
                "key": crop["key"],
                "name": crop["name"],
                "group": crop["group"],
                "group_label": crop["group_label"],
                "summary_note": crop["summary_note"],
                "recommendation_score": rec_score,
                "agronomic_fit_score": fit_score,
                "verdict_badge": verdict_badge,
                "verdict_label": verdict_label,
                "hard_blocker": hard_blocker,
                "over_budget": over_budget,
                "expected_yield_kg_ha": expected_yield_ha,
                "price_eur_kg": used_price_eur_kg,
                "latest_price_eur_kg": round(latest_price_eur_kg, 3),
                "price_source": price_source,
                "price_year": price_year,
                "price_is_live": price_is_live,
                "sales_income_ha": round(sales_income_ha, 2),
                "pac_aid_ha": round(pac_ha, 2),
                "gross_income_ha": round(gross_income_ha, 2),
                "total_cost_ha": round(total_cost_ha, 2),
                "net_annual_full_ha": round(net_full_ha, 2),
                "net_annual_full_total": round(net_full_total, 2),
                "avg_annual_net_horizon_ha": round(avg_annual_net_horizon_ha, 2),
                "avg_annual_net_horizon_total": round(avg_annual_net_horizon, 2),
                "cumulative_horizon_eur": round(cumulative, 2),
                "initial_investment_ha": round(setup_cost_ha, 2),
                "initial_investment_total": round(initial_investment_total, 2),
                "payback_years": payback_years,
                "years_to_first_harvest": years_to_first_harvest,
                "years_to_full_harvest": years_to_full_harvest,
                "bad_year_net_ha": round(bad_year_net_ha, 2),
                "bad_year_net_total": bad_year_net_total,
                "family_hours_year_total": int(family_hours_total),
                "eur_per_family_hour": eur_per_family_hour,
                "cost_breakdown_ha": {
                    "insumos": round(insumos_ha, 2),
                    "laboreo": round(laboreo_ha, 2),
                    "recoleccion": round(recoleccion_ha, 2),
                    "mano_obra_pagada": round(mano_obra_pagada_ha, 2),
                    "agua_energia": round(agua_ha, 2),
                    "seguro_y_renta": round(seguro_renta_ha, 2),
                },
                "medios_comparison": {
                    "ahorro_anual_vs_todo_ajeno": round(savings_vs_all_hired_total, 2),
                    "neto_si_todo_ajeno_total": round((gross_income_ha - all_hired_cost_ha) * hectares, 2),
                    "neto_si_todo_propio_total": round((gross_income_ha - all_own_cost_ha) * hectares, 2),
                },
                "agronomic_checks": checks,
                "yearly_cashflow": yearly_cashflow,
            }
        )

    # Ordenar ranking por puntuación de recomendación y luego por neto anualizado
    evaluated.sort(
        key=lambda x: (
            not x["hard_blocker"],
            x["recommendation_score"],
            x["avg_annual_net_horizon_total"],
        ),
        reverse=True,
    )

    for idx, item in enumerate(evaluated, start=1):
        item["rank"] = idx

    # Cultivo destacado: el elegido por el usuario, o el nº 1 del ranking
    focused = next((c for c in evaluated if c["key"] == data.target_crop_key), evaluated[0])
    top_3 = evaluated[:3]
    best_herbaceo = next((c for c in evaluated if c["group"] == "herbaceo"), None)
    best_lenoso = next((c for c in evaluated if c["group"] == "lenoso"), None)

    # Curva comparativa año a año (Top 3 + cultivo elegido si no está en el Top 3)
    chart_crops = list(top_3)
    if focused["key"] not in {c["key"] for c in chart_crops}:
        chart_crops.append(focused)

    comparison_series: list[dict[str, Any]] = []
    for yr in range(0, horizon + 1):
        row: dict[str, Any] = {"year": yr, "label": "Inicio" if yr == 0 else f"Año {yr}"}
        for c in chart_crops:
            row[c["key"]] = c["yearly_cashflow"][yr]["acumulado_eur"]
        comparison_series.append(row)

    return {
        "parcel_summary": {
            "parcel_name": data.parcel_name,
            "hectares": round(hectares, 2),
            "municipality": data.municipality,
            "province": data.province,
            "current_crop": data.current_crop,
            "irrigation_mode": data.irrigation_mode,
            "farming_system": data.farming_system,
            "machinery_mode": data.machinery_mode,
            "harvest_mode": data.harvest_mode,
            "labor_mode": data.labor_mode,
            "land_tenure": data.land_tenure,
            "horizon_years": horizon,
            "slope_pct": round(data.slope_pct, 1),
            "soil_ph": data.soil_ph,
            "texture_code": data.texture_code,
            "annual_rain_mm": data.annual_rain_mm,
            "chilling_hours": data.chilling_hours,
        },
        "focused_crop_key": focused["key"],
        "focused_crop": focused,
        "top_recommendations": top_3,
        "best_lenoso": best_lenoso,
        "best_herbaceo": best_herbaceo,
        "ranking": evaluated,
        "comparison_chart": {
            "crops": [{"key": c["key"], "name": c["name"]} for c in chart_crops],
            "series": comparison_series,
        },
        "disclaimer": (
            "Estudio orientativo basado en clima real (5 años), suelo SoilGrids, precios oficiales "
            "de lonja/UE y costes técnicos medios en España. Antes de plantar un leñoso, valida "
            "siempre con un análisis de suelo en laboratorio y presupuesto real de vivero y riego."
        ),
    }
