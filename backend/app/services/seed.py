"""
Utilidades de inicialización por empresa (multi-tenant) y datos de demostración opcionales.
Cada empresa tiene su propio FarmProfile, parcelas, movimientos y simulaciones totalmente aislados.
"""

from datetime import date

from sqlalchemy.orm import Session

from app.models.models import Company, FarmProfile, Parcel, Transaction

DEFAULT_DEMO_MONTHLY_HOURS = {
    "E": 38,
    "F": 44,
    "M": 36,
    "A": 32,
    "My": 42,
    "Jn": 48,
    "Jl": 34,
    "Ag": 22,
    "S": 90,
    "O": 30,
    "N": 20,
    "D": 32,
}

EMPTY_MONTHLY_HOURS = {
    "E": 0,
    "F": 0,
    "M": 0,
    "A": 0,
    "My": 0,
    "Jn": 0,
    "Jl": 0,
    "Ag": 0,
    "S": 0,
    "O": 0,
    "N": 0,
    "D": 0,
}


def ensure_default_company(db: Session) -> Company:
    company = db.query(Company).order_by(Company.id.asc()).first()
    if company:
        return company
    company = Company(
        name="Explotación Familiar Principal",
        nif="B00000000",
        municipality="Villarta de San Juan",
        province="Ciudad Real",
        is_active=True,
    )
    db.add(company)
    db.commit()
    db.refresh(company)
    return company


def ensure_farm_profile(
    db: Session,
    company_id: int,
    default_farmer_name: str = "Usuario",
    with_demo_defaults: bool = False,
) -> FarmProfile:
    profile = db.query(FarmProfile).filter(FarmProfile.company_id == company_id).first()
    if profile:
        return profile
    company = db.query(Company).filter(Company.id == company_id).first()
    profile = FarmProfile(
        company_id=company_id,
        farmer_name=default_farmer_name,
        farm_name=company.name if company else "Mi Explotación",
        has_other_job=False,
        savings_eur=28700.0 if with_demo_defaults else 0.0,
        annual_debts_eur=0.0,
        free_hours_per_month=60.0 if with_demo_defaults else 160.0,
        peak_month="Septiembre",
        monthly_hours_json=dict(DEFAULT_DEMO_MONTHLY_HOURS if with_demo_defaults else EMPTY_MONTHLY_HOURS),
    )
    db.add(profile)
    db.commit()
    db.refresh(profile)
    return profile


def seed_demo_data(db: Session, company_id: int | None = None, force: bool = False) -> bool:
    if company_id is None:
        company = ensure_default_company(db)
        company_id = company.id

    profile = ensure_farm_profile(db, company_id, default_farmer_name="Virginia", with_demo_defaults=True)

    existing_parcels = db.query(Parcel).filter(Parcel.company_id == company_id).count()
    if existing_parcels > 0 and not force:
        return False

    if force:
        db.query(Transaction).filter(Transaction.company_id == company_id).delete()
        db.query(Parcel).filter(Parcel.company_id == company_id).delete()
        profile.savings_eur = 28700.0
        profile.has_other_job = True
        profile.free_hours_per_month = 60.0
        profile.monthly_hours_json = dict(DEFAULT_DEMO_MONTHLY_HOURS)
        db.commit()

    la_vega = Parcel(
        company_id=company_id,
        name="La Vega",
        crop_type="Viñedo en vaso",
        hectares=4.0,
        irrigation_type="goteo",
        notes="Candidata a preparar en espaldera para vendimiar a máquina.",
    )
    las_eras = Parcel(
        company_id=company_id,
        name="Las Eras",
        crop_type="Viñedo",
        hectares=3.0,
        irrigation_type="secano",
        notes="Falta confirmar kilos exactos entregados en cooperativa.",
    )
    el_cerro = Parcel(
        company_id=company_id,
        name="El Cerro",
        crop_type="Viñedo",
        hectares=3.0,
        irrigation_type="secano",
        notes="Parcela equilibrada en producción y costes.",
    )
    la_hoya = Parcel(
        company_id=company_id,
        name="La Hoya",
        crop_type="Viñedo viejo",
        hectares=2.0,
        irrigation_type="secano",
        notes="Da menos kilos por hectárea y cuesta casi lo mismo trabajarla.",
    )
    db.add_all([la_vega, las_eras, el_cerro, la_hoya])
    db.flush()

    year = date.today().year
    demo_transactions = [
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 25),
            concept="Entrega uva cooperativa (La Vega)",
            tx_type="ingreso",
            category="venta_cosecha",
            amount=11200.0,
            parcel_id=la_vega.id,
            status="confirmado",
            source="pdf",
            is_estimated=False,
            ai_confidence=0.98,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 20),
            concept="Vendimia a mano cuadrilla (La Vega)",
            tx_type="gasto",
            category="mano_de_obra",
            amount=4480.0,
            parcel_id=la_vega.id,
            status="confirmado",
            source="audio",
            is_estimated=False,
            labor_hours=90.0,
            ai_confidence=0.95,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 4, 14),
            concept="Abono, tratamientos y agua riego (La Vega)",
            tx_type="gasto",
            category="abono",
            amount=1920.0,
            parcel_id=la_vega.id,
            status="confirmado",
            source="imagen",
            is_estimated=False,
            ai_confidence=0.94,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 26),
            concept="Entrega uva estimada (falta confirmar kilos de Las Eras)",
            tx_type="ingreso",
            category="venta_cosecha",
            amount=7500.0,
            parcel_id=las_eras.id,
            status="confirmado",
            source="texto",
            is_estimated=True,
            ai_confidence=0.72,
            ai_notes="Cifra estimada: falta confirmar los kilos reales entregados.",
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 18),
            concept="Labores, tratamientos y vendimia (Las Eras)",
            tx_type="gasto",
            category="mano_de_obra",
            amount=4125.0,
            parcel_id=las_eras.id,
            status="confirmado",
            source="texto",
            is_estimated=True,
            labor_hours=45.0,
            ai_confidence=0.82,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 24),
            concept="Liquidación uva cooperativa (El Cerro)",
            tx_type="ingreso",
            category="venta_cosecha",
            amount=7650.0,
            parcel_id=el_cerro.id,
            status="confirmado",
            source="pdf",
            is_estimated=False,
            ai_confidence=0.97,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 5, 10),
            concept="Tratamientos fitosanitarios y azufre (El Cerro)",
            tx_type="gasto",
            category="fitosanitarios",
            amount=1350.0,
            parcel_id=el_cerro.id,
            status="confirmado",
            source="imagen",
            is_estimated=False,
            ai_confidence=0.95,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 21),
            concept="Vendimia y poda (El Cerro)",
            tx_type="gasto",
            category="mano_de_obra",
            amount=3000.0,
            parcel_id=el_cerro.id,
            status="confirmado",
            source="audio",
            is_estimated=False,
            labor_hours=42.0,
            ai_confidence=0.93,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 9, 27),
            concept="Entrega uva cooperativa (La Hoya)",
            tx_type="ingreso",
            category="venta_cosecha",
            amount=2400.0,
            parcel_id=la_hoya.id,
            status="confirmado",
            source="pdf",
            is_estimated=False,
            ai_confidence=0.96,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 3, 12),
            concept="Poda y labores de suelo (La Hoya)",
            tx_type="gasto",
            category="mano_de_obra",
            amount=1500.0,
            parcel_id=la_hoya.id,
            status="confirmado",
            source="audio",
            is_estimated=False,
            labor_hours=24.0,
            ai_confidence=0.92,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date(year, 6, 8),
            concept="Tratamientos y gasoil labores (La Hoya)",
            tx_type="gasto",
            category="gasoil",
            amount=1200.0,
            parcel_id=la_hoya.id,
            status="confirmado",
            source="imagen",
            is_estimated=False,
            ai_confidence=0.95,
        ),
        Transaction(
            company_id=company_id,
            tx_date=date.today(),
            concept="Factura de abono (620,00 €)",
            tx_type="gasto",
            category="abono",
            amount=620.0,
            parcel_id=None,
            status="pendiente",
            source="imagen",
            is_estimated=False,
            ai_confidence=0.94,
            ai_notes="¿Para qué parcela es esta factura? Elige una parcela o déjala para todas.",
        ),
    ]

    db.add_all(demo_transactions)
    db.commit()
    return True
