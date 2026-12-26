from datetime import date

from app.services.planning_service import (
    build_cue_entry_payload_from_transaction,
    build_farm_assistant_snapshot,
    build_parcel_activities_summary,
    build_planning_summary,
    cue_entry_to_planning_item,
    infer_task_kind_from_transaction,
    should_include_transaction_in_planning,
    should_sync_transaction_to_cue,
    suggest_seasonal_tasks_for_crop,
    transaction_to_planning_item,
)


def test_build_planning_summary_aggregates_12_months():
    tasks = [
        {"month": 1, "task_kind": "labor", "status": "hecha", "estimated_hours": 4.0, "source_type": "planing"},
        {"month": 1, "task_kind": "tratamiento", "status": "pendiente", "estimated_hours": 2.5, "source_type": "planing"},
        {"month": 4, "task_kind": "tratamiento", "status": "hecha", "estimated_hours": 2.0, "source_type": "cuaderno"},
        {"month": 4, "task_kind": "labor", "status": "hecha", "estimated_hours": 3.0, "source_type": "registro"},
        {"month": 4, "task_kind": "labor", "status": "cancelada", "estimated_hours": 9.0, "source_type": "planing"},
    ]
    res = build_planning_summary(tasks)
    assert len(res["monthly_summary"]) == 12
    assert res["totals"]["total"] == 4
    assert res["totals"]["done"] == 3
    assert res["totals"]["pending"] == 1
    assert res["totals"]["planned_count"] == 2
    assert res["totals"]["incorporated_count"] == 2
    assert res["totals"]["cuaderno_count"] == 1
    assert res["totals"]["registro_count"] == 1
    assert res["totals"]["estimated_hours"] == 11.5

    jan = res["monthly_summary"][0]
    assert jan["label"] == "Ene"
    assert jan["total"] == 2
    assert jan["done"] == 1
    assert jan["pending"] == 1
    assert jan["labores"] == 1
    assert jan["tratamientos"] == 1
    assert jan["planned_count"] == 2
    assert jan["incorporated_count"] == 0
    assert jan["estimated_hours"] == 6.5

    apr = res["monthly_summary"][3]
    assert apr["total"] == 2
    assert apr["tratamientos"] == 1
    assert apr["incorporated_count"] == 2


def test_suggest_seasonal_tasks_covers_major_spanish_crops():
    vine = suggest_seasonal_tasks_for_crop("Viñedo en vaso")
    assert any("Sarmentar" in t["title"] for t in vine)
    assert any(t["task_kind"] == "tratamiento" for t in vine)

    pistachio = suggest_seasonal_tasks_for_crop("Frutos secos (almendro / pistacho)")
    assert any(t["task_kind"] == "tratamiento" for t in pistachio)
    assert any(t["task_kind"] == "cosecha" for t in pistachio)

    olive = suggest_seasonal_tasks_for_crop("Olivar tradicional")
    assert any("aceituna" in t["title"].lower() for t in olive)


def test_cue_entry_to_planning_item_maps_treatment_and_fertilizer():
    phyto = cue_entry_to_planning_item(
        {
            "id": 7,
            "entry_type": "fitosanitario",
            "entry_date": date(2026, 5, 14),
            "parcel_id": 3,
            "parcel_name": "La Vega",
            "product_name": "Azufre mojable 80% WG",
            "pest_target": "Oídio",
            "dose_value": 3.0,
            "dose_unit": "kg/ha",
            "safety_days": 5,
            "mapa_reg_number": "13351",
            "treated_area_ha": 4.0,
            "cost_eur": 120.0,
            "notes": "Sin viento a primera hora",
        },
        linked_labor_hours=2.5,
    )
    assert phyto["uid"] == "cuaderno:7"
    assert phyto["source_type"] == "cuaderno"
    assert phyto["editable"] is False
    assert phyto["task_kind"] == "tratamiento"
    assert phyto["month"] == 5
    assert phyto["planned_day"] == 14
    assert phyto["parcel_group_name"] == "La Vega"
    assert phyto["status"] == "hecha"
    assert phyto["estimated_hours"] == 2.5
    assert phyto["amount_eur"] == 120.0
    assert "Azufre mojable" in phyto["title"]
    assert "Plaga: Oídio" in (phyto["product_or_detail"] or "")
    assert "MAPA 13351" in (phyto["product_or_detail"] or "")

    fert = cue_entry_to_planning_item(
        {
            "id": 9,
            "entry_type": "fertilizacion",
            "entry_date": date(2026, 3, 8),
            "parcel_id": None,
            "parcel_name": None,
            "product_name": "Triple 15",
            "dose_value": 300.0,
            "dose_unit": "kg/ha",
            "n_pct": 15.0,
            "p_pct": 15.0,
            "k_pct": 15.0,
        }
    )
    assert fert["task_kind"] == "abonado"
    assert fert["scope"] == "todas"
    assert "NPK 15-15-15" in (fert["product_or_detail"] or "")


def test_transaction_inclusion_and_classification():
    assert should_include_transaction_in_planning({"category": "fitosanitarios", "concept": "Cobre"}) is True
    assert should_include_transaction_in_planning({"category": "mano_de_obra", "concept": "Poda"}) is True
    assert should_include_transaction_in_planning({"category": "subvencion_pac", "concept": "Pago PAC"}) is False
    assert should_include_transaction_in_planning({"category": "seguro_agrario", "concept": "Agroseguro"}) is False
    assert should_include_transaction_in_planning(
        {"category": "otros_gastos", "concept": "Reparación vallado", "parcel_id": 2}
    ) is True
    assert should_include_transaction_in_planning(
        {"category": "arrendamiento", "concept": "Renta", "labor_hours": 2.0}
    ) is True

    assert infer_task_kind_from_transaction("fitosanitarios", "Azufre") == "tratamiento"
    assert infer_task_kind_from_transaction("abono", "Urea") == "abonado"
    assert infer_task_kind_from_transaction("agua", "Riego julio") == "riego"
    assert infer_task_kind_from_transaction("venta_cosecha", "Entrega cooperativa") == "cosecha"
    assert infer_task_kind_from_transaction("mano_de_obra", "Vendimia a mano cuadrilla") == "cosecha"
    assert infer_task_kind_from_transaction("maquinaria", "Arado en La Vega") == "labor"
    assert infer_task_kind_from_transaction("gasoil", "Tratamientos y gasoil labores") == "tratamiento"

    direct_item = transaction_to_planning_item(
        {
            "id": 42,
            "tx_date": date(2026, 2, 18),
            "concept": "Arado en La Vega",
            "tx_type": "gasto",
            "category": "maquinaria",
            "amount": 0.0,
            "parcel_id": 1,
            "parcel_name": "La Vega",
            "status": "confirmado",
            "source": "manual",
            "is_estimated": False,
            "labor_hours": 3.5,
        }
    )
    assert direct_item["uid"] == "registro:42"
    assert direct_item["source_type"] == "registro"
    assert direct_item["source_label"] == "Registro directo"
    assert direct_item["status"] == "hecha"
    assert direct_item["pending_confirmation"] is False
    assert direct_item["estimated_hours"] == 3.5
    assert direct_item["amount_eur"] is None

    pending_item = transaction_to_planning_item(
        {
            "id": 43,
            "tx_date": date(2026, 6, 5),
            "concept": "Factura de abono",
            "tx_type": "gasto",
            "category": "abono",
            "amount": 620.0,
            "parcel_id": None,
            "parcel_name": None,
            "status": "pendiente",
            "source": "imagen",
            "is_estimated": False,
            "labor_hours": None,
        }
    )
    assert pending_item["task_kind"] == "abonado"
    assert pending_item["status"] == "pendiente"
    assert pending_item["pending_confirmation"] is True
    assert pending_item["amount_eur"] == 620.0
    assert pending_item["source_label"] == "Foto / Ticket"


def test_sync_confirmed_labor_transaction_to_cue_and_no_duplicate_prefix():
    # Pendiente no se sincroniza hasta confirmarse
    assert (
        should_sync_transaction_to_cue(
            {"status": "pendiente", "category": "mano_de_obra", "concept": "Poda", "labor_hours": 4.0}
        )
        is False
    )

    # Confirmado como labor directa (0 €, con horas) sí se sincroniza
    direct_arado = {
        "id": 101,
        "tx_date": date(2026, 3, 15),
        "concept": "Arado en La Vega",
        "tx_type": "gasto",
        "category": "maquinaria",
        "amount": 0.0,
        "parcel_id": 1,
        "status": "confirmado",
        "source": "manual",
        "labor_hours": 3.0,
        "ai_notes": None,
    }
    assert should_sync_transaction_to_cue(direct_arado) is True
    cue_payload = build_cue_entry_payload_from_transaction(
        direct_arado,
        parcel={"id": 1, "name": "La Vega", "crop_type": "Viñedo", "hectares": 4.0, "sigpac_ref": "13:090:0:0:5:12:1"},
    )
    assert cue_payload["entry_type"] == "labor"
    assert cue_payload["product_name"] == "Arado en La Vega"
    assert cue_payload["linked_transaction_id"] == 101
    assert cue_payload["sigpac_ref"] == "13:090:0:0:5:12:1"
    assert cue_payload["cost_eur"] is None
    assert "3 h" in (cue_payload["notes"] or "")

    # Confirmado como tratamiento desde voz -> fitosanitario y sin prefijo repetido en planing
    voice_trat = {
        "id": 102,
        "tx_date": date(2026, 5, 10),
        "concept": "Tratamiento en La Vega",
        "tx_type": "gasto",
        "category": "fitosanitarios",
        "amount": 180.0,
        "parcel_id": 1,
        "status": "confirmado",
        "source": "audio",
        "labor_hours": 1.5,
        "ai_notes": None,
    }
    assert should_sync_transaction_to_cue(voice_trat) is True
    trat_cue = build_cue_entry_payload_from_transaction(voice_trat)
    assert trat_cue["entry_type"] == "fitosanitario"
    assert trat_cue["source"] == "voz"
    assert trat_cue["cost_eur"] == 180.0

    plan_item = cue_entry_to_planning_item(
        {"id": 50, "parcel_name": "La Vega", **trat_cue}, linked_labor_hours=1.5
    )
    assert plan_item["title"] == "Tratamiento en La Vega"
    assert plan_item["estimated_hours"] == 1.5

    # Gastos administrativos o factura de taller sin horas no ensucian el CUE
    assert (
        should_sync_transaction_to_cue(
            {"status": "confirmado", "category": "seguro_agrario", "concept": "Agroseguro", "amount": 500.0}
        )
        is False
    )
    assert (
        should_sync_transaction_to_cue(
            {"status": "confirmado", "category": "maquinaria", "concept": "Cambio aceite taller", "amount": 220.0}
        )
        is False
    )


def test_build_parcel_activities_summary():
    items = [
        {"task_kind": "labor", "source_type": "cuaderno", "status": "hecha", "estimated_hours": 3.5, "amount_eur": None},
        {"task_kind": "tratamiento", "source_type": "cuaderno", "status": "hecha", "estimated_hours": 2.0, "amount_eur": 140.0, "tx_type": "gasto"},
        {"task_kind": "cosecha", "source_type": "registro", "status": "hecha", "estimated_hours": 8.0, "amount_eur": 4500.0, "tx_type": "ingreso"},
        {"task_kind": "labor", "source_type": "planing", "status": "pendiente", "estimated_hours": 4.0, "amount_eur": None},
        {"task_kind": "labor", "source_type": "planing", "status": "cancelada", "estimated_hours": 10.0, "amount_eur": None},
    ]
    summary = build_parcel_activities_summary(items)
    assert summary["total"] == 4
    assert summary["labores"] == 2
    assert summary["tratamientos"] == 1
    assert summary["cosechas"] == 1
    assert summary["cuaderno_count"] == 2
    assert summary["registro_count"] == 1
    assert summary["planing_count"] == 1
    assert summary["total_hours"] == 17.5
    assert summary["total_cost_eur"] == 140.0


def test_build_farm_assistant_snapshot_groups_farms_and_includes_activities():
    snap = build_farm_assistant_snapshot(
        company_name="Revertederos CB",
        parcels=[
            {"id": 1, "name": "Baíco", "crop_type": "Pistacho", "hectares": 1.2, "irrigation_type": "goteo"},
            {"id": 2, "name": "Baíco", "crop_type": "Pistacho", "hectares": 0.8, "irrigation_type": "goteo"},
            {"id": 3, "name": "El Calero", "crop_type": "Pistacho", "hectares": 3.5, "irrigation_type": "secano"},
        ],
        activities=[
            {
                "id": 10,
                "campaign_year": 2026,
                "month": 12,
                "planned_day": 25,
                "entry_date": "2026-12-25",
                "task_kind": "labor",
                "title": "Arado en Baíco",
                "parcel_group_name": "Baíco",
                "estimated_hours": 3.0,
                "status": "hecha",
                "source_type": "cuaderno",
                "source_label": "Cuaderno CUE",
            }
        ],
        overview_summary={"total_ingresos": 10000.0, "total_gastos": 2500.0, "dinero_limpio": 7500.0, "superficie_total_ha": 5.5, "total_labor_hours": 3.0},
        pending_inbox_count=1,
        today_date=date(2026, 12, 26),
    )
    assert snap["empresa"] == "Revertederos CB"
    assert snap["total_fincas"] == 2
    assert snap["fincas"][0]["nombre"] == "Baíco"
    assert snap["fincas"][0]["hectareas"] == 2.0
    assert snap["fincas"][0]["recintos"] == 2
    assert snap["labores_tratamientos_y_planing"][0]["mes"] == "Diciembre"
    assert snap["labores_tratamientos_y_planing"][0]["finca"] == "Baíco"
    assert snap["resumen_economico"]["beneficio_limpio_eur"] == 7500.0
    assert snap["resumen_economico"]["pendientes_de_confirmar_en_contar"] == 1
