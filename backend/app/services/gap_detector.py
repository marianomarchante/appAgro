"""
Detector de Huecos Económicos (Costes críticos faltantes).

Evalúa de forma determinista qué gastos habituales de una explotación agrícola
no han sido registrados todavía, para evitar que el agricultor crea que gana
más dinero del que realmente le queda limpio.
"""

from __future__ import annotations

from typing import Any


# Reglas por tipo de cultivo (claves normalizadas en minúsculas)
CROP_SPECIFIC_GAPS: list[dict[str, Any]] = [
    {
        "crop_keywords": ["oliv", "aceitun"],
        "required_category": "mano_de_obra",
        "title": "Falta la poda y la recolección del olivar",
        "question": (
            "Para saber tu beneficio real en {parcel_name}, nos falta saber cuánto gastas "
            "aproximadamente en poda y recolección (cuadrilla o vareo). ¿Quieres añadirlo ahora?"
        ),
        "suggested_concept": "Poda y recolección en {parcel_name}",
        "priority": "alta",
    },
    {
        "crop_keywords": ["viñ", "vin", "uva"],
        "required_category": "mano_de_obra",
        "title": "Falta la vendimia y poda del viñedo",
        "question": (
            "En {parcel_name} no vemos gastos de poda ni vendimia. Sin ellos el beneficio "
            "parece mayor del real. ¿Quieres apuntar un importe estimado ahora?"
        ),
        "suggested_concept": "Poda y vendimia en {parcel_name}",
        "priority": "alta",
    },
    {
        "crop_keywords": ["almendr", "pistach", "frutal", "citric", "naranj"],
        "required_category": "agua",
        "title": "Falta el coste de agua o luz de riego",
        "question": (
            "No hemos encontrado recibos de agua ni luz de riego asociados a {parcel_name}. "
            "Si es de regadío, ¿quieres añadir cuánto pagas en campaña?"
        ),
        "suggested_concept": "Agua y luz de riego en {parcel_name}",
        "priority": "media",
    },
    {
        "crop_keywords": ["cereal", "trigo", "cebada", "maiz", "girasol"],
        "required_category": "semillas",
        "title": "Falta el gasto de semilla o siembra",
        "question": (
            "Para calcular el coste real por hectárea en {parcel_name}, nos falta el gasto "
            "de semillas o siembra de esta campaña. ¿Quieres añadirlo ahora?"
        ),
        "suggested_concept": "Semillas y siembra en {parcel_name}",
        "priority": "media",
    },
]

# Reglas globales de toda explotación agrícola
FARM_GLOBAL_GAPS: list[dict[str, Any]] = [
    {
        "category": "gasoil",
        "title": "Sin gastos de gasoil agrícola",
        "question": (
            "Todavía no hay ningún ticket o factura de gasoil. El combustible suele ser uno "
            "de los mayores gastos de la finca. ¿Quieres anotar tu gasto estimado o subir una factura?"
        ),
        "suggested_concept": "Gasoil agrícola de campaña",
        "priority": "alta",
    },
    {
        "category": "seguro_agrario",
        "title": "Falta el seguro agrario",
        "question": (
            "No vemos registrado el seguro agrario (Agroseguro) ni el de maquinaria. "
            "Añadirlo te dará una cifra más realista del dinero que te queda limpio. ¿Lo apuntamos?"
        ),
        "suggested_concept": "Seguro agrario de campaña",
        "priority": "alta",
    },
    {
        "category": "arrendamiento",
        "title": "¿Pagas renta o arrendamiento de tierras?",
        "question": (
            "No tienes apuntado ningún pago de arrendamiento. Si llevas tierras en renta, "
            "conviene incluirlo para no inflar el beneficio real. ¿Pagas alguna renta anual?"
        ),
        "suggested_concept": "Arrendamiento anual de tierras",
        "priority": "media",
    },
    {
        "category": "fitosanitarios",
        "title": "Sin tratamientos ni fitosanitarios",
        "question": (
            "No hay registrados tratamientos fitosanitarios ni herbicidas en la campaña. "
            "¿Has hecho alguna aplicación que falte por subir?"
        ),
        "suggested_concept": "Fitosanitarios y tratamientos",
        "priority": "media",
    },
    {
        "category": "mano_de_obra",
        "title": "Sin jornales ni mano de obra externa",
        "question": (
            "No aparece ningún coste de jornales ni servicios contratados. Si contratas "
            "ayuda en campañas fuertes, añádelo para saber lo que realmente te queda limpio."
        ),
        "suggested_concept": "Jornales y mano de obra",
        "priority": "alta",
    },
]


def detect_missing_data_gaps(
    transactions: list[dict[str, Any]],
    parcels: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Detecta de forma determinista huecos relevantes de información económica
    combinando reglas específicas por cultivo/parcela y reglas globales de la finca.
    """
    gaps: list[dict[str, Any]] = []
    seen_keys: set[str] = set()

    # Conjunto de categorías globales ya presentes en gastos
    global_expense_categories = {
        str(tx["category"]) for tx in transactions if tx.get("tx_type") == "gasto"
    }

    # 0. Detección específica de parcelas con dato estimado (falta confirmar kilos / ingresos reales)
    for parcel in parcels:
        pid = parcel["id"]
        parcel_txs = [tx for tx in transactions if tx.get("parcel_id") == pid]
        has_estimated_income = any(
            tx.get("tx_type") == "ingreso" and tx.get("is_estimated") for tx in parcel_txs
        )
        if has_estimated_income:
            key = f"parcel:{pid}:confirm_income"
            seen_keys.add(key)
            gaps.append(
                {
                    "id": key,
                    "priority": "alta",
                    "category": "venta_cosecha",
                    "parcel_id": pid,
                    "parcel_name": parcel["name"],
                    "title": f"Me falta un dato en {parcel['name']}",
                    "question": (
                        f"El beneficio de {parcel['name']} es todavía una estimación. "
                        f"¿Cuántos euros o kilos reales entregaste de {parcel['name']}?"
                    ),
                    "suggested_concept": f"Entrega real cosecha ({parcel['name']})",
                    "tx_type": "ingreso",
                }
            )

    # 1. Revisión específica por parcela y cultivo
    for parcel in parcels:
        pid = parcel["id"]
        crop_norm = f"{parcel.get('crop_type', '')} {parcel.get('name', '')}".lower()
        parcel_expense_cats = {
            str(tx["category"])
            for tx in transactions
            if tx.get("tx_type") == "gasto" and tx.get("parcel_id") == pid
        }

        for rule in CROP_SPECIFIC_GAPS:
            if any(kw in crop_norm for kw in rule["crop_keywords"]):
                req_cat = rule["required_category"]
                # Especial: si es almendro/olivar de secano explícito, no pedir agua
                if req_cat == "agua" and "secano" in crop_norm:
                    continue
                if req_cat not in parcel_expense_cats:
                    key = f"parcel:{pid}:{req_cat}"
                    if key not in seen_keys:
                        seen_keys.add(key)
                        gaps.append(
                            {
                                "id": key,
                                "priority": rule["priority"],
                                "category": req_cat,
                                "parcel_id": pid,
                                "parcel_name": parcel["name"],
                                "title": rule["title"],
                                "question": rule["question"].format(parcel_name=parcel["name"]),
                                "suggested_concept": rule["suggested_concept"].format(
                                    parcel_name=parcel["name"]
                                ),
                            }
                        )

    # 2. Revisión global de costes críticos de explotación
    for rule in FARM_GLOBAL_GAPS:
        cat = rule["category"]
        if cat not in global_expense_categories:
            # Evitar duplicar si ya tenemos un aviso de mano de obra por parcela
            if cat == "mano_de_obra" and any(g["category"] == "mano_de_obra" for g in gaps):
                continue
            key = f"global:{cat}"
            if key not in seen_keys:
                seen_keys.add(key)
                gaps.append(
                    {
                        "id": key,
                        "priority": rule["priority"],
                        "category": cat,
                        "parcel_id": None,
                        "parcel_name": None,
                        "title": rule["title"],
                        "question": rule["question"],
                        "suggested_concept": rule["suggested_concept"],
                    }
                )

    # Ordenar primero prioridad alta
    priority_rank = {"alta": 0, "media": 1, "baja": 2}
    gaps.sort(key=lambda g: priority_rank.get(g["priority"], 9))
    return gaps[:6]
