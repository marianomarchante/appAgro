from app.services.planning_service import (
    build_planning_summary,
    suggest_seasonal_tasks_for_crop,
)


def test_build_planning_summary_aggregates_12_months():
    tasks = [
        {"month": 1, "task_kind": "labor", "status": "hecha", "estimated_hours": 4.0},
        {"month": 1, "task_kind": "tratamiento", "status": "pendiente", "estimated_hours": 2.5},
        {"month": 4, "task_kind": "tratamiento", "status": "pendiente", "estimated_hours": 2.0},
        {"month": 4, "task_kind": "labor", "status": "cancelada", "estimated_hours": 9.0},
    ]
    res = build_planning_summary(tasks)
    assert len(res["monthly_summary"]) == 12
    assert res["totals"]["total"] == 3
    assert res["totals"]["done"] == 1
    assert res["totals"]["pending"] == 2
    assert res["totals"]["estimated_hours"] == 8.5

    jan = res["monthly_summary"][0]
    assert jan["label"] == "Ene"
    assert jan["total"] == 2
    assert jan["done"] == 1
    assert jan["pending"] == 1
    assert jan["labores"] == 1
    assert jan["tratamientos"] == 1
    assert jan["estimated_hours"] == 6.5

    apr = res["monthly_summary"][3]
    assert apr["total"] == 1
    assert apr["tratamientos"] == 1


def test_suggest_seasonal_tasks_covers_major_spanish_crops():
    vine = suggest_seasonal_tasks_for_crop("Viñedo en vaso")
    assert any("Sarmentar" in t["title"] for t in vine)
    assert any(t["task_kind"] == "tratamiento" for t in vine)

    pistachio = suggest_seasonal_tasks_for_crop("Frutos secos (almendro / pistacho)")
    assert any(t["task_kind"] == "tratamiento" for t in pistachio)
    assert any(t["task_kind"] == "cosecha" for t in pistachio)

    olive = suggest_seasonal_tasks_for_crop("Olivar tradicional")
    assert any("aceituna" in t["title"].lower() for t in olive)
