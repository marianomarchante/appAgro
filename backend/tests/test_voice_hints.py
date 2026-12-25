from app.schemas.schemas import ExtractedBatchAI, ExtractedMovementAI
from app.services.ai_service import (
    apply_voice_hints_override,
    build_batch_from_voice_hints,
)


def _sample_movement(**overrides) -> ExtractedMovementAI:
    base = {
        "fecha": "2026-12-25",
        "concepto": "Pagar en la mina",
        "tipo": "gasto",
        "categoria": "otros_gastos",
        "importe": 0.0,
        "parcela_o_cultivo": "la mina",
        "es_estimado": False,
        "horas_trabajo": 0.0,
        "confianza": 0.6,
        "nota_para_agricultor": "¿Para qué parcela es?",
    }
    base.update(overrides)
    return ExtractedMovementAI(**base)


def test_misheard_arado_overridden_by_dropdown_hints():
    batch = ExtractedBatchAI(
        movimientos=[_sample_movement()],
        resumen_corto="Pagar en la mina",
    )
    out = apply_voice_hints_override(
        batch,
        {"labor": "Arado", "parcel_name": "la Niña", "hours": 2.5},
    )
    assert len(out.movimientos) == 1
    m = out.movimientos[0]
    assert m.concepto == "Arado en la Niña"
    assert m.categoria == "maquinaria"
    assert m.tipo == "gasto"
    assert m.parcela_o_cultivo == "la Niña"
    assert m.horas_trabajo == 2.5
    assert "¿Para qué parcela es?" not in m.nota_para_agricultor
    assert "Arado en la Niña" in out.resumen_corto
    assert "2,5 h" in out.resumen_corto


def test_tratamiento_preserves_extra_voice_details_while_applying_parcel_and_hours():
    batch = ExtractedBatchAI(
        movimientos=[
            _sample_movement(
                concepto="Tratamiento con azufre mojable",
                categoria="fitosanitarios",
                importe=45.0,
                parcela_o_cultivo="",
                horas_trabajo=1.0,
            )
        ],
        resumen_corto="Tratamiento con azufre mojable 45 €",
    )
    out = apply_voice_hints_override(
        batch,
        {"labor": "Tratamiento", "parcel_name": "la Niña", "hours": 1.5},
    )
    m = out.movimientos[0]
    assert "azufre mojable" in m.concepto.lower()
    assert "la Niña" in m.concepto
    assert m.categoria == "fitosanitarios"
    assert m.importe == 45.0
    assert m.parcela_o_cultivo == "la Niña"
    assert m.horas_trabajo == 1.5
    assert "1,5 h" in out.resumen_corto


def test_empty_batch_falls_back_to_dropdown_hints():
    batch = ExtractedBatchAI(movimientos=[], resumen_corto="")
    out = apply_voice_hints_override(
        batch,
        {"labor": "Sarmentar", "parcel_name": "Viña Grande", "hours": 3.0},
    )
    assert len(out.movimientos) == 1
    m = out.movimientos[0]
    assert m.concepto == "Sarmentar en Viña Grande"
    assert m.categoria == "mano_de_obra"
    assert m.parcela_o_cultivo == "Viña Grande"
    assert m.horas_trabajo == 3.0


def test_recolectar_allows_income_when_voice_reports_sale():
    batch = ExtractedBatchAI(
        movimientos=[
            _sample_movement(
                concepto="Venta cosecha de almendra",
                tipo="ingreso",
                categoria="venta_cosecha",
                importe=3200.0,
                parcela_o_cultivo="la Niña",
                horas_trabajo=4.0,
            )
        ],
        resumen_corto="Venta cosecha de almendra en la Niña por 3200 €.",
    )
    out = apply_voice_hints_override(
        batch,
        {"labor": "Recolectar", "parcel_name": "la Niña", "hours": 4.0},
    )
    m = out.movimientos[0]
    assert m.tipo == "ingreso"
    assert m.categoria == "venta_cosecha"
    assert m.importe == 3200.0
    assert m.horas_trabajo == 4.0


def test_build_batch_from_voice_hints_only_hours_and_parcel():
    out = build_batch_from_voice_hints({"labor": None, "parcel_name": "la Niña", "hours": 0.5})
    assert len(out.movimientos) == 1
    m = out.movimientos[0]
    assert m.concepto == "Labor agrícola en la Niña"
    assert m.horas_trabajo == 0.5
    assert "0,5 h" in out.resumen_corto
