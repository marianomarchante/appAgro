"""Tests deterministas del motor financiero y detector de huecos de AgroCopiloto."""

import pytest

from app.services.financial_engine import (
    CropChangeSimulationInput,
    IrrigationSimulationInput,
    MachinerySimulationInput,
    MechanizeHarvestInput,
    compute_farm_overview,
    simulate_crop_change_or_expansion,
    simulate_irrigation_investment,
    simulate_machinery_vs_rent,
    simulate_mechanize_harvest,
)
from app.services.gap_detector import detect_missing_data_gaps


def test_farm_overview_calculations_and_traceability() -> None:
    parcels = [
        {"id": 1, "name": "Olivar Norte", "crop_type": "Olivar", "hectares": 10.0},
        {"id": 2, "name": "Cereal Sur", "crop_type": "Cereal", "hectares": 30.0},
    ]
    txs = [
        {
            "id": 101,
            "date": "2026-01-15",
            "concept": "Venta aceituna",
            "tx_type": "ingreso",
            "category": "venta_cosecha",
            "amount": 20000.0,
            "parcel_id": 1,
        },
        {
            "id": 102,
            "date": "2026-07-10",
            "concept": "Venta cebada",
            "tx_type": "ingreso",
            "category": "venta_cosecha",
            "amount": 18000.0,
            "parcel_id": 2,
        },
        {
            "id": 103,
            "date": "2026-03-05",
            "concept": "Abono cereal",
            "tx_type": "gasto",
            "category": "abono",
            "amount": 6000.0,
            "parcel_id": 2,
        },
        {
            "id": 104,
            "date": "2026-04-01",
            "concept": "Gasoil general",
            "tx_type": "gasto",
            "category": "gasoil",
            "amount": 4000.0,
            "parcel_id": None,
        },
    ]

    result = compute_farm_overview(txs, parcels)
    summary = result["summary"]

    assert summary["total_ingresos"] == 38000.0
    assert summary["total_gastos"] == 10000.0
    assert summary["dinero_limpio"] == 28000.0
    assert summary["superficie_total_ha"] == 40.0
    assert summary["dinero_limpio_por_ha"] == 700.0
    assert summary["coste_real_por_ha"] == 250.0
    assert summary["ingresos_transaction_ids"] == [101, 102]
    assert summary["gastos_transaction_ids"] == [103, 104]

    # Reparto proporcional del gasoil general: Olivar (10/40 = 25% -> 1000€), Cereal (30/40 = 75% -> 3000€)
    olivar = next(p for p in result["by_parcel"] if p["parcel_id"] == 1)
    cereal = next(p for p in result["by_parcel"] if p["parcel_id"] == 2)
    assert olivar["gastos_generales_repartidos"] == 1000.0
    assert olivar["dinero_limpio"] == 19000.0
    assert cereal["gastos_totales"] == 9000.0
    assert cereal["dinero_limpio"] == 9000.0


def test_machinery_vs_rent_break_even_and_zero_interest() -> None:
    res = simulate_machinery_vs_rent(
        MachinerySimulationInput(
            precio_maquina=60000.0,
            entrada=10000.0,
            anos_financiacion=5,
            interes_anual_pct=0.0,
            hectareas_actuales=120.0,
            coste_alquiler_por_ha=110.0,
            mantenimiento_seguro_anual=1500.0,
            gasoil_propio_por_ha=20.0,
            horas_por_hectarea=2.0,
            vida_util_anos=10,
            valor_residual_pct=20.0,
        )
    )
    kpis = res["kpis"]
    assert kpis["capital_financiado"] == 50000.0
    assert kpis["cuota_anual_prestamo"] == 10000.0
    assert kpis["intereses_totales"] == 0.0
    assert kpis["coste_anual_alquiler"] == 13200.0
    # Coste fijo medio = (60000 - 12000)/10 + 1500 = 6300; ahorro unitario = 90€/ha -> 70 ha exactas
    assert kpis["punto_equilibrio_hectareas"] == 70.0
    assert kpis["punto_equilibrio_horas"] == 140.0
    assert res["veredicto_numerico"] == "comprar"


def test_irrigation_payback_and_subsidy() -> None:
    res = simulate_irrigation_investment(
        IrrigationSimulationInput(
            coste_instalacion=40000.0,
            subvencion_pct=50.0,
            ahorro_anual_agua_luz=2000.0,
            aumento_cosecha_anual_eur=3500.0,
            coste_mantenimiento_anual=500.0,
            horizonte_anos=15,
            hectareas_afectadas=10.0,
        )
    )
    kpis = res["kpis"]
    assert kpis["inversion_neta"] == 20000.0
    assert kpis["beneficio_neto_anual"] == 5000.0
    assert kpis["payback_anos"] == 4.0
    assert kpis["van"] > 0
    assert res["veredicto_numerico"] == "muy_rentable"


def test_crop_change_with_waiting_years() -> None:
    res = simulate_crop_change_or_expansion(
        CropChangeSimulationInput(
            modo="cambio_cultivo",
            nombre_cultivo_actual="Cereal",
            hectareas_actuales=20.0,
            ingreso_actual_por_ha=600.0,
            coste_actual_por_ha=400.0,
            nombre_cultivo_nuevo="Almendro",
            hectareas_objetivo=10.0,
            ingreso_nuevo_por_ha=2500.0,
            coste_nuevo_por_ha=1100.0,
            coste_implantacion_por_ha=3500.0,
            anos_sin_produccion=3,
            horizonte_anos=12,
        )
    )
    kpis = res["kpis"]
    assert kpis["margen_actual_por_ha"] == 200.0
    assert kpis["margen_nuevo_por_ha"] == 1400.0
    assert kpis["inversion_inicial"] == 35000.0
    assert kpis["diferencia_anual_en_pleno"] == 12000.0
    assert kpis["payback_anos"] is not None
    assert kpis["payback_anos"] > 3.0


def test_gap_detector_finds_olive_harvest_and_insurance() -> None:
    parcels = [{"id": 1, "name": "Olivar La Loma", "crop_type": "Olivar Tradicional", "hectares": 12.0}]
    txs = [
        {
            "id": 1,
            "tx_type": "gasto",
            "category": "fitosanitarios",
            "parcel_id": 1,
        }
    ]
    gaps = detect_missing_data_gaps(txs, parcels)
    gap_categories = {g["category"] for g in gaps}
    assert "mano_de_obra" in gap_categories
    assert "seguro_agrario" in gap_categories
    assert "gasoil" in gap_categories


def test_mechanize_harvest_five_questions_and_three_options() -> None:
    res = simulate_mechanize_harvest(
        MechanizeHarvestInput(
            nombre_parcela="La Vega",
            hectareas=4.0,
            coste_obra_inversion=36000.0,
            ahorros_que_pone=12000.0,
            ahorros_totales=28700.0,
            anos_financiacion=10,
            interes_anual_pct=4.5,
            coste_actual_recoleccion_anual=4480.0,
            coste_maquina_anual=1600.0,
            coste_cuadrilla_completa_anual=5880.0,
            horas_mes_punta_actual=90.0,
            horas_mes_punta_cuadrilla=40.0,
            horas_mes_punta_maquina=30.0,
            horas_libres_mes=60.0,
        )
    )
    assert res["kpis"]["payback_anos"] == 12.5
    assert res["kpis"]["ahorro_recoleccion_anual"] == 2880.0
    assert len(res["five_questions"]) == 5
    assert len(res["three_options"]) == 3
    assert res["three_options"][1]["badge"] == "Se puede probar"
    assert res["summary_sheet"]["question_title"].startswith("¿Compensa mecanizar")
