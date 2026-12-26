import logging
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import desc, func
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.db.session import get_db
from app.models.models import (
    Company,
    CueApplicator,
    CueConfig,
    CueEntry,
    CueEquipment,
    FarmProfile,
    Parcel,
    PlannedTask,
    SimulationRecord,
    Transaction,
    User,
)
from app.schemas.schemas import (
    ChangePasswordRequest,
    CompanyCreate,
    CompanyOut,
    CompanyUpdate,
    CropChangeSimRequest,
    CropStudyAnalyzeRequest,
    CropStudyExplainRequest,
    CueApplicatorCreate,
    CueConfigUpdate,
    CueEntryCreate,
    CueEquipmentCreate,
    CueTextExtractRequest,
    DecisionParseRequest,
    ExtractedBatchAI,
    FarmProfileOut,
    FarmProfileUpdate,
    IngestResponse,
    InitialAdminSetupRequest,
    IrrigationSimRequest,
    LoginRequest,
    MachinerySimRequest,
    MarketExplainRequest,
    MechanizeHarvestSimRequest,
    ParcelCreate,
    ParcelGroupRenameRequest,
    ParcelOut,
    ParcelUpdate,
    PlannedTaskCreate,
    PlannedTaskUpdate,
    PlanningSuggestRequest,
    SimulationExplainRequest,
    SimulationExplainResponse,
    TextIngestRequest,
    TransactionCreate,
    TransactionOut,
    TransactionUpdate,
    UserCreateAdmin,
    UserOut,
    UserUpdateAdmin,
)
from app.services import ai_service
from app.services.auth_service import (
    SESSION_COOKIE_NAME,
    clear_session_cookie,
    create_user_session,
    delete_session_by_token,
    get_active_company,
    get_current_user,
    hash_password,
    require_admin,
    set_session_cookie,
    verify_password,
)
from app.services.financial_engine import (
    AGRICULTURAL_CATEGORIES,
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
from app.services.market_prices import get_market_price_evolution, list_market_products
from app.services.sigpac_service import (
    list_municipalities as sigpac_list_municipalities,
    list_provinces as sigpac_list_provinces,
    lookup_by_point as sigpac_lookup_by_point,
    lookup_by_reference as sigpac_lookup_by_reference,
)
from app.services.weather_service import (
    compute_geojson_centroid,
    geocode_municipality,
    get_agricultural_forecast,
    get_parcel_rainfall_history,
)
from app.services.help_audio_service import (
    get_or_generate_help_audio,
    list_help_sections,
)
from app.services.planning_service import (
    build_cue_entry_payload_from_transaction,
    build_farm_assistant_snapshot,
    build_parcel_activities_summary,
    build_planning_summary,
    cue_entry_to_planning_item,
    should_include_transaction_in_planning,
    should_sync_transaction_to_cue,
    suggest_seasonal_tasks_for_crop,
    transaction_to_planning_item,
)
from app.services.agro_environment import (
    SOIL_TEXTURE_LABELS,
    build_smart_parcel_questions,
    fetch_historical_climate,
    fetch_soil_profile,
)
from app.services.crop_study_engine import (
    CropStudyInput,
    list_study_crops,
    run_crop_profitability_study,
)
from app.services.cue_service import (
    COMMON_FERTILIZERS,
    COMMON_PHYTOSANITARY_PRODUCTS,
    ENTRY_TYPE_LABELS,
    build_cue_csv_export,
    build_siex_json_export,
    compute_cue_dashboard,
)
from app.services.seed import (
    EMPTY_MONTHLY_HOURS,
    ensure_default_company,
    ensure_farm_profile,
    seed_demo_data,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["AgroCopiloto"])


def _user_to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,  # type: ignore[arg-type]
        company_id=user.company_id,
        company_name=user.company.name if user.company else None,
        company_nif=user.company.nif if user.company else None,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


def _company_to_out(db: Session, company: Company) -> CompanyOut:
    users_count = db.query(func.count(User.id)).filter(User.company_id == company.id).scalar() or 0
    parcels_count = db.query(func.count(Parcel.id)).filter(Parcel.company_id == company.id).scalar() or 0
    return CompanyOut(
        id=company.id,
        name=company.name,
        nif=company.nif,
        address=company.address,
        municipality=company.municipality,
        province=company.province,
        postal_code=company.postal_code,
        phone=company.phone,
        email=company.email,
        is_active=company.is_active,
        enable_crop_studies=bool(company.enable_crop_studies),
        enable_decisions=bool(company.enable_decisions),
        users_count=int(users_count),
        parcels_count=int(parcels_count),
        created_at=company.created_at,
    )


def _profile_to_dict(profile: FarmProfile) -> dict[str, Any]:
    return {
        "id": profile.id,
        "farmer_name": profile.farmer_name,
        "farm_name": profile.farm_name,
        "has_other_job": profile.has_other_job,
        "savings_eur": profile.savings_eur,
        "annual_debts_eur": profile.annual_debts_eur,
        "free_hours_per_month": profile.free_hours_per_month,
        "peak_month": profile.peak_month,
        "monthly_hours_json": profile.monthly_hours_json or {},
    }


def _tx_to_out(tx: Transaction) -> TransactionOut:
    return TransactionOut(
        id=tx.id,
        tx_date=tx.tx_date,
        concept=tx.concept,
        tx_type=tx.tx_type,  # type: ignore[arg-type]
        category=tx.category,  # type: ignore[arg-type]
        amount=tx.amount,
        parcel_id=tx.parcel_id,
        parcel_name=tx.parcel.name if tx.parcel else None,
        status=tx.status,  # type: ignore[arg-type]
        source=tx.source,  # type: ignore[arg-type]
        is_estimated=bool(tx.is_estimated),
        labor_hours=tx.labor_hours,
        file_path=tx.file_path,
        original_filename=tx.original_filename,
        ai_confidence=tx.ai_confidence,
        ai_notes=tx.ai_notes,
        raw_input=tx.raw_input,
        created_at=tx.created_at,
    )


def _verify_parcel_belongs_to_company(db: Session, parcel_id: int | None, company_id: int) -> None:
    if parcel_id is None:
        return
    exists = (
        db.query(Parcel.id)
        .filter(Parcel.id == parcel_id, Parcel.company_id == company_id)
        .first()
    )
    if not exists:
        raise HTTPException(
            status_code=400,
            detail="La parcela seleccionada no pertenece a esta empresa.",
        )


def _match_parcel_id(parcel_name: str, parcels: list[Parcel]) -> int | None:
    if not parcel_name:
        return None
    target = parcel_name.strip().lower()
    if not target:
        return None
    for p in parcels:
        if p.name.lower() == target:
            return p.id
    for p in parcels:
        if target in p.name.lower() or p.name.lower() in target or target in p.crop_type.lower():
            return p.id
    return None


def _parse_iso_date(raw: str) -> date:
    try:
        return datetime.strptime(raw.strip()[:10], "%Y-%m-%d").date()
    except Exception:
        return date.today()


async def _read_and_save_upload(
    upload: UploadFile, subdir: str, company_id: int
) -> tuple[bytes, str, str]:
    settings = get_settings()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    content = await upload.read()
    if not content:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"El archivo supera el tamaño máximo permitido ({settings.max_upload_mb} MB).",
        )

    orig_name = Path(upload.filename or "archivo").name
    ext = Path(orig_name).suffix.lower()[:12]
    target_dir = settings.upload_path / f"company_{company_id}" / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}{ext}"
    full_path = target_dir / stored_name
    full_path.write_bytes(content)
    relative_path = f"company_{company_id}/{subdir}/{stored_name}"
    return content, relative_path, orig_name


def _persist_extracted_batch(
    db: Session,
    company_id: int,
    batch: ExtractedBatchAI,
    parcels: list[Parcel],
    source: str,
    file_path: str | None = None,
    original_filename: str | None = None,
    raw_input: str | None = None,
    forced_parcel_id: int | None = None,
    allow_zero_amount: bool = False,
) -> list[TransactionOut]:
    created: list[Transaction] = []
    for item in batch.movimientos:
        amount = abs(float(item.importe))
        hours = abs(float(item.horas_trabajo)) if item.horas_trabajo and item.horas_trabajo > 0 else None
        if amount <= 0 and not hours and not allow_zero_amount:
            continue
        parcel_id = forced_parcel_id if forced_parcel_id is not None else _match_parcel_id(item.parcela_o_cultivo, parcels)
        tx = Transaction(
            company_id=company_id,
            tx_date=_parse_iso_date(item.fecha),
            concept=item.concepto.strip()[:240] or "Movimiento agrícola",
            tx_type=item.tipo,
            category=item.categoria,
            amount=round(amount, 2),
            parcel_id=parcel_id,
            status="pendiente",
            source=source,
            is_estimated=bool(item.es_estimado),
            labor_hours=round(hours, 2) if hours is not None else None,
            file_path=file_path,
            original_filename=original_filename,
            ai_confidence=max(0.0, min(1.0, float(item.confianza))),
            ai_notes=item.nota_para_agricultor.strip() or None,
            raw_input=raw_input[:1500] if raw_input else None,
        )
        db.add(tx)
        created.append(tx)

    db.commit()
    result: list[TransactionOut] = []
    for tx in created:
        db.refresh(tx)
        tx_full = (
            db.query(Transaction)
            .options(joinedload(Transaction.parcel))
            .filter(Transaction.id == tx.id, Transaction.company_id == company_id)
            .first()
        )
        if tx_full:
            result.append(_tx_to_out(tx_full))
    return result


# ==============================================================================
# SALUD (PÚBLICO PARA DOCKER / CLOUDFLARE)
# ==============================================================================


@router.get("/health")
def health_check() -> dict[str, Any]:
    settings = get_settings()
    return {
        "status": "ok",
        "service": "agrocopiloto-backend",
        "gemini_configured": settings.has_valid_gemini_key,
        "models": {
            "fast": settings.gemini_model_fast,
            "pro": settings.gemini_model_pro,
        },
    }


# ==============================================================================
# AYUDA POR AUDIO PARA CADA SECCIÓN DE LA APP (CACHÉ PERSISTENTE EN DISCO)
# ==============================================================================


@router.get("/help/sections")
def get_help_sections(
    _current_user: User = Depends(get_current_user),
) -> list[dict[str, Any]]:
    return list_help_sections()


@router.get("/help/audio/{section_key}")
def get_help_audio(
    section_key: str,
    _current_user: User = Depends(get_current_user),
) -> FileResponse:
    try:
        audio_path = get_or_generate_help_audio(section_key)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail="Sección de ayuda no encontrada.") from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.warning("Error generando audio de ayuda para '%s': %s", section_key, exc)
        raise HTTPException(
            status_code=502,
            detail="No se pudo generar el mensaje de audio de ayuda en este momento.",
        ) from exc

    return FileResponse(
        path=audio_path,
        media_type="audio/wav",
        filename=f"ayuda-{section_key}.wav",
        headers={"Cache-Control": "public, max-age=86400"},
    )


# ==============================================================================
# AUTENTICACIÓN Y SESIONES (SOLO USUARIOS REGISTRADOS)
# ==============================================================================


@router.get("/auth/status")
def auth_status(db: Session = Depends(get_db)) -> dict[str, bool]:
    user_count = db.query(func.count(User.id)).scalar() or 0
    return {"needs_setup": user_count == 0}


@router.post("/auth/setup")
def initial_admin_setup(
    payload: InitialAdminSetupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """
    Crea el primer usuario administrador únicamente cuando no existe ningún usuario en la BD.
    Tras crear este primer administrador, nadie puede auto-registrarse; solo el administrador da altas.
    """
    existing = db.query(func.count(User.id)).scalar() or 0
    if existing > 0:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="El sistema ya está inicializado. Pide acceso al administrador.",
        )

    company = ensure_default_company(db)
    company.name = payload.company_name.strip()
    company.nif = payload.company_nif.strip().upper()
    db.flush()

    email_norm = payload.email.strip().lower()
    admin = User(
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="admin",
        company_id=company.id,
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)

    ensure_farm_profile(db, company.id, default_farmer_name=admin.full_name.split()[0])

    raw_token = create_user_session(db, admin)
    set_session_cookie(response, request, raw_token)

    admin_full = db.query(User).options(joinedload(User.company)).filter(User.id == admin.id).first()
    assert admin_full is not None
    return {
        "user": _user_to_out(admin_full),
        "active_company": _company_to_out(db, company),
    }


@router.post("/auth/login")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    email_norm = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.company))
        .filter(User.email == email_norm)
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Correo o contraseña incorrectos.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta está desactivada. Contacta con el administrador.",
        )
    if user.role != "admin" and (not user.company or not user.company.is_active):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu empresa no está activa o tu usuario no tiene empresa vinculada.",
        )

    raw_token = create_user_session(db, user)
    set_session_cookie(response, request, raw_token)

    active_company = user.company
    if not active_company and user.role == "admin":
        active_company = (
            db.query(Company)
            .filter(Company.is_active.is_(True))
            .order_by(Company.id.asc())
            .first()
        )

    return {
        "user": _user_to_out(user),
        "active_company": _company_to_out(db, active_company) if active_company else None,
    }


@router.post("/auth/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> dict[str, str]:
    raw_token = request.cookies.get(SESSION_COOKIE_NAME)
    delete_session_by_token(db, raw_token)
    clear_session_cookie(response, request)
    return {"message": "Sesión cerrada correctamente."}


@router.get("/auth/me")
def get_me(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    active_company: Company | None = None
    try:
        active_company = get_active_company(request=request, current_user=current_user, db=db)
    except HTTPException:
        active_company = None

    companies_list: list[CompanyOut] = []
    if current_user.role == "admin":
        all_companies = db.query(Company).order_by(Company.name.asc()).all()
        companies_list = [_company_to_out(db, c) for c in all_companies]

    return {
        "user": _user_to_out(current_user),
        "active_company": _company_to_out(db, active_company) if active_company else None,
        "available_companies": companies_list,
    }


@router.post("/auth/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=400, detail="La contraseña actual no coincide.")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"message": "Contraseña actualizada correctamente."}


# ==============================================================================
# ADMINISTRACIÓN: GESTIÓN DE EMPRESAS Y USUARIOS (SOLO ADMIN)
# ==============================================================================


@router.get("/admin/companies", response_model=list[CompanyOut])
def admin_list_companies(
    _admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    companies = db.query(Company).order_by(Company.name.asc()).all()
    return [_company_to_out(db, c) for c in companies]


@router.post("/admin/companies", response_model=CompanyOut, status_code=status.HTTP_201_CREATED)
def admin_create_company(
    payload: CompanyCreate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    nif_norm = payload.nif.strip().upper()
    existing = db.query(Company).filter(Company.nif == nif_norm).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Ya existe una empresa con NIF {nif_norm}.")

    data = payload.model_dump(exclude={"seed_demo"})
    data["nif"] = nif_norm
    data["name"] = payload.name.strip()
    company = Company(**data)
    db.add(company)
    db.commit()
    db.refresh(company)

    ensure_farm_profile(
        db,
        company.id,
        default_farmer_name=company.name,
        with_demo_defaults=payload.seed_demo,
    )
    if payload.seed_demo:
        seed_demo_data(db, company_id=company.id, force=False)

    return _company_to_out(db, company)


@router.put("/admin/companies/{company_id}", response_model=CompanyOut)
def admin_update_company(
    company_id: int,
    payload: CompanyUpdate,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    updates = payload.model_dump(exclude_unset=True)
    if "nif" in updates and updates["nif"]:
        nif_norm = updates["nif"].strip().upper()
        dup = db.query(Company).filter(Company.nif == nif_norm, Company.id != company_id).first()
        if dup:
            raise HTTPException(status_code=409, detail=f"Ya existe otra empresa con NIF {nif_norm}.")
        updates["nif"] = nif_norm

    for field, value in updates.items():
        setattr(company, field, value)
    db.commit()
    db.refresh(company)
    return _company_to_out(db, company)


@router.delete("/admin/companies/{company_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_company(
    company_id: int,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    db.delete(company)
    db.commit()


@router.get("/admin/users", response_model=list[UserOut])
def admin_list_users(
    _admin: User = Depends(require_admin), db: Session = Depends(get_db)
):
    users = (
        db.query(User)
        .options(joinedload(User.company))
        .order_by(User.created_at.desc())
        .all()
    )
    return [_user_to_out(u) for u in users]


@router.post("/admin/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: UserCreateAdmin,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    email_norm = payload.email.strip().lower()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=409, detail="Ya existe un usuario con ese correo.")

    if payload.role == "user" and not payload.company_id:
        raise HTTPException(
            status_code=400,
            detail="Todo usuario estándar debe estar vinculado a una empresa.",
        )

    if payload.company_id is not None:
        comp = db.query(Company).filter(Company.id == payload.company_id).first()
        if not comp:
            raise HTTPException(status_code=404, detail="La empresa seleccionada no existe.")

    user = User(
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        company_id=payload.company_id,
        is_active=payload.is_active,
    )
    db.add(user)
    db.commit()

    user_full = db.query(User).options(joinedload(User.company)).filter(User.id == user.id).first()
    assert user_full is not None
    return _user_to_out(user_full)


@router.put("/admin/users/{user_id}", response_model=UserOut)
def admin_update_user(
    user_id: int,
    payload: UserUpdateAdmin,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")

    updates = payload.model_dump(exclude_unset=True)
    if "email" in updates and updates["email"]:
        email_norm = updates["email"].strip().lower()
        dup = db.query(User).filter(User.email == email_norm, User.id != user_id).first()
        if dup:
            raise HTTPException(status_code=409, detail="Ya existe otro usuario con ese correo.")
        updates["email"] = email_norm

    new_role = updates.get("role", user.role)
    new_company_id = updates.get("company_id", user.company_id)
    if new_role == "user" and not new_company_id:
        raise HTTPException(
            status_code=400,
            detail="Un usuario estándar debe permanecer vinculado a una empresa.",
        )
    if user.id == admin.id and updates.get("is_active") is False:
        raise HTTPException(status_code=400, detail="No puedes desactivar tu propia cuenta de administrador.")
    if user.id == admin.id and new_role != "admin":
        raise HTTPException(status_code=400, detail="No puedes quitarte el rol de administrador a ti mismo.")

    if "password" in updates:
        pwd = updates.pop("password")
        if pwd:
            user.password_hash = hash_password(pwd)

    for field, value in updates.items():
        setattr(user, field, value)

    db.commit()
    user_full = db.query(User).options(joinedload(User.company)).filter(User.id == user.id).first()
    assert user_full is not None
    return _user_to_out(user_full)


@router.delete("/admin/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="No puedes borrar tu propia cuenta.")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    db.delete(user)
    db.commit()


# ==============================================================================
# CATEGORÍAS, PERFIL Y SOBERANÍA DE DATOS (AISLADO POR EMPRESA)
# ==============================================================================


@router.get("/categories")
def list_categories(_user: User = Depends(get_current_user)) -> list[dict[str, str]]:
    return [
        {"key": key, "label": meta["label"], "default_type": meta["default_type"]}
        for key, meta in AGRICULTURAL_CATEGORIES.items()
    ]


@router.get("/profile", response_model=FarmProfileOut)
def get_profile(
    company: Company = Depends(get_active_company),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    first_name = current_user.full_name.split()[0] if current_user.full_name else "Virginia"
    return ensure_farm_profile(db, company.id, default_farmer_name=first_name)


@router.put("/profile", response_model=FarmProfileOut)
def update_profile(
    payload: FarmProfileUpdate,
    company: Company = Depends(get_active_company),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    first_name = current_user.full_name.split()[0] if current_user.full_name else "Virginia"
    profile = ensure_farm_profile(db, company.id, default_farmer_name=first_name)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile


@router.get("/export")
def export_all_data(
    company: Company = Depends(get_active_company),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Exporta únicamente los datos de la empresa del usuario actual."""
    first_name = current_user.full_name.split()[0] if current_user.full_name else "Virginia"
    profile = ensure_farm_profile(db, company.id, default_farmer_name=first_name)
    parcels = (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id)
        .order_by(Parcel.name.asc())
        .all()
    )
    txs = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.company_id == company.id)
        .order_by(Transaction.tx_date.asc())
        .all()
    )
    sims = (
        db.query(SimulationRecord)
        .filter(SimulationRecord.company_id == company.id)
        .order_by(desc(SimulationRecord.created_at))
        .all()
    )
    return {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "company": {"id": company.id, "name": company.name, "nif": company.nif},
        "profile": _profile_to_dict(profile),
        "parcels": [
            {
                "id": p.id,
                "name": p.name,
                "crop_type": p.crop_type,
                "hectares": p.hectares,
                "irrigation_type": p.irrigation_type,
                "notes": p.notes,
            }
            for p in parcels
        ],
        "transactions": [_tx_to_out(tx).model_dump(mode="json") for tx in txs],
        "simulations": [
            {
                "id": s.id,
                "simulator_type": s.simulator_type,
                "title": s.title,
                "inputs": s.inputs_json,
                "results": s.results_json,
                "ai_explanation": s.ai_explanation_json,
                "created_at": s.created_at.isoformat(),
            }
            for s in sims
        ],
    }


@router.delete("/data")
def clear_all_farm_data(
    company: Company = Depends(get_active_company), db: Session = Depends(get_db)
) -> dict[str, str]:
    """Borra únicamente los datos de la empresa activa."""
    db.query(Transaction).filter(Transaction.company_id == company.id).delete()
    db.query(Parcel).filter(Parcel.company_id == company.id).delete()
    db.query(SimulationRecord).filter(SimulationRecord.company_id == company.id).delete()
    profile = db.query(FarmProfile).filter(FarmProfile.company_id == company.id).first()
    if profile:
        profile.savings_eur = 0.0
        profile.monthly_hours_json = dict(EMPTY_MONTHLY_HOURS)
    db.commit()
    return {"message": f"Todos los datos de '{company.name}' han sido borrados."}


@router.post("/demo/reset")
def reset_demo_data(
    company: Company = Depends(get_active_company), db: Session = Depends(get_db)
) -> dict[str, str]:
    seed_demo_data(db, company_id=company.id, force=True)
    return {"message": f"Datos de ejemplo cargados en '{company.name}'."}


# ==============================================================================
# PARCELAS / CULTIVOS (AISLADO POR EMPRESA)
# ==============================================================================


def _sync_transaction_to_cue_if_applicable(db: Session, tx: Transaction) -> CueEntry | None:
    """
    Si una transacción confirmada corresponde a una labor, tratamiento, abonado,
    riego o cosecha, garantiza su incorporación automática (sin duplicados) en el
    Cuaderno Digital de Explotación (CUE).
    """
    if tx.status != "confirmado":
        return None

    parcel: Parcel | None = None
    if tx.parcel_id is not None:
        parcel = (
            db.query(Parcel)
            .filter(Parcel.id == tx.parcel_id, Parcel.company_id == tx.company_id)
            .first()
        )

    existing = (
        db.query(CueEntry)
        .filter(
            CueEntry.company_id == tx.company_id,
            CueEntry.linked_transaction_id == tx.id,
        )
        .first()
    )
    if existing is not None:
        existing.entry_date = tx.tx_date
        existing.parcel_id = parcel.id if parcel else tx.parcel_id
        if parcel:
            existing.sigpac_ref = existing.sigpac_ref or parcel.sigpac_ref
            existing.crop_name = existing.crop_name or parcel.crop_type
            existing.treated_area_ha = existing.treated_area_ha or parcel.hectares
        existing.cost_eur = round(float(tx.amount), 2) if tx.amount and tx.amount > 0 else None
        return existing

    tx_dict = {
        "id": tx.id,
        "tx_date": tx.tx_date,
        "concept": tx.concept,
        "tx_type": tx.tx_type,
        "category": tx.category,
        "amount": tx.amount,
        "parcel_id": tx.parcel_id,
        "status": tx.status,
        "source": tx.source,
        "labor_hours": tx.labor_hours,
        "ai_notes": tx.ai_notes,
    }
    if not should_sync_transaction_to_cue(tx_dict):
        return None

    parcel_dict = (
        {
            "id": parcel.id,
            "name": parcel.name,
            "crop_type": parcel.crop_type,
            "hectares": parcel.hectares,
            "sigpac_ref": parcel.sigpac_ref,
        }
        if parcel
        else None
    )
    cue_fields = build_cue_entry_payload_from_transaction(tx_dict, parcel_dict)

    applicator_id: int | None = None
    equipment_id: int | None = None
    if cue_fields["entry_type"] == "fitosanitario":
        default_app = (
            db.query(CueApplicator)
            .filter(
                CueApplicator.company_id == tx.company_id,
                CueApplicator.is_default.is_(True),
            )
            .first()
        )
        if default_app:
            applicator_id = default_app.id
        default_eq = (
            db.query(CueEquipment)
            .filter(
                CueEquipment.company_id == tx.company_id,
                CueEquipment.is_default.is_(True),
            )
            .first()
        )
        if default_eq:
            equipment_id = default_eq.id

    entry = CueEntry(
        company_id=tx.company_id,
        applicator_id=applicator_id,
        equipment_id=equipment_id,
        **cue_fields,
    )
    db.add(entry)
    db.flush()
    return entry


@router.get("/parcels", response_model=list[ParcelOut])
def list_parcels(
    company: Company = Depends(get_active_company), db: Session = Depends(get_db)
):
    return (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id)
        .order_by(Parcel.name.asc())
        .all()
    )


@router.get("/parcels/activities")
def get_parcel_activities(
    parcel_ids: str | None = Query(default=None, description="IDs de parcela separados por coma"),
    parcel_group: str | None = Query(default=None, max_length=140),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """
    Devuelve todas las labores, tratamientos, abonados, riegos y cosechas
    (Cuaderno Digital CUE + registros confirmados/pendientes + Planing) de una
    parcela o grupo de parcelas, ordenados de más reciente a más antiguo.
    """
    parsed_ids = [
        int(x.strip()) for x in (parcel_ids or "").split(",") if x.strip().isdigit()
    ]
    clean_group = (parcel_group or "").strip()

    company_parcels_q = db.query(Parcel).filter(Parcel.company_id == company.id)
    if parsed_ids:
        matched_parcels = company_parcels_q.filter(Parcel.id.in_(parsed_ids)).all()
    elif clean_group:
        matched_parcels = company_parcels_q.filter(
            func.lower(Parcel.name) == clean_group.lower()
        ).all()
    else:
        matched_parcels = []

    target_ids = {p.id for p in matched_parcels}
    target_names_lower = {p.name.strip().lower() for p in matched_parcels if p.name}
    if clean_group:
        target_names_lower.add(clean_group.lower())

    if not target_ids and not target_names_lower:
        return {"items": [], "summary": build_parcel_activities_summary([])}

    # 1. Anotaciones del Cuaderno Digital (CUE)
    cue_rows: list[CueEntry] = []
    if target_ids:
        cue_rows = (
            db.query(CueEntry)
            .options(joinedload(CueEntry.parcel))
            .filter(
                CueEntry.company_id == company.id,
                CueEntry.parcel_id.in_(target_ids),
            )
            .order_by(desc(CueEntry.entry_date), desc(CueEntry.id))
            .all()
        )

    # 2. Registros / movimientos de la parcela
    tx_rows: list[Transaction] = []
    if target_ids:
        tx_rows = (
            db.query(Transaction)
            .options(joinedload(Transaction.parcel))
            .filter(
                Transaction.company_id == company.id,
                Transaction.parcel_id.in_(target_ids),
            )
            .order_by(desc(Transaction.tx_date), desc(Transaction.id))
            .all()
        )

    # 3. Tareas programadas del Planing (por parcel_id o por nombre de grupo)
    planned_all = (
        db.query(PlannedTask)
        .options(joinedload(PlannedTask.parcel))
        .filter(PlannedTask.company_id == company.id)
        .all()
    )
    planned_rows = [
        r
        for r in planned_all
        if (r.parcel_id is not None and r.parcel_id in target_ids)
        or (
            (r.parcel_group_name or "").strip().lower() in target_names_lower
            and bool((r.parcel_group_name or "").strip())
        )
    ]

    tx_by_id = {tx.id: tx for tx in tx_rows}
    linked_tx_ids = {
        e.linked_transaction_id for e in cue_rows if e.linked_transaction_id is not None
    }

    items: list[dict[str, Any]] = []
    for entry in cue_rows:
        linked_tx = tx_by_id.get(entry.linked_transaction_id) if entry.linked_transaction_id else None
        items.append(
            cue_entry_to_planning_item(
                {
                    "id": entry.id,
                    "entry_type": entry.entry_type,
                    "entry_date": entry.entry_date,
                    "recorded_at": entry.recorded_at,
                    "parcel_id": entry.parcel_id,
                    "parcel_name": entry.parcel.name if entry.parcel else None,
                    "crop_name": entry.crop_name,
                    "treated_area_ha": entry.treated_area_ha,
                    "product_name": entry.product_name,
                    "mapa_reg_number": entry.mapa_reg_number,
                    "pest_target": entry.pest_target,
                    "dose_value": entry.dose_value,
                    "dose_unit": entry.dose_unit,
                    "broth_volume_l_ha": entry.broth_volume_l_ha,
                    "safety_days": entry.safety_days,
                    "fertilizer_type": entry.fertilizer_type,
                    "n_pct": entry.n_pct,
                    "p_pct": entry.p_pct,
                    "k_pct": entry.k_pct,
                    "water_m3_ha": entry.water_m3_ha,
                    "irrigation_system": entry.irrigation_system,
                    "harvest_kg": entry.harvest_kg,
                    "harvest_destination": entry.harvest_destination,
                    "batch_lot": entry.batch_lot,
                    "cost_eur": entry.cost_eur,
                    "notes": entry.notes,
                },
                linked_labor_hours=linked_tx.labor_hours if linked_tx else None,
            )
        )

    for tx in tx_rows:
        if tx.id in linked_tx_ids:
            continue
        tx_payload = {
            "id": tx.id,
            "tx_date": tx.tx_date,
            "concept": tx.concept,
            "tx_type": tx.tx_type,
            "category": tx.category,
            "amount": tx.amount,
            "parcel_id": tx.parcel_id,
            "parcel_name": tx.parcel.name if tx.parcel else None,
            "status": tx.status,
            "source": tx.source,
            "is_estimated": bool(tx.is_estimated),
            "labor_hours": tx.labor_hours,
            "ai_notes": tx.ai_notes,
            "created_at": tx.created_at,
        }
        if not should_include_transaction_in_planning(tx_payload):
            continue
        items.append(transaction_to_planning_item(tx_payload))

    for r in planned_rows:
        items.append(_planned_task_to_dict(r))

    # Orden más reciente primero (igual que las cuentas en TraceabilityDrawer)
    items.sort(
        key=lambda item: (
            int(item["campaign_year"]),
            int(item["month"]),
            int(item["planned_day"]) if item["planned_day"] is not None else 0,
            1 if item["source_type"] != "planing" else 0,
            int(item["id"]),
        ),
        reverse=True,
    )

    return {
        "items": items,
        "summary": build_parcel_activities_summary(items),
    }


@router.post("/parcels", response_model=ParcelOut, status_code=status.HTTP_201_CREATED)
def create_parcel(
    payload: ParcelCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    data = payload.model_dump()
    clean_name = data["name"].strip()
    clean_crop = data["crop_type"].strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="El nombre de la parcela no puede estar vacío.")
    if not clean_crop:
        raise HTTPException(status_code=400, detail="El cultivo de la parcela no puede estar vacío.")
    data["name"] = clean_name
    data["crop_type"] = clean_crop
    parcel = Parcel(company_id=company.id, **data)
    db.add(parcel)
    db.commit()
    db.refresh(parcel)
    return parcel


@router.put("/parcels/{parcel_id}", response_model=ParcelOut)
def update_parcel(
    parcel_id: int,
    payload: ParcelUpdate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    parcel = (
        db.query(Parcel)
        .filter(Parcel.id == parcel_id, Parcel.company_id == company.id)
        .first()
    )
    if not parcel:
        raise HTTPException(status_code=404, detail="Parcela no encontrada.")
    updates = payload.model_dump(exclude_unset=True)
    if "name" in updates and updates["name"] is not None:
        clean_name = updates["name"].strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="El nombre de la parcela no puede estar vacío.")
        updates["name"] = clean_name
    if "crop_type" in updates and updates["crop_type"] is not None:
        clean_crop = updates["crop_type"].strip()
        if not clean_crop:
            raise HTTPException(status_code=400, detail="El cultivo de la parcela no puede estar vacío.")
        updates["crop_type"] = clean_crop
    for field, value in updates.items():
        setattr(parcel, field, value)
    db.commit()
    db.refresh(parcel)
    return parcel


@router.post("/parcels/rename-group")
def rename_parcel_group(
    payload: ParcelGroupRenameRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    clean_name = payload.new_name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="El nombre identificativo no puede estar vacío.")

    unique_ids = list(dict.fromkeys(payload.parcel_ids))
    parcels = (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id, Parcel.id.in_(unique_ids))
        .all()
    )
    if not parcels:
        raise HTTPException(status_code=404, detail="No se encontraron parcelas válidas para renombrar.")

    for p in parcels:
        p.name = clean_name
    db.commit()
    return {"updated": len(parcels), "new_name": clean_name, "parcel_ids": [p.id for p in parcels]}


@router.delete("/parcels/{parcel_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_parcel(
    parcel_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> None:
    parcel = (
        db.query(Parcel)
        .filter(Parcel.id == parcel_id, Parcel.company_id == company.id)
        .first()
    )
    if not parcel:
        raise HTTPException(status_code=404, detail="Parcela no encontrada.")
    # Desvincular movimientos económicos y apuntes del cuaderno de campo sin perder el histórico
    db.query(Transaction).filter(
        Transaction.company_id == company.id,
        Transaction.parcel_id == parcel.id,
    ).update({Transaction.parcel_id: None}, synchronize_session=False)
    db.query(CueEntry).filter(
        CueEntry.company_id == company.id,
        CueEntry.parcel_id == parcel.id,
    ).update({CueEntry.parcel_id: None}, synchronize_session=False)
    db.delete(parcel)
    db.commit()


# ==============================================================================
# MOVIMIENTOS Y TRAZABILIDAD (AISLADO POR EMPRESA)
# ==============================================================================


@router.get("/transactions", response_model=list[TransactionOut])
def list_transactions(
    status_filter: str | None = Query(default=None, alias="status"),
    parcel_id: int | None = None,
    category: str | None = None,
    tx_type: str | None = None,
    ids: str | None = Query(default=None, description="Lista de IDs separados por coma"),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> list[TransactionOut]:
    query = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.company_id == company.id)
    )

    if ids:
        parsed_ids = [int(x.strip()) for x in ids.split(",") if x.strip().isdigit()]
        if not parsed_ids:
            return []
        query = query.filter(Transaction.id.in_(parsed_ids))
    if status_filter:
        query = query.filter(Transaction.status == status_filter)
    if parcel_id is not None:
        query = query.filter(Transaction.parcel_id == parcel_id)
    if category:
        query = query.filter(Transaction.category == category)
    if tx_type:
        query = query.filter(Transaction.tx_type == tx_type)

    rows = query.order_by(desc(Transaction.tx_date), desc(Transaction.id)).limit(300).all()
    return [_tx_to_out(tx) for tx in rows]


@router.post("/transactions", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> TransactionOut:
    _verify_parcel_belongs_to_company(db, payload.parcel_id, company.id)
    tx = Transaction(company_id=company.id, **payload.model_dump())
    db.add(tx)
    db.flush()
    _sync_transaction_to_cue_if_applicable(db, tx)
    db.commit()
    tx_full = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.id == tx.id, Transaction.company_id == company.id)
        .first()
    )
    assert tx_full is not None
    return _tx_to_out(tx_full)


@router.put("/transactions/{tx_id}", response_model=TransactionOut)
def update_transaction(
    tx_id: int,
    payload: TransactionUpdate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> TransactionOut:
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.company_id == company.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado.")
    updates = payload.model_dump(exclude_unset=True)
    if "parcel_id" in updates:
        _verify_parcel_belongs_to_company(db, updates["parcel_id"], company.id)
    for field, value in updates.items():
        setattr(tx, field, value)
    db.flush()
    _sync_transaction_to_cue_if_applicable(db, tx)
    db.commit()
    tx_full = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.id == tx.id, Transaction.company_id == company.id)
        .first()
    )
    assert tx_full is not None
    return _tx_to_out(tx_full)


@router.post("/transactions/{tx_id}/confirm", response_model=TransactionOut)
def confirm_transaction(
    tx_id: int,
    payload: TransactionUpdate | None = None,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> TransactionOut:
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.company_id == company.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado.")
    if payload is not None:
        updates = payload.model_dump(exclude_unset=True)
        if "parcel_id" in updates:
            _verify_parcel_belongs_to_company(db, updates["parcel_id"], company.id)
        for field, value in updates.items():
            setattr(tx, field, value)
    tx.status = "confirmado"
    db.flush()
    _sync_transaction_to_cue_if_applicable(db, tx)
    db.commit()
    tx_full = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.id == tx.id, Transaction.company_id == company.id)
        .first()
    )
    assert tx_full is not None
    return _tx_to_out(tx_full)


@router.delete("/transactions/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> None:
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.company_id == company.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado.")
    db.delete(tx)
    db.commit()


# ==============================================================================
# CUÉNTAMELO COMO QUIERAS (INGESTA MULTIMODAL AISLADA POR EMPRESA)
# ==============================================================================


def _build_company_assistant_snapshot(
    db: Session,
    company: Company,
    parcels: list[Parcel],
) -> dict[str, Any]:
    """Recopila los datos reales de la empresa (todas las fincas) para consultas por voz/texto."""
    cue_rows = (
        db.query(CueEntry)
        .options(joinedload(CueEntry.parcel))
        .filter(CueEntry.company_id == company.id)
        .order_by(desc(CueEntry.entry_date), desc(CueEntry.id))
        .all()
    )
    tx_rows = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(Transaction.company_id == company.id)
        .order_by(desc(Transaction.tx_date), desc(Transaction.id))
        .all()
    )
    planned_rows = (
        db.query(PlannedTask)
        .options(joinedload(PlannedTask.parcel))
        .filter(PlannedTask.company_id == company.id)
        .order_by(desc(PlannedTask.campaign_year), desc(PlannedTask.month), desc(PlannedTask.id))
        .all()
    )

    tx_by_id = {tx.id: tx for tx in tx_rows}
    linked_tx_ids = {
        e.linked_transaction_id for e in cue_rows if e.linked_transaction_id is not None
    }

    activities: list[dict[str, Any]] = []
    for entry in cue_rows:
        linked_tx = tx_by_id.get(entry.linked_transaction_id) if entry.linked_transaction_id else None
        activities.append(
            cue_entry_to_planning_item(
                {
                    "id": entry.id,
                    "entry_type": entry.entry_type,
                    "entry_date": entry.entry_date,
                    "recorded_at": entry.recorded_at,
                    "parcel_id": entry.parcel_id,
                    "parcel_name": entry.parcel.name if entry.parcel else None,
                    "crop_name": entry.crop_name,
                    "treated_area_ha": entry.treated_area_ha,
                    "product_name": entry.product_name,
                    "mapa_reg_number": entry.mapa_reg_number,
                    "pest_target": entry.pest_target,
                    "dose_value": entry.dose_value,
                    "dose_unit": entry.dose_unit,
                    "broth_volume_l_ha": entry.broth_volume_l_ha,
                    "safety_days": entry.safety_days,
                    "fertilizer_type": entry.fertilizer_type,
                    "n_pct": entry.n_pct,
                    "p_pct": entry.p_pct,
                    "k_pct": entry.k_pct,
                    "water_m3_ha": entry.water_m3_ha,
                    "irrigation_system": entry.irrigation_system,
                    "harvest_kg": entry.harvest_kg,
                    "harvest_destination": entry.harvest_destination,
                    "batch_lot": entry.batch_lot,
                    "cost_eur": entry.cost_eur,
                    "notes": entry.notes,
                },
                linked_labor_hours=linked_tx.labor_hours if linked_tx else None,
            )
        )

    for tx in tx_rows:
        if tx.id in linked_tx_ids:
            continue
        tx_payload = {
            "id": tx.id,
            "tx_date": tx.tx_date,
            "concept": tx.concept,
            "tx_type": tx.tx_type,
            "category": tx.category,
            "amount": tx.amount,
            "parcel_id": tx.parcel_id,
            "parcel_name": tx.parcel.name if tx.parcel else None,
            "status": tx.status,
            "source": tx.source,
            "is_estimated": bool(tx.is_estimated),
            "labor_hours": tx.labor_hours,
            "ai_notes": tx.ai_notes,
            "created_at": tx.created_at,
        }
        if not should_include_transaction_in_planning(tx_payload):
            continue
        activities.append(transaction_to_planning_item(tx_payload))

    for r in planned_rows:
        activities.append(_planned_task_to_dict(r))

    activities.sort(
        key=lambda item: (
            int(item["campaign_year"]),
            int(item["month"]),
            int(item["planned_day"]) if item["planned_day"] is not None else 0,
            1 if item["source_type"] != "planing" else 0,
            int(item["id"]),
        ),
        reverse=True,
    )

    parcel_dicts = [
        {
            "id": p.id,
            "name": p.name,
            "crop_type": p.crop_type,
            "hectares": p.hectares,
            "irrigation_type": p.irrigation_type,
            "sigpac_ref": p.sigpac_ref,
        }
        for p in parcels
    ]
    confirmed_txs = [tx for tx in tx_rows if tx.status == "confirmado"]
    pending_count = sum(1 for tx in tx_rows if tx.status == "pendiente")
    tx_dicts_econ = [
        {
            "id": tx.id,
            "date": tx.tx_date.isoformat(),
            "concept": tx.concept,
            "tx_type": tx.tx_type,
            "category": tx.category,
            "amount": tx.amount,
            "parcel_id": tx.parcel_id,
            "is_estimated": bool(tx.is_estimated),
            "labor_hours": tx.labor_hours,
        }
        for tx in confirmed_txs
    ]
    profile = ensure_farm_profile(db, company.id)
    overview = compute_farm_overview(tx_dicts_econ, parcel_dicts, profile=_profile_to_dict(profile))

    # Alertas y plazos de seguridad del Cuaderno Digital
    cue_alerts: list[dict[str, Any]] = []
    safety_holds: list[dict[str, Any]] = []
    try:
        cfg, apps, eqs, p_cue, e_cue = _load_cue_raw_collections(db, company)
        cfg_d, apps_d, eqs_d, parcels_d, entries_d = _cue_dicts_for_engine(
            cfg, apps, eqs, p_cue, e_cue
        )
        cue_dash = compute_cue_dashboard(
            company_name=company.name,
            company_nif=company.nif,
            config=cfg_d,
            applicators=apps_d,
            equipments=eqs_d,
            parcels=parcels_d,
            entries=entries_d,
            campaign_year=date.today().year,
        )
        cue_alerts = cue_dash.get("alerts") or []
        safety_holds = cue_dash.get("active_safety_holds") or []
    except Exception:
        cue_alerts = []
        safety_holds = []

    return build_farm_assistant_snapshot(
        company_name=company.name,
        parcels=parcel_dicts,
        activities=activities,
        overview_summary=overview.get("summary"),
        overview_by_parcel=overview.get("by_parcel"),
        overview_by_category=overview.get("by_category"),
        pending_inbox_count=pending_count,
        cue_alerts=cue_alerts,
        active_safety_holds=safety_holds,
    )


@router.post("/ingest/text", response_model=IngestResponse)
def ingest_text(
    payload: TextIngestRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> IngestResponse:
    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    parcel_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    snapshot = _build_company_assistant_snapshot(db, company, parcels)
    try:
        unified, ai_mode, model_used, warning = ai_service.process_text_assistant(
            payload.text, parcel_dicts, snapshot
        )
    except Exception as exc:
        logger.exception("Error procesando nota de texto con Gemini")
        raise HTTPException(status_code=502, detail=f"No se pudo analizar la nota: {exc}") from exc

    if unified.modo == "consulta" and unified.consulta is not None:
        return IngestResponse(
            intent="consulta",
            ai_mode=ai_mode,  # type: ignore[arg-type]
            model_used=model_used,
            summary=unified.resumen_corto or unified.consulta.respuesta_corta,
            warning=warning,
            transactions=[],
            query_answer=unified.consulta,
        )

    batch = ExtractedBatchAI(
        movimientos=unified.movimientos,
        resumen_corto=unified.resumen_corto,
    )
    txs = _persist_extracted_batch(
        db=db, company_id=company.id, batch=batch, parcels=parcels, source="texto", raw_input=payload.text
    )
    return IngestResponse(
        intent="registro",
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        summary=batch.resumen_corto,
        warning=warning,
        transactions=txs,
    )


@router.post("/ingest/audio", response_model=IngestResponse)
async def ingest_audio(
    file: UploadFile = File(...),
    crop: str | None = Form(default=None),
    labor: str | None = Form(default=None),
    parcel_id: int | None = Form(default=None),
    parcel_name: str | None = Form(default=None),
    hours: float | None = Form(default=None),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> IngestResponse:
    content, rel_path, orig_name = await _read_and_save_upload(file, "audio", company.id)
    mime = file.content_type or "audio/webm"
    if not mime.startswith("audio/") and mime != "application/octet-stream":
        raise HTTPException(status_code=400, detail="Por favor sube o graba un archivo de audio válido.")
    if mime == "application/octet-stream":
        mime = "audio/webm"

    no_audio_msg = "No se ha recibido ningún mensaje."
    if len(content) < 500:
        return IngestResponse(
            intent="vacio",
            ai_mode="fallback",
            model_used="silence-check",
            summary=no_audio_msg,
            warning=None,
            transactions=[],
            query_answer=None,
        )

    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    parcel_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]

    # Validar y normalizar refuerzos opcionales elegidos en los desplegables de Inicio
    clean_crop = (crop or "").strip()[:60] or None
    clean_labor = (labor or "").strip()[:80] or None
    resolved_parcel_id: int | None = None
    resolved_parcel_name: str | None = (parcel_name or "").strip()[:120] or None
    if parcel_id is not None:
        matched_parcel = next((p for p in parcels if p.id == parcel_id), None)
        if matched_parcel is not None:
            resolved_parcel_id = matched_parcel.id
            resolved_parcel_name = resolved_parcel_name or matched_parcel.name
    if resolved_parcel_id is None and resolved_parcel_name:
        resolved_parcel_id = _match_parcel_id(resolved_parcel_name, parcels)

    resolved_hours: float | None = None
    if hours is not None and hours > 0:
        resolved_hours = round(min(float(hours), 500.0), 2)

    hints: dict[str, Any] = {
        "crop": clean_crop,
        "labor": clean_labor,
        "parcel_name": resolved_parcel_name,
        "hours": resolved_hours,
    }
    has_hints = any(v is not None for v in (clean_labor, resolved_parcel_name, resolved_hours))
    has_prompt_hints = has_hints or clean_crop is not None
    snapshot = _build_company_assistant_snapshot(db, company, parcels)

    try:
        unified, ai_mode, model_used, warning = ai_service.process_voice_assistant_audio(
            content,
            mime,
            orig_name,
            parcel_dicts,
            snapshot,
            hints=hints if has_prompt_hints else None,
        )
        if unified.modo == "sin_audio":
            return IngestResponse(
                intent="vacio",
                ai_mode=ai_mode,  # type: ignore[arg-type]
                model_used=model_used,
                summary=no_audio_msg,
                warning=None,
                transactions=[],
                query_answer=None,
            )
        if unified.modo == "consulta":
            if unified.consulta is None:
                return IngestResponse(
                    intent="vacio",
                    ai_mode=ai_mode,  # type: ignore[arg-type]
                    model_used=model_used,
                    summary=no_audio_msg,
                    warning=None,
                    transactions=[],
                    query_answer=None,
                )
            return IngestResponse(
                intent="consulta",
                ai_mode=ai_mode,  # type: ignore[arg-type]
                model_used=model_used,
                summary=unified.resumen_corto or unified.consulta.respuesta_corta,
                warning=warning,
                transactions=[],
                query_answer=unified.consulta,
            )

        if not unified.movimientos:
            return IngestResponse(
                intent="vacio",
                ai_mode=ai_mode,  # type: ignore[arg-type]
                model_used=model_used,
                summary=no_audio_msg,
                warning=None,
                transactions=[],
                query_answer=None,
            )

        batch = ExtractedBatchAI(
            movimientos=unified.movimientos,
            resumen_corto=unified.resumen_corto,
        )
        if has_hints:
            batch = ai_service.apply_voice_hints_override(batch, hints)
    except RuntimeError as exc:
        if has_hints:
            batch = ai_service.build_batch_from_voice_hints(hints)
            ai_mode, model_used = "fallback", "voice-hints-fallback"
            warning = "No se pudo transcribir el audio con IA; se han aplicado las opciones elegidas en los desplegables."
        else:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Error procesando nota de voz con Gemini")
        if has_hints:
            batch = ai_service.build_batch_from_voice_hints(hints)
            ai_mode, model_used = "fallback", "voice-hints-fallback"
            warning = "No se pudo interpretar bien el audio; han prevalecido las opciones elegidas en los desplegables."
        else:
            raise HTTPException(status_code=502, detail=f"No se pudo transcribir la nota de voz: {exc}") from exc

    txs = _persist_extracted_batch(
        db=db,
        company_id=company.id,
        batch=batch,
        parcels=parcels,
        source="audio",
        file_path=rel_path,
        original_filename=orig_name,
        forced_parcel_id=resolved_parcel_id,
        allow_zero_amount=has_hints,
    )
    if not txs:
        return IngestResponse(
            intent="vacio",
            ai_mode=ai_mode,  # type: ignore[arg-type]
            model_used=model_used,
            summary=no_audio_msg,
            warning=None,
            transactions=[],
            query_answer=None,
        )
    return IngestResponse(
        intent="registro",
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        summary=batch.resumen_corto,
        warning=warning,
        transactions=txs,
    )


@router.post("/ingest/document", response_model=IngestResponse)
async def ingest_document(
    file: UploadFile = File(...),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> IngestResponse:
    content, rel_path, orig_name = await _read_and_save_upload(file, "documents", company.id)
    mime = (file.content_type or "").lower()
    ext = Path(orig_name).suffix.lower()

    if not mime or mime == "application/octet-stream":
        if ext == ".pdf":
            mime = "application/pdf"
        elif ext in (".jpg", ".jpeg"):
            mime = "image/jpeg"
        elif ext == ".png":
            mime = "image/png"
        elif ext == ".webp":
            mime = "image/webp"

    allowed = {"application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp", "image/heic"}
    if mime not in allowed:
        raise HTTPException(
            status_code=400,
            detail="Formato no admitido. Sube una foto (JPG, PNG, WEBP) o un PDF de factura/ticket.",
        )

    source_kind = "pdf" if mime == "application/pdf" else "imagen"
    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    parcel_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    try:
        batch, ai_mode, model_used, warning = ai_service.extract_from_media(
            content, mime, orig_name, "document", parcel_dicts
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Error leyendo factura/foto con Gemini")
        raise HTTPException(status_code=502, detail=f"No se pudo leer la factura: {exc}") from exc

    txs = _persist_extracted_batch(
        db=db,
        company_id=company.id,
        batch=batch,
        parcels=parcels,
        source=source_kind,
        file_path=rel_path,
        original_filename=orig_name,
    )
    return IngestResponse(
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        summary=batch.resumen_corto,
        warning=warning,
        transactions=txs,
    )


@router.post("/ingest/spreadsheet", response_model=IngestResponse)
async def ingest_spreadsheet(
    file: UploadFile = File(...),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> IngestResponse:
    content, rel_path, orig_name = await _read_and_save_upload(file, "spreadsheets", company.id)
    ext = Path(orig_name).suffix.lower()
    if ext not in (".xlsx", ".xls", ".csv"):
        raise HTTPException(status_code=400, detail="Sube un archivo de Excel (.xlsx, .xls) o CSV (.csv).")

    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    parcel_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    try:
        batch, ai_mode, model_used, warning = ai_service.extract_from_spreadsheet(
            content, orig_name, parcel_dicts
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Error procesando Excel/CSV con Gemini")
        raise HTTPException(status_code=502, detail=f"No se pudo importar la hoja de cálculo: {exc}") from exc

    txs = _persist_extracted_batch(
        db=db,
        company_id=company.id,
        batch=batch,
        parcels=parcels,
        source="excel",
        file_path=rel_path,
        original_filename=orig_name,
    )
    return IngestResponse(
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        summary=batch.resumen_corto,
        warning=warning,
        transactions=txs,
    )


# ==============================================================================
# TU EXPLOTACIÓN (RADIOGRAFÍA AISLADA POR EMPRESA)
# ==============================================================================


@router.get("/overview")
def get_farm_overview(
    company: Company = Depends(get_active_company),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    first_name = current_user.full_name.split()[0] if current_user.full_name else "Virginia"
    profile = ensure_farm_profile(db, company.id, default_farmer_name=first_name)
    profile_dict = _profile_to_dict(profile)
    parcels = (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id)
        .order_by(Parcel.name.asc())
        .all()
    )
    confirmed_txs = (
        db.query(Transaction)
        .filter(Transaction.company_id == company.id, Transaction.status == "confirmado")
        .order_by(Transaction.tx_date.asc())
        .all()
    )
    pending_count = (
        db.query(Transaction)
        .filter(Transaction.company_id == company.id, Transaction.status == "pendiente")
        .count()
    )

    parcel_dicts = [
        {
            "id": p.id,
            "name": p.name,
            "crop_type": p.crop_type,
            "hectares": p.hectares,
            "irrigation_type": p.irrigation_type,
            "sigpac_ref": p.sigpac_ref,
            "sigpac_uso": p.sigpac_uso,
            "sigpac_slope_pct": p.sigpac_slope_pct,
            "sigpac_irrigation_coef": p.sigpac_irrigation_coef,
            "sigpac_geojson": p.sigpac_geojson,
        }
        for p in parcels
    ]
    tx_dicts = [
        {
            "id": tx.id,
            "date": tx.tx_date.isoformat(),
            "concept": tx.concept,
            "tx_type": tx.tx_type,
            "category": tx.category,
            "amount": tx.amount,
            "parcel_id": tx.parcel_id,
            "is_estimated": bool(tx.is_estimated),
            "labor_hours": tx.labor_hours,
        }
        for tx in confirmed_txs
    ]

    overview = compute_farm_overview(tx_dicts, parcel_dicts, profile=profile_dict)
    missing_gaps = detect_missing_data_gaps(tx_dicts, parcel_dicts)

    return {
        **overview,
        "company": {"id": company.id, "name": company.name, "nif": company.nif},
        "profile": profile_dict,
        "missing_gaps": missing_gaps,
        "pending_inbox_count": pending_count,
    }


# ==============================================================================
# TU NUEVA DECISIÓN + 4 SIMULADORES (AISLADO POR EMPRESA)
# ==============================================================================


@router.post("/decisions/parse")
def parse_decision_endpoint(
    payload: DecisionParseRequest,
    company: Company = Depends(get_active_company),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    first_name = current_user.full_name.split()[0] if current_user.full_name else "Virginia"
    profile = ensure_farm_profile(db, company.id, default_farmer_name=first_name)
    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    parcel_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    parsed, ai_mode = ai_service.parse_decision_question(payload.question, parcel_dicts)

    matched_parcel = next(
        (p for p in parcels if parsed.parcel_name_match and p.name.lower() == parsed.parcel_name_match.lower()),
        parcels[0] if parcels else None,
    )

    known_count = 5
    if matched_parcel:
        known_count += 1
    if parsed.budget_eur > 0:
        known_count += 1
    if parsed.savings_to_use_eur > 0:
        known_count += 1

    return {
        "ai_mode": ai_mode,
        "simulator_type": parsed.simulator_type,
        "matched_parcel_id": matched_parcel.id if matched_parcel else None,
        "matched_parcel_name": matched_parcel.name if matched_parcel else None,
        "matched_hectares": parsed.hectares if parsed.hectares > 0 else (matched_parcel.hectares if matched_parcel else 4.0),
        "budget_eur": parsed.budget_eur if parsed.budget_eur > 0 else None,
        "savings_to_use_eur": parsed.savings_to_use_eur if parsed.savings_to_use_eur > 0 else None,
        "profile_savings_eur": profile.savings_eur,
        "known_count": min(9, known_count),
        "total_needed": 9,
        "reply_intro": parsed.reply_intro,
        "missing_summary": parsed.missing_summary,
    }


@router.post("/simulations/mechanize")
def run_mechanize_simulation(
    payload: MechanizeHarvestSimRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile = ensure_farm_profile(db, company.id)
    profile_dict = _profile_to_dict(profile)
    inp = MechanizeHarvestInput(
        nombre_parcela=payload.nombre_parcela,
        hectareas=payload.hectareas,
        coste_obra_inversion=payload.coste_obra_inversion,
        ahorros_que_pone=payload.ahorros_que_pone,
        ahorros_totales=payload.ahorros_totales if payload.ahorros_totales is not None else profile.savings_eur,
        anos_financiacion=payload.anos_financiacion,
        interes_anual_pct=payload.interes_anual_pct,
        coste_actual_recoleccion_anual=payload.coste_actual_recoleccion_anual,
        coste_maquina_anual=payload.coste_maquina_anual,
        coste_cuadrilla_completa_anual=payload.coste_cuadrilla_completa_anual,
        horas_mes_punta_actual=payload.horas_mes_punta_actual,
        horas_mes_punta_cuadrilla=payload.horas_mes_punta_cuadrilla,
        horas_mes_punta_maquina=payload.horas_mes_punta_maquina,
        horas_libres_mes=payload.horas_libres_mes if payload.horas_libres_mes is not None else profile.free_hours_per_month,
        mes_punta=payload.mes_punta or profile.peak_month,
        horizonte_anos=payload.horizonte_anos,
        caida_mal_ano_pct=payload.caida_mal_ano_pct,
        ingreso_parcela_anual=payload.ingreso_parcela_anual,
        tasa_descuento_pct=payload.tasa_descuento_pct,
    )
    results = simulate_mechanize_harvest(inp, profile=profile_dict)
    if payload.save_history:
        rec = SimulationRecord(
            company_id=company.id,
            simulator_type="mechanize_harvest",
            title=results["summary_sheet"]["question_title"][:180],
            inputs_json=payload.model_dump(),
            results_json=results,
        )
        db.add(rec)
        db.commit()
    return results


@router.post("/simulations/machinery")
def run_machinery_simulation(
    payload: MachinerySimRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile_dict = _profile_to_dict(ensure_farm_profile(db, company.id))
    inp = MachinerySimulationInput(
        precio_maquina=payload.precio_maquina,
        entrada=payload.entrada,
        anos_financiacion=payload.anos_financiacion,
        interes_anual_pct=payload.interes_anual_pct,
        hectareas_actuales=payload.hectareas_actuales,
        coste_alquiler_por_ha=payload.coste_alquiler_por_ha,
        mantenimiento_seguro_anual=payload.mantenimiento_seguro_anual,
        gasoil_propio_por_ha=payload.gasoil_propio_por_ha,
        horas_por_hectarea=payload.horas_por_hectarea,
        vida_util_anos=payload.vida_util_anos,
        valor_residual_pct=payload.valor_residual_pct,
        tasa_descuento_pct=payload.tasa_descuento_pct,
    )
    results = simulate_machinery_vs_rent(inp, profile=profile_dict)
    if payload.save_history:
        rec = SimulationRecord(
            company_id=company.id,
            simulator_type="machinery_vs_rent",
            title=f"Maquinaria {payload.precio_maquina:,.0f} € ({payload.hectareas_actuales} ha)",
            inputs_json=payload.model_dump(),
            results_json=results,
        )
        db.add(rec)
        db.commit()
    return results


@router.post("/simulations/irrigation")
def run_irrigation_simulation(
    payload: IrrigationSimRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile_dict = _profile_to_dict(ensure_farm_profile(db, company.id))
    inp = IrrigationSimulationInput(
        coste_instalacion=payload.coste_instalacion,
        subvencion_pct=payload.subvencion_pct,
        ahorro_anual_agua_luz=payload.ahorro_anual_agua_luz,
        aumento_cosecha_anual_eur=payload.aumento_cosecha_anual_eur,
        coste_mantenimiento_anual=payload.coste_mantenimiento_anual,
        horizonte_anos=payload.horizonte_anos,
        hectareas_afectadas=payload.hectareas_afectadas,
        tasa_descuento_pct=payload.tasa_descuento_pct,
    )
    results = simulate_irrigation_investment(inp, profile=profile_dict)
    if payload.save_history:
        rec = SimulationRecord(
            company_id=company.id,
            simulator_type="irrigation_investment",
            title=f"Riego / Mejora {payload.coste_instalacion:,.0f} € (subv. {payload.subvencion_pct:.0f}%)",
            inputs_json=payload.model_dump(),
            results_json=results,
        )
        db.add(rec)
        db.commit()
    return results


@router.post("/simulations/crop-change")
def run_crop_change_simulation(
    payload: CropChangeSimRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    profile_dict = _profile_to_dict(ensure_farm_profile(db, company.id))
    inp = CropChangeSimulationInput(
        modo=payload.modo,
        nombre_cultivo_actual=payload.nombre_cultivo_actual,
        hectareas_actuales=payload.hectareas_actuales,
        ingreso_actual_por_ha=payload.ingreso_actual_por_ha,
        coste_actual_por_ha=payload.coste_actual_por_ha,
        nombre_cultivo_nuevo=payload.nombre_cultivo_nuevo,
        hectareas_objetivo=payload.hectareas_objetivo,
        ingreso_nuevo_por_ha=payload.ingreso_nuevo_por_ha,
        coste_nuevo_por_ha=payload.coste_nuevo_por_ha,
        coste_implantacion_por_ha=payload.coste_implantacion_por_ha,
        anos_sin_produccion=payload.anos_sin_produccion,
        horizonte_anos=payload.horizonte_anos,
        tasa_descuento_pct=payload.tasa_descuento_pct,
    )
    results = simulate_crop_change_or_expansion(inp, profile=profile_dict)
    if payload.save_history:
        rec = SimulationRecord(
            company_id=company.id,
            simulator_type="crop_change_or_expansion",
            title=f"{payload.nombre_cultivo_actual} → {payload.nombre_cultivo_nuevo}",
            inputs_json=payload.model_dump(),
            results_json=results,
        )
        db.add(rec)
        db.commit()
    return results


@router.post("/simulations/explain", response_model=SimulationExplainResponse)
def explain_simulation_endpoint(
    payload: SimulationExplainRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> SimulationExplainResponse:
    try:
        verdict, ai_mode, model_used, warning = ai_service.explain_simulation(
            simulator_type=payload.simulator_type,
            inputs=payload.inputs,
            results=payload.results,
        )
    except Exception as exc:
        logger.exception("Error generando explicación de simulación con Gemini")
        raise HTTPException(
            status_code=502, detail=f"No se pudo generar la explicación ahora mismo: {exc}"
        ) from exc

    rec = SimulationRecord(
        company_id=company.id,
        simulator_type=payload.simulator_type,
        title=verdict.titular[:180],
        inputs_json=payload.inputs,
        results_json=payload.results,
        ai_explanation_json=verdict.model_dump(),
    )
    db.add(rec)
    db.commit()

    return SimulationExplainResponse(
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        warning=warning,
        verdict=verdict,
    )


@router.get("/simulations/history")
def list_simulation_history(
    company: Company = Depends(get_active_company), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    records = (
        db.query(SimulationRecord)
        .filter(SimulationRecord.company_id == company.id)
        .order_by(desc(SimulationRecord.created_at))
        .limit(15)
        .all()
    )
    return [
        {
            "id": r.id,
            "simulator_type": r.simulator_type,
            "title": r.title,
            "inputs": r.inputs_json,
            "results": r.results_json,
            "ai_explanation": r.ai_explanation_json,
            "created_at": r.created_at.isoformat(),
        }
        for r in records
    ]


# ==============================================================================
# EVOLUCIÓN DE PRECIOS AGRARIOS (SOLO USUARIOS REGISTRADOS)
# ==============================================================================


@router.get("/market/products")
def market_products(_user: User = Depends(get_current_user)) -> list[dict[str, str]]:
    return list_market_products()


@router.get("/market/prices/{product_key}")
def market_product_prices(
    product_key: str,
    years: int = Query(default=10, ge=3, le=15),
    refresh: bool = Query(default=False),
    _user: User = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        return get_market_price_evolution(
            product_key=product_key, years=years, force_refresh=refresh
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/market/explain")
def market_explain(
    payload: MarketExplainRequest, _user: User = Depends(get_current_user)
) -> dict[str, Any]:
    try:
        summary, ai_mode, model_used = ai_service.explain_market_prices(
            product_name=payload.product_name,
            unit=payload.unit,
            stats=payload.stats,
            series=payload.series,
        )
        return {
            "ai_mode": ai_mode,
            "model_used": model_used,
            "summary": summary.model_dump(),
        }
    except Exception as exc:
        logger.exception("Error explicando precios agrarios con Gemini")
        raise HTTPException(
            status_code=502, detail=f"No se pudo redactar la explicación: {exc}"
        ) from exc


# ==============================================================================
# INTEGRACIÓN OFICIAL SIGPAC (FEGA / MAPA — HUBCLOUD)
# ==============================================================================


@router.get("/sigpac/provinces")
def sigpac_provinces(_user: User = Depends(get_current_user)) -> list[dict[str, Any]]:
    return sigpac_list_provinces()


@router.get("/sigpac/municipalities/{province_code}")
def sigpac_municipalities(
    province_code: int, _user: User = Depends(get_current_user)
) -> list[dict[str, Any]]:
    try:
        return sigpac_list_municipalities(province_code)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/sigpac/lookup")
def sigpac_lookup(
    provincia: int = Query(..., ge=1, le=52),
    municipio: int = Query(..., ge=1, le=999),
    poligono: int = Query(..., ge=1, le=999),
    parcela: int = Query(..., ge=1, le=99999),
    recinto: int | None = Query(default=None, ge=1, le=99999),
    agregado: int = Query(default=0, ge=0, le=999),
    zona: int = Query(default=0, ge=0, le=99),
    _user: User = Depends(get_current_user),
) -> list[dict[str, Any]]:
    results = sigpac_lookup_by_reference(
        provincia=provincia,
        municipio=municipio,
        poligono=poligono,
        parcela=parcela,
        recinto=recinto,
        agregado=agregado,
        zona=zona,
    )
    if not results:
        raise HTTPException(
            status_code=404,
            detail="No se encontró ningún recinto SIGPAC con esa referencia. Revisa provincia, municipio, polígono y parcela.",
        )
    return results


@router.get("/sigpac/point")
def sigpac_by_point(
    lat: float = Query(..., ge=27.0, le=44.5),
    lon: float = Query(..., ge=-19.0, le=5.0),
    _user: User = Depends(get_current_user),
) -> list[dict[str, Any]]:
    results = sigpac_lookup_by_point(lat=lat, lon=lon)
    if not results:
        raise HTTPException(
            status_code=404,
            detail="No se encontró ningún recinto SIGPAC en ese punto. Prueba a tocar dentro de una parcela rústica en España.",
        )
    return results


# ==============================================================================
# PREVISIÓN METEOROLÓGICA AGRÍCOLA POR PARCELA (OPEN-METEO)
# ==============================================================================


def _resolve_company_fallback_coords(
    db: Session, company: Company
) -> tuple[float, float, str, str]:
    # 1. Buscar cualquier parcela geolocalizada de la misma empresa
    geo_parcel = (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id, Parcel.sigpac_geojson.is_not(None))
        .order_by(Parcel.id.asc())
        .first()
    )
    if geo_parcel:
        centroid = compute_geojson_centroid(geo_parcel.sigpac_geojson)
        if centroid:
            return centroid[0], centroid[1], f"Zona de {geo_parcel.name}", "company_parcel"

    # 2. Geocodificar municipio/provincia de la empresa
    coords = geocode_municipality(company.municipality, company.province)
    if coords:
        lbl = ", ".join(p for p in (company.municipality, company.province) if p)
        return coords[0], coords[1], lbl, "company_municipality"

    # 3. Referencia por defecto (La Mancha / España)
    return 39.239, -3.421, company.municipality or "Villarta de San Juan (referencia)", "default"


def _resolve_parcel_coords(
    db: Session, company: Company, parcel_id: int
) -> tuple[Parcel, float, float, str, str]:
    parcel = (
        db.query(Parcel)
        .filter(Parcel.id == parcel_id, Parcel.company_id == company.id)
        .first()
    )
    if not parcel:
        raise HTTPException(status_code=404, detail="Parcela no encontrada.")

    centroid = compute_geojson_centroid(parcel.sigpac_geojson)
    if centroid:
        lat, lon = centroid
        loc_label = f"{parcel.name} (SIGPAC {parcel.sigpac_ref})" if parcel.sigpac_ref else parcel.name
        loc_source = "parcel_sigpac"
    else:
        lat, lon, fallback_label, loc_source = _resolve_company_fallback_coords(db, company)
        loc_label = f"{parcel.name} · {fallback_label}"
    return parcel, lat, lon, loc_label, loc_source


@router.get("/weather/parcel/{parcel_id}")
def weather_for_parcel(
    parcel_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parcel, lat, lon, loc_label, loc_source = _resolve_parcel_coords(db, company, parcel_id)

    try:
        forecast = get_agricultural_forecast(lat, lon, loc_label, loc_source)
        return {**forecast, "parcel_id": parcel.id, "parcel_name": parcel.name}
    except Exception as exc:
        logger.warning("Error consultando Open-Meteo para parcela %s: %s", parcel_id, exc)
        raise HTTPException(
            status_code=502,
            detail="No se pudo obtener la previsión del tiempo en este momento.",
        ) from exc


@router.get("/weather/parcel/{parcel_id}/rainfall")
def rainfall_for_parcel(
    parcel_id: int,
    years: int = Query(default=10, ge=2, le=20),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parcel, lat, lon, loc_label, loc_source = _resolve_parcel_coords(db, company, parcel_id)

    try:
        history = get_parcel_rainfall_history(lat, lon, loc_label, loc_source, years_back=years)
        return {**history, "parcel_id": parcel.id, "parcel_name": parcel.name}
    except Exception as exc:
        logger.warning("Error consultando histórico de lluvias para parcela %s: %s", parcel_id, exc)
        raise HTTPException(
            status_code=502,
            detail="No se pudo obtener el histórico de precipitaciones en este momento.",
        ) from exc


@router.get("/weather/farm")
def weather_for_farm(
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    lat, lon, loc_label, loc_source = _resolve_company_fallback_coords(db, company)
    try:
        return get_agricultural_forecast(lat, lon, loc_label, loc_source)
    except Exception as exc:
        logger.warning("Error consultando Open-Meteo para empresa %s: %s", company.id, exc)
        raise HTTPException(
            status_code=502,
            detail="No se pudo obtener la previsión del tiempo en este momento.",
        ) from exc


@router.get("/weather/farm/rainfall")
def rainfall_for_farm(
    years: int = Query(default=10, ge=2, le=20),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    lat, lon, loc_label, loc_source = _resolve_company_fallback_coords(db, company)
    try:
        return get_parcel_rainfall_history(lat, lon, loc_label, loc_source, years_back=years)
    except Exception as exc:
        logger.warning("Error consultando histórico de lluvias para empresa %s: %s", company.id, exc)
        raise HTTPException(
            status_code=502,
            detail="No se pudo obtener el histórico de precipitaciones en este momento.",
        ) from exc


# ==============================================================================
# ESTUDIO DE RENTABILIDAD DE CULTIVOS POR PARCELA (CLIMA + SUELO + MEDIOS)
# ==============================================================================


@router.get("/crop-study/crops")
def crop_study_catalog(
    _user: User = Depends(get_current_user),
) -> dict[str, Any]:
    return {
        "crops": list_study_crops(),
        "soil_textures": [
            {"code": k, "label": v} for k, v in SOIL_TEXTURE_LABELS.items()
        ],
    }


@router.get("/crop-study/parcel-profile")
def crop_study_parcel_profile(
    parcel_id: int | None = Query(default=None),
    municipality: str | None = Query(default=None),
    province: str | None = Query(default=None),
    lat: float | None = Query(default=None, ge=27.0, le=44.5),
    lon: float | None = Query(default=None, ge=-19.0, le=5.0),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """
    Obtiene automáticamente de Internet (Open-Meteo 5 años + ISRIC SoilGrids 2.0 + SIGPAC)
    todos los parámetros agroclimáticos y edáficos de la parcela para que el agricultor
    los ratifique o ajuste antes de lanzar el estudio de rentabilidad.
    """
    parcel: Parcel | None = None
    if parcel_id is not None:
        parcel = (
            db.query(Parcel)
            .filter(Parcel.id == parcel_id, Parcel.company_id == company.id)
            .first()
        )
        if not parcel:
            raise HTTPException(status_code=404, detail="Parcela no encontrada en tu empresa.")

    loc_label = ""
    loc_source = "default"
    resolved_lat: float | None = lat
    resolved_lon: float | None = lon

    if resolved_lat is None or resolved_lon is None:
        if parcel and parcel.sigpac_geojson:
            centroid = compute_geojson_centroid(parcel.sigpac_geojson)
            if centroid:
                resolved_lat, resolved_lon = centroid
                loc_label = f"{parcel.name} (SIGPAC {parcel.sigpac_ref})" if parcel.sigpac_ref else parcel.name
                loc_source = "parcel_sigpac"
        if resolved_lat is None and (municipality or province):
            coords = geocode_municipality(municipality, province)
            if coords:
                resolved_lat, resolved_lon = coords
                loc_label = ", ".join(p for p in (municipality, province) if p)
                loc_source = "custom_municipality"
        if resolved_lat is None:
            resolved_lat, resolved_lon, loc_label, loc_source = _resolve_company_fallback_coords(db, company)
    else:
        loc_label = f"{municipality or 'Ubicación seleccionada'} ({round(resolved_lat, 4)}, {round(resolved_lon, 4)})"
        loc_source = "manual_coords"

    climate = fetch_historical_climate(resolved_lat, resolved_lon)
    soil = fetch_soil_profile(resolved_lat, resolved_lon)

    hectares = float(parcel.hectares) if parcel else 5.0
    slope_pct = float(parcel.sigpac_slope_pct) if (parcel and parcel.sigpac_slope_pct is not None) else 3.0
    raw_irrig = (parcel.irrigation_type if parcel else "secano") or "secano"
    if "regad" in raw_irrig.lower() or "goteo" in raw_irrig.lower():
        if parcel and parcel.sigpac_irrigation_coef is not None and parcel.sigpac_irrigation_coef < 60:
            irrigation_mode = "riego_apoyo"
        else:
            irrigation_mode = "regadio_completo"
    else:
        irrigation_mode = "secano"

    smart_questions = build_smart_parcel_questions(
        climate=climate,
        soil=soil,
        slope_pct=slope_pct,
        irrigation_type=irrigation_mode,
    )

    return {
        "parcel_id": parcel.id if parcel else None,
        "parcel_name": parcel.name if parcel else (municipality or "Parcela en estudio"),
        "current_crop": parcel.crop_type if parcel else "",
        "hectares": round(hectares, 2),
        "slope_pct": round(slope_pct, 1),
        "irrigation_mode": irrigation_mode,
        "sigpac_ref": parcel.sigpac_ref if parcel else None,
        "municipality": municipality or company.municipality or "",
        "province": province or company.province or "",
        "location_label": loc_label,
        "location_source": loc_source,
        "lat": round(resolved_lat, 5),
        "lon": round(resolved_lon, 5),
        "climate": climate,
        "soil": soil,
        "smart_questions": smart_questions,
    }


@router.post("/crop-study/analyze")
def crop_study_analyze(
    payload: CropStudyAnalyzeRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """
    Ejecuta el motor determinista de rentabilidad de cultivos para la parcela ratificada.
    """
    if payload.parcel_id is not None:
        parcel = (
            db.query(Parcel)
            .filter(Parcel.id == payload.parcel_id, Parcel.company_id == company.id)
            .first()
        )
        if not parcel:
            raise HTTPException(status_code=404, detail="Parcela no encontrada en tu empresa.")

    study_input = CropStudyInput(
        parcel_name=payload.parcel_name,
        hectares=payload.hectares,
        municipality=payload.municipality,
        province=payload.province,
        current_crop=payload.current_crop,
        slope_pct=payload.slope_pct,
        elevation_m=payload.elevation_m,
        annual_rain_mm=payload.annual_rain_mm,
        mean_temp_c=payload.mean_temp_c,
        abs_min_temp_c=payload.abs_min_temp_c,
        frost_days_per_year=payload.frost_days_per_year,
        late_frost_days_per_year=payload.late_frost_days_per_year,
        hot_days_per_year=payload.hot_days_per_year,
        chilling_hours=payload.chilling_hours,
        annual_et0_mm=payload.annual_et0_mm,
        soil_ph=payload.soil_ph,
        texture_code=payload.texture_code,
        organic_matter_pct=payload.organic_matter_pct,
        drainage=payload.drainage,
        irrigation_mode=payload.irrigation_mode,
        water_cost_eur_ha=payload.water_cost_eur_ha,
        farming_system=payload.farming_system,
        machinery_mode=payload.machinery_mode,
        harvest_mode=payload.harvest_mode,
        labor_mode=payload.labor_mode,
        land_tenure=payload.land_tenure,
        annual_rent_eur_ha=payload.annual_rent_eur_ha,
        horizon_years=payload.horizon_years,
        max_initial_budget_eur=payload.max_initial_budget_eur,
        frost_pocket=payload.frost_pocket,
        waterlogging=payload.waterlogging,
        shallow_stony_soil=payload.shallow_stony_soil,
        mechanizable=payload.mechanizable,
        water_security=payload.water_security,
        target_crop_key=payload.target_crop_key,
        custom_price_eur_kg=payload.custom_price_eur_kg,
        use_live_prices=True,
    )

    result = run_crop_profitability_study(study_input)

    if payload.save_history:
        top_name = result["focused_crop"]["name"]
        rec = SimulationRecord(
            company_id=company.id,
            simulator_type="crop_viability_study",
            title=f"Estudio {payload.parcel_name} ({payload.hectares} ha) · {top_name}",
            inputs_json=payload.model_dump(),
            results_json={
                "parcel_summary": result["parcel_summary"],
                "focused_crop_key": result["focused_crop_key"],
                "top_3": [
                    {
                        "key": c["key"],
                        "name": c["name"],
                        "score": c["recommendation_score"],
                        "net_annual_full_total": c["net_annual_full_total"],
                        "net_annual_full_ha": c["net_annual_full_ha"],
                        "verdict_label": c["verdict_label"],
                    }
                    for c in result["top_recommendations"]
                ],
            },
        )
        db.add(rec)
        db.commit()
        result["saved_record_id"] = rec.id

    return result


@router.post("/crop-study/explain", response_model=SimulationExplainResponse)
def crop_study_explain(
    payload: CropStudyExplainRequest,
    _company: Company = Depends(get_active_company),
):
    verdict, ai_mode, model_used, warning = ai_service.explain_crop_study(
        parcel_summary=payload.parcel_summary,
        focused_crop=payload.focused_crop,
        top_recommendations=payload.top_recommendations,
    )
    return SimulationExplainResponse(
        ai_mode=ai_mode,  # type: ignore[arg-type]
        model_used=model_used,
        warning=warning,
        verdict=verdict,
    )


@router.get("/crop-study/history")
def crop_study_history(
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    rows = (
        db.query(SimulationRecord)
        .filter(
            SimulationRecord.company_id == company.id,
            SimulationRecord.simulator_type == "crop_viability_study",
        )
        .order_by(desc(SimulationRecord.created_at))
        .limit(15)
        .all()
    )
    return [
        {
            "id": r.id,
            "title": r.title,
            "created_at": r.created_at.isoformat(),
            "inputs": r.inputs_json,
            "summary": r.results_json,
        }
        for r in rows
    ]


# ==============================================================================
# CUADERNO DIGITAL DE EXPLOTACIÓN AGRÍCOLA (CUE · NIVEL 1 COMPATIBLE SIEX)
# ==============================================================================


def _ensure_cue_config(db: Session, company: Company) -> CueConfig:
    cfg = db.query(CueConfig).filter(CueConfig.company_id == company.id).first()
    if not cfg:
        cfg = CueConfig(
            company_id=company.id,
            campaign_year=date.today().year,
            integrated_pest_mgmt=True,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def _serialize_cue_config(cfg: CueConfig) -> dict[str, Any]:
    return {
        "id": cfg.id,
        "rea_code": cfg.rea_code,
        "campaign_year": cfg.campaign_year,
        "advisor_name": cfg.advisor_name,
        "advisor_ropo": cfg.advisor_ropo,
        "integrated_pest_mgmt": cfg.integrated_pest_mgmt,
    }


def _serialize_cue_applicator(a: CueApplicator) -> dict[str, Any]:
    return {
        "id": a.id,
        "full_name": a.full_name,
        "nif": a.nif,
        "ropo_number": a.ropo_number,
        "ropo_level": a.ropo_level,
        "ropo_expiry": a.ropo_expiry.isoformat() if a.ropo_expiry else None,
        "is_default": a.is_default,
    }


def _serialize_cue_equipment(eq: CueEquipment) -> dict[str, Any]:
    return {
        "id": eq.id,
        "name": eq.name,
        "equipment_type": eq.equipment_type,
        "roma_number": eq.roma_number,
        "iteaf_last_date": eq.iteaf_last_date.isoformat() if eq.iteaf_last_date else None,
        "iteaf_next_date": eq.iteaf_next_date.isoformat() if eq.iteaf_next_date else None,
        "is_default": eq.is_default,
    }


def _serialize_cue_entry(e: CueEntry) -> dict[str, Any]:
    return {
        "id": e.id,
        "entry_type": e.entry_type,
        "entry_type_label": ENTRY_TYPE_LABELS.get(e.entry_type, e.entry_type),
        "entry_date": e.entry_date.isoformat(),
        "recorded_at": e.recorded_at.isoformat() if e.recorded_at else None,
        "parcel_id": e.parcel_id,
        "parcel_name": e.parcel.name if e.parcel else None,
        "sigpac_ref": e.sigpac_ref or (e.parcel.sigpac_ref if e.parcel else None),
        "crop_name": e.crop_name or (e.parcel.crop_type if e.parcel else None),
        "treated_area_ha": e.treated_area_ha,
        "product_name": e.product_name,
        "mapa_reg_number": e.mapa_reg_number,
        "active_substance": e.active_substance,
        "pest_target": e.pest_target,
        "dose_value": e.dose_value,
        "dose_unit": e.dose_unit,
        "broth_volume_l_ha": e.broth_volume_l_ha,
        "safety_days": e.safety_days,
        "applicator_id": e.applicator_id,
        "applicator_name": e.applicator.full_name if e.applicator else None,
        "applicator_ropo": e.applicator.ropo_number if e.applicator else None,
        "equipment_id": e.equipment_id,
        "equipment_name": e.equipment.name if e.equipment else None,
        "equipment_roma": e.equipment.roma_number if e.equipment else None,
        "fertilizer_type": e.fertilizer_type,
        "n_pct": e.n_pct,
        "p_pct": e.p_pct,
        "k_pct": e.k_pct,
        "water_m3_ha": e.water_m3_ha,
        "irrigation_system": e.irrigation_system,
        "harvest_kg": e.harvest_kg,
        "harvest_destination": e.harvest_destination,
        "batch_lot": e.batch_lot,
        "weather_snapshot": e.weather_snapshot_json,
        "linked_transaction_id": e.linked_transaction_id,
        "cost_eur": e.cost_eur,
        "source": e.source,
        "notes": e.notes,
    }


def _load_cue_raw_collections(db: Session, company: Company) -> tuple[
    CueConfig,
    list[CueApplicator],
    list[CueEquipment],
    list[Parcel],
    list[CueEntry],
]:
    cfg = _ensure_cue_config(db, company)
    apps = (
        db.query(CueApplicator)
        .filter(CueApplicator.company_id == company.id)
        .order_by(desc(CueApplicator.is_default), CueApplicator.id.asc())
        .all()
    )
    eqs = (
        db.query(CueEquipment)
        .filter(CueEquipment.company_id == company.id)
        .order_by(desc(CueEquipment.is_default), CueEquipment.id.asc())
        .all()
    )
    parcels = (
        db.query(Parcel)
        .filter(Parcel.company_id == company.id)
        .order_by(Parcel.name.asc())
        .all()
    )
    entries = (
        db.query(CueEntry)
        .options(
            joinedload(CueEntry.parcel),
            joinedload(CueEntry.applicator),
            joinedload(CueEntry.equipment),
        )
        .filter(CueEntry.company_id == company.id)
        .order_by(desc(CueEntry.entry_date), desc(CueEntry.id))
        .all()
    )
    return cfg, apps, eqs, parcels, entries


def _cue_dicts_for_engine(
    cfg: CueConfig,
    apps: list[CueApplicator],
    eqs: list[CueEquipment],
    parcels: list[Parcel],
    entries: list[CueEntry],
) -> tuple[
    dict[str, Any],
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
    list[dict[str, Any]],
]:
    cfg_d = {
        "rea_code": cfg.rea_code,
        "campaign_year": cfg.campaign_year,
        "advisor_name": cfg.advisor_name,
        "advisor_ropo": cfg.advisor_ropo,
        "integrated_pest_mgmt": cfg.integrated_pest_mgmt,
    }
    apps_d = [
        {
            "id": a.id,
            "full_name": a.full_name,
            "nif": a.nif,
            "ropo_number": a.ropo_number,
            "ropo_level": a.ropo_level,
            "ropo_expiry": a.ropo_expiry,
        }
        for a in apps
    ]
    eqs_d = [
        {
            "id": eq.id,
            "name": eq.name,
            "equipment_type": eq.equipment_type,
            "roma_number": eq.roma_number,
            "iteaf_last_date": eq.iteaf_last_date,
            "iteaf_next_date": eq.iteaf_next_date,
        }
        for eq in eqs
    ]
    parcels_d = [
        {
            "id": p.id,
            "name": p.name,
            "crop_type": p.crop_type,
            "hectares": p.hectares,
            "irrigation_type": p.irrigation_type,
            "sigpac_ref": p.sigpac_ref,
            "sigpac_uso": p.sigpac_uso,
        }
        for p in parcels
    ]
    entries_d = [
        {
            "id": e.id,
            "entry_type": e.entry_type,
            "entry_date": e.entry_date,
            "recorded_at": e.recorded_at,
            "parcel_id": e.parcel_id,
            "sigpac_ref": e.sigpac_ref,
            "crop_name": e.crop_name,
            "treated_area_ha": e.treated_area_ha,
            "product_name": e.product_name,
            "mapa_reg_number": e.mapa_reg_number,
            "active_substance": e.active_substance,
            "pest_target": e.pest_target,
            "dose_value": e.dose_value,
            "dose_unit": e.dose_unit,
            "broth_volume_l_ha": e.broth_volume_l_ha,
            "safety_days": e.safety_days,
            "applicator_id": e.applicator_id,
            "equipment_id": e.equipment_id,
            "fertilizer_type": e.fertilizer_type,
            "n_pct": e.n_pct,
            "p_pct": e.p_pct,
            "k_pct": e.k_pct,
            "water_m3_ha": e.water_m3_ha,
            "irrigation_system": e.irrigation_system,
            "harvest_kg": e.harvest_kg,
            "harvest_destination": e.harvest_destination,
            "batch_lot": e.batch_lot,
            "weather_snapshot_json": e.weather_snapshot_json,
            "cost_eur": e.cost_eur,
            "notes": e.notes,
        }
        for e in entries
    ]
    return cfg_d, apps_d, eqs_d, parcels_d, entries_d


@router.get("/cue/overview")
def cue_overview(
    campaign_year: int | None = Query(default=None, ge=2020, le=2035),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cfg, apps, eqs, parcels, entries = _load_cue_raw_collections(db, company)
    cfg_d, apps_d, eqs_d, parcels_d, entries_d = _cue_dicts_for_engine(
        cfg, apps, eqs, parcels, entries
    )
    dashboard = compute_cue_dashboard(
        company_name=company.name,
        company_nif=company.nif,
        config=cfg_d,
        applicators=apps_d,
        equipments=eqs_d,
        parcels=parcels_d,
        entries=entries_d,
        campaign_year=campaign_year,
    )
    target_year = dashboard["campaign_year"]
    filtered_entries = [e for e in entries if e.entry_date.year == target_year]

    return {
        "config": _serialize_cue_config(cfg),
        "applicators": [_serialize_cue_applicator(a) for a in apps],
        "equipments": [_serialize_cue_equipment(eq) for eq in eqs],
        "entries": [_serialize_cue_entry(e) for e in filtered_entries],
        "dashboard": dashboard,
        "catalogs": {
            "phytosanitary": COMMON_PHYTOSANITARY_PRODUCTS,
            "fertilizers": COMMON_FERTILIZERS,
        },
    }


@router.put("/cue/config")
def cue_update_config(
    payload: CueConfigUpdate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    cfg = _ensure_cue_config(db, company)
    cfg.rea_code = (payload.rea_code or "").strip() or None
    cfg.campaign_year = payload.campaign_year
    cfg.advisor_name = (payload.advisor_name or "").strip() or None
    cfg.advisor_ropo = (payload.advisor_ropo or "").strip() or None
    cfg.integrated_pest_mgmt = payload.integrated_pest_mgmt
    db.commit()
    db.refresh(cfg)
    return _serialize_cue_config(cfg)


@router.post("/cue/applicators", status_code=status.HTTP_201_CREATED)
def cue_create_applicator(
    payload: CueApplicatorCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if payload.is_default:
        db.query(CueApplicator).filter(CueApplicator.company_id == company.id).update(
            {CueApplicator.is_default: False}
        )
    app_row = CueApplicator(
        company_id=company.id,
        full_name=payload.full_name.strip(),
        nif=(payload.nif or "").strip() or None,
        ropo_number=payload.ropo_number.strip(),
        ropo_level=payload.ropo_level,
        ropo_expiry=payload.ropo_expiry,
        is_default=payload.is_default,
    )
    db.add(app_row)
    db.commit()
    db.refresh(app_row)
    return _serialize_cue_applicator(app_row)


@router.delete("/cue/applicators/{applicator_id}", status_code=status.HTTP_204_NO_CONTENT)
def cue_delete_applicator(
    applicator_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    row = (
        db.query(CueApplicator)
        .filter(CueApplicator.id == applicator_id, CueApplicator.company_id == company.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Aplicador no encontrado.")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/cue/equipments", status_code=status.HTTP_201_CREATED)
def cue_create_equipment(
    payload: CueEquipmentCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if payload.is_default:
        db.query(CueEquipment).filter(CueEquipment.company_id == company.id).update(
            {CueEquipment.is_default: False}
        )
    eq_row = CueEquipment(
        company_id=company.id,
        name=payload.name.strip(),
        equipment_type=payload.equipment_type,
        roma_number=(payload.roma_number or "").strip() or None,
        iteaf_last_date=payload.iteaf_last_date,
        iteaf_next_date=payload.iteaf_next_date,
        is_default=payload.is_default,
    )
    db.add(eq_row)
    db.commit()
    db.refresh(eq_row)
    return _serialize_cue_equipment(eq_row)


@router.delete("/cue/equipments/{equipment_id}", status_code=status.HTTP_204_NO_CONTENT)
def cue_delete_equipment(
    equipment_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    row = (
        db.query(CueEquipment)
        .filter(CueEquipment.id == equipment_id, CueEquipment.company_id == company.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Equipo no encontrado.")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/cue/entries", status_code=status.HTTP_201_CREATED)
def cue_create_entry(
    payload: CueEntryCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parcel: Parcel | None = None
    if payload.parcel_id is not None:
        parcel = (
            db.query(Parcel)
            .filter(Parcel.id == payload.parcel_id, Parcel.company_id == company.id)
            .first()
        )
        if not parcel:
            raise HTTPException(status_code=404, detail="Parcela no encontrada en tu empresa.")

    if payload.applicator_id is not None:
        app_ok = (
            db.query(CueApplicator)
            .filter(
                CueApplicator.id == payload.applicator_id,
                CueApplicator.company_id == company.id,
            )
            .first()
        )
        if not app_ok:
            raise HTTPException(status_code=404, detail="Aplicador no encontrado.")

    if payload.equipment_id is not None:
        eq_ok = (
            db.query(CueEquipment)
            .filter(
                CueEquipment.id == payload.equipment_id,
                CueEquipment.company_id == company.id,
            )
            .first()
        )
        if not eq_ok:
            raise HTTPException(status_code=404, detail="Equipo no encontrado.")

    # Captura automática opcional de condiciones meteo (viento/Tª) para fitosanitarios
    weather_snap: dict[str, Any] | None = None
    if payload.capture_weather and payload.entry_type == "fitosanitario" and payload.entry_date == date.today():
        try:
            centroid = compute_geojson_centroid(parcel.sigpac_geojson) if parcel else None
            if centroid:
                lat, lon = centroid
                loc_lbl = parcel.name if parcel else company.name
                loc_src = "parcel_sigpac"
            else:
                lat, lon, loc_lbl, loc_src = _resolve_company_fallback_coords(db, company)
            fc = get_agricultural_forecast(lat, lon, loc_lbl, loc_src)
            cur = fc.get("current") or {}
            sw = fc.get("spray_window") or {}
            weather_snap = {
                "temp_c": cur.get("temp_c"),
                "wind_kmh": cur.get("wind_kmh"),
                "humidity_pct": cur.get("humidity_pct"),
                "rain_mm": cur.get("rain_mm"),
                "spray_status": sw.get("status"),
                "spray_label": sw.get("label"),
            }
        except Exception:
            weather_snap = None

    # Enlace automático opcional con las cuentas económicas de la explotación (cero doble trabajo)
    linked_tx_id: int | None = None
    if payload.create_transaction and payload.cost_eur and payload.cost_eur > 0:
        cat_map = {
            "fitosanitario": ("fitosanitarios", "gasto"),
            "fertilizacion": ("abono", "gasto"),
            "riego": ("agua", "gasto"),
            "cosecha": ("venta_cosecha", "ingreso"),
            "labor": ("mano_de_obra", "gasto"),
        }
        tx_cat, tx_type = cat_map.get(payload.entry_type, ("otros_gastos", "gasto"))
        label_part = payload.product_name or payload.pest_target or ENTRY_TYPE_LABELS.get(payload.entry_type, "Cuaderno")
        tx = Transaction(
            company_id=company.id,
            tx_date=payload.entry_date,
            concept=f"CUE · {label_part}"[:230],
            tx_type=tx_type,
            category=tx_cat,
            amount=float(payload.cost_eur),
            parcel_id=parcel.id if parcel else None,
            status="confirmado",
            source=payload.source,
            is_estimated=False,
            ai_confidence=1.0,
            ai_notes="Generado automáticamente desde el Cuaderno Digital (CUE).",
        )
        db.add(tx)
        db.flush()
        linked_tx_id = tx.id

    entry = CueEntry(
        company_id=company.id,
        entry_type=payload.entry_type,
        entry_date=payload.entry_date,
        parcel_id=parcel.id if parcel else None,
        sigpac_ref=(payload.sigpac_ref or "").strip() or (parcel.sigpac_ref if parcel else None),
        crop_name=(payload.crop_name or "").strip() or (parcel.crop_type if parcel else None),
        treated_area_ha=payload.treated_area_ha or (parcel.hectares if parcel else None),
        product_name=(payload.product_name or "").strip() or None,
        mapa_reg_number=(payload.mapa_reg_number or "").strip() or None,
        active_substance=(payload.active_substance or "").strip() or None,
        pest_target=(payload.pest_target or "").strip() or None,
        dose_value=payload.dose_value,
        dose_unit=(payload.dose_unit or "").strip() or None,
        broth_volume_l_ha=payload.broth_volume_l_ha,
        safety_days=payload.safety_days,
        applicator_id=payload.applicator_id,
        equipment_id=payload.equipment_id,
        fertilizer_type=(payload.fertilizer_type or "").strip() or None,
        n_pct=payload.n_pct,
        p_pct=payload.p_pct,
        k_pct=payload.k_pct,
        water_m3_ha=payload.water_m3_ha,
        irrigation_system=(payload.irrigation_system or "").strip() or None,
        harvest_kg=payload.harvest_kg,
        harvest_destination=(payload.harvest_destination or "").strip() or None,
        batch_lot=(payload.batch_lot or "").strip() or None,
        weather_snapshot_json=weather_snap,
        linked_transaction_id=linked_tx_id,
        cost_eur=payload.cost_eur,
        source=payload.source,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)

    # Recargar relaciones para serialización completa
    full_entry = (
        db.query(CueEntry)
        .options(
            joinedload(CueEntry.parcel),
            joinedload(CueEntry.applicator),
            joinedload(CueEntry.equipment),
        )
        .filter(CueEntry.id == entry.id)
        .first()
    )
    assert full_entry is not None
    return _serialize_cue_entry(full_entry)


@router.delete("/cue/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def cue_delete_entry(
    entry_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    row = (
        db.query(CueEntry)
        .filter(CueEntry.id == entry_id, CueEntry.company_id == company.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Anotación no encontrada.")
    db.delete(row)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _round_cue_draft(draft: dict[str, Any]) -> dict[str, Any]:
    """Redondea automáticamente los campos numéricos extraídos por voz/IA para ajustarlos a los formularios."""
    two_dec = ("treated_area_ha", "dose_value", "cost_eur")
    one_dec = ("n_pct", "p_pct", "k_pct", "water_m3_ha", "harvest_kg")
    for k in two_dec:
        if draft.get(k) is not None:
            draft[k] = round(float(draft[k]), 2)
    for k in one_dec:
        if draft.get(k) is not None:
            draft[k] = round(float(draft[k]), 1)
    if draft.get("broth_volume_l_ha") is not None:
        draft["broth_volume_l_ha"] = round(float(draft["broth_volume_l_ha"]))
    if draft.get("safety_days") is not None:
        draft["safety_days"] = max(0, int(round(float(draft["safety_days"]))))
    return draft


@router.post("/cue/extract/text")
def cue_extract_text(
    payload: CueTextExtractRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    p_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    extracted, ai_mode, model_used = ai_service.extract_cue_entry_from_text(payload.text, p_dicts)
    matched_parcel_id = None
    if extracted.parcel_name:
        target = extracted.parcel_name.lower()
        for p in parcels:
            if p.name.lower() == target or target in p.name.lower() or p.name.lower() in target:
                matched_parcel_id = p.id
                break
    return {
        "ai_mode": ai_mode,
        "model_used": model_used,
        "matched_parcel_id": matched_parcel_id,
        "draft": _round_cue_draft(extracted.model_dump()),
    }


@router.post("/cue/extract/media")
async def cue_extract_media(
    file: UploadFile = File(...),
    caption: str = "",
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="El archivo supera el límite de 20 MB.")

    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).all()
    p_dicts = [
        {"id": p.id, "name": p.name, "crop_type": p.crop_type, "hectares": p.hectares, "irrigation_type": p.irrigation_type}
        for p in parcels
    ]
    mime = file.content_type or "application/octet-stream"
    if mime.startswith("audio/") and len(content) < 500 and not caption.strip():
        return {
            "no_message": True,
            "message": "No se ha recibido ningún mensaje.",
            "ai_mode": "fallback",
            "model_used": "silence-check",
            "matched_parcel_id": None,
            "draft": None,
        }
    extracted, ai_mode, model_used = ai_service.extract_cue_entry_from_media(
        content=content,
        mime_type=mime,
        filename=file.filename or "adjunto",
        parcels=p_dicts,
        caption=caption,
    )
    if mime.startswith("audio/") and not extracted.has_content and not caption.strip():
        return {
            "no_message": True,
            "message": "No se ha recibido ningún mensaje.",
            "ai_mode": ai_mode,
            "model_used": model_used,
            "matched_parcel_id": None,
            "draft": None,
        }
    matched_parcel_id = None
    if extracted.parcel_name:
        target = extracted.parcel_name.lower()
        for p in parcels:
            if p.name.lower() == target or target in p.name.lower() or p.name.lower() in target:
                matched_parcel_id = p.id
                break
    return {
        "ai_mode": ai_mode,
        "model_used": model_used,
        "matched_parcel_id": matched_parcel_id,
        "draft": _round_cue_draft(extracted.model_dump()),
    }


@router.get("/cue/export/json")
def cue_export_siex_json(
    campaign_year: int | None = Query(default=None, ge=2020, le=2035),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    cfg, apps, eqs, parcels, entries = _load_cue_raw_collections(db, company)
    cfg_d, apps_d, eqs_d, parcels_d, entries_d = _cue_dicts_for_engine(
        cfg, apps, eqs, parcels, entries
    )
    target_year = campaign_year or cfg.campaign_year
    year_entries_d = [e for e in entries_d if e["entry_date"].year == target_year]
    dashboard = compute_cue_dashboard(
        company_name=company.name,
        company_nif=company.nif,
        config=cfg_d,
        applicators=apps_d,
        equipments=eqs_d,
        parcels=parcels_d,
        entries=entries_d,
        campaign_year=target_year,
    )
    payload = build_siex_json_export(
        company={
            "name": company.name,
            "nif": company.nif,
            "municipality": company.municipality,
            "province": company.province,
        },
        config=cfg_d,
        applicators=apps_d,
        equipments=eqs_d,
        parcels=parcels_d,
        entries=year_entries_d,
        dashboard=dashboard,
    )
    import json as _json

    body = _json.dumps(payload, ensure_ascii=False, indent=2)
    filename = f"CUE_SIEX_{company.nif}_{target_year}.json"
    return Response(
        content=body,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/cue/export/csv")
def cue_export_csv(
    campaign_year: int | None = Query(default=None, ge=2020, le=2035),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
):
    cfg, apps, eqs, parcels, entries = _load_cue_raw_collections(db, company)
    cfg_d, apps_d, eqs_d, parcels_d, entries_d = _cue_dicts_for_engine(
        cfg, apps, eqs, parcels, entries
    )
    target_year = campaign_year or cfg.campaign_year
    year_entries_d = [e for e in entries_d if e["entry_date"].year == target_year]
    csv_body = build_cue_csv_export(
        company_name=company.name,
        company_nif=company.nif,
        rea_code=cfg.rea_code,
        applicators=apps_d,
        equipments=eqs_d,
        parcels=parcels_d,
        entries=year_entries_d,
    )
    filename = f"CUE_Cuaderno_{company.nif}_{target_year}.csv"
    return Response(
        content=csv_body.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ==============================================================================
# PLANING MENSUAL DE LABORES Y TRATAMIENTOS (POR FINCA O GLOBAL)
# ==============================================================================


def _planned_task_to_dict(t: PlannedTask) -> dict[str, Any]:
    group_name = (t.parcel_group_name or (t.parcel.name if t.parcel else None) or "").strip() or None
    entry_date_iso: str | None = None
    if t.planned_day:
        try:
            entry_date_iso = date(t.campaign_year, t.month, t.planned_day).isoformat()
        except ValueError:
            entry_date_iso = None
    return {
        "id": t.id,
        "uid": f"planing:{t.id}",
        "source_type": "planing",
        "source_label": "Planing",
        "source_id": t.id,
        "editable": True,
        "pending_confirmation": False,
        "campaign_year": t.campaign_year,
        "month": t.month,
        "planned_day": t.planned_day,
        "entry_date": entry_date_iso,
        "task_kind": t.task_kind,
        "title": t.title,
        "parcel_id": t.parcel_id,
        "parcel_group_name": group_name,
        "scope": "finca" if group_name else "todas",
        "estimated_hours": t.estimated_hours,
        "amount_eur": None,
        "tx_type": None,
        "product_or_detail": t.product_or_detail,
        "status": t.status,
        "completed_at": t.completed_at.isoformat() if t.completed_at else None,
        "notes": t.notes,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }


def _collect_planning_available_years(db: Session, company_id: int, target_year: int) -> list[int]:
    cur_year = date.today().year
    years: set[int] = {cur_year - 1, cur_year, cur_year + 1, cur_year + 2, target_year}

    for (yr,) in (
        db.query(PlannedTask.campaign_year)
        .filter(PlannedTask.company_id == company_id)
        .distinct()
        .all()
    ):
        if yr is not None:
            years.add(int(yr))

    for (ed,) in (
        db.query(CueEntry.entry_date)
        .filter(CueEntry.company_id == company_id)
        .distinct()
        .all()
    ):
        if isinstance(ed, date):
            years.add(ed.year)

    for (td,) in (
        db.query(Transaction.tx_date)
        .filter(Transaction.company_id == company_id)
        .distinct()
        .all()
    ):
        if isinstance(td, date):
            years.add(td.year)

    return sorted(y for y in years if 2020 <= y <= 2040)


@router.get("/planning")
def get_planning_overview(
    year: int | None = Query(default=None, ge=2020, le=2040),
    parcel_group: str | None = Query(default=None, max_length=140),
    include_global: bool = Query(default=True),
    task_kind: str | None = Query(default=None, max_length=30),
    source_filter: str | None = Query(default=None, max_length=30),
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    target_year = year or date.today().year
    year_start = date(target_year, 1, 1)
    year_end = date(target_year, 12, 31)

    # 1. Tareas planificadas manualmente o sugeridas en el Planing
    planned_rows = (
        db.query(PlannedTask)
        .options(joinedload(PlannedTask.parcel))
        .filter(
            PlannedTask.company_id == company.id,
            PlannedTask.campaign_year == target_year,
        )
        .order_by(
            PlannedTask.month.asc(),
            PlannedTask.planned_day.asc().nullslast(),
            PlannedTask.id.asc(),
        )
        .all()
    )

    # 2. Anotaciones reales incorporadas en el Cuaderno Digital (CUE)
    cue_rows = (
        db.query(CueEntry)
        .options(joinedload(CueEntry.parcel))
        .filter(
            CueEntry.company_id == company.id,
            CueEntry.entry_date >= year_start,
            CueEntry.entry_date <= year_end,
        )
        .order_by(CueEntry.entry_date.asc(), CueEntry.id.asc())
        .all()
    )

    # 3. Registros y movimientos incorporados desde Inicio (Cuéntame / guardado directo) y Contar
    tx_rows = (
        db.query(Transaction)
        .options(joinedload(Transaction.parcel))
        .filter(
            Transaction.company_id == company.id,
            Transaction.tx_date >= year_start,
            Transaction.tx_date <= year_end,
        )
        .order_by(Transaction.tx_date.asc(), Transaction.id.asc())
        .all()
    )

    tx_by_id = {tx.id: tx for tx in tx_rows}
    linked_tx_ids = {e.linked_transaction_id for e in cue_rows if e.linked_transaction_id is not None}

    tasks: list[dict[str, Any]] = [_planned_task_to_dict(r) for r in planned_rows]

    for entry in cue_rows:
        linked_tx = tx_by_id.get(entry.linked_transaction_id) if entry.linked_transaction_id else None
        tasks.append(
            cue_entry_to_planning_item(
                {
                    "id": entry.id,
                    "entry_type": entry.entry_type,
                    "entry_date": entry.entry_date,
                    "recorded_at": entry.recorded_at,
                    "parcel_id": entry.parcel_id,
                    "parcel_name": entry.parcel.name if entry.parcel else None,
                    "crop_name": entry.crop_name,
                    "treated_area_ha": entry.treated_area_ha,
                    "product_name": entry.product_name,
                    "mapa_reg_number": entry.mapa_reg_number,
                    "pest_target": entry.pest_target,
                    "dose_value": entry.dose_value,
                    "dose_unit": entry.dose_unit,
                    "broth_volume_l_ha": entry.broth_volume_l_ha,
                    "safety_days": entry.safety_days,
                    "fertilizer_type": entry.fertilizer_type,
                    "n_pct": entry.n_pct,
                    "p_pct": entry.p_pct,
                    "k_pct": entry.k_pct,
                    "water_m3_ha": entry.water_m3_ha,
                    "irrigation_system": entry.irrigation_system,
                    "harvest_kg": entry.harvest_kg,
                    "harvest_destination": entry.harvest_destination,
                    "batch_lot": entry.batch_lot,
                    "cost_eur": entry.cost_eur,
                    "notes": entry.notes,
                },
                linked_labor_hours=linked_tx.labor_hours if linked_tx else None,
            )
        )

    for tx in tx_rows:
        if tx.id in linked_tx_ids:
            continue
        tx_payload = {
            "id": tx.id,
            "tx_date": tx.tx_date,
            "concept": tx.concept,
            "tx_type": tx.tx_type,
            "category": tx.category,
            "amount": tx.amount,
            "parcel_id": tx.parcel_id,
            "parcel_name": tx.parcel.name if tx.parcel else None,
            "status": tx.status,
            "source": tx.source,
            "is_estimated": bool(tx.is_estimated),
            "labor_hours": tx.labor_hours,
            "ai_notes": tx.ai_notes,
            "created_at": tx.created_at,
        }
        if not should_include_transaction_in_planning(tx_payload):
            continue
        tasks.append(transaction_to_planning_item(tx_payload))

    # Filtro por origen (todos | planing | cuaderno | registro | incorporados)
    src_filter = (source_filter or "").strip().lower()
    if src_filter and src_filter != "todos":
        if src_filter == "incorporados":
            tasks = [t for t in tasks if t["source_type"] in ("cuaderno", "registro")]
        else:
            tasks = [t for t in tasks if t["source_type"] == src_filter]

    # Filtro por tipo de labor/tratamiento
    if task_kind and task_kind != "todos":
        tasks = [t for t in tasks if t["task_kind"] == task_kind]

    # Filtro por finca agrupada o tareas globales
    filter_group = (parcel_group or "").strip().lower()
    if filter_group:
        if filter_group == "__global__":
            tasks = [t for t in tasks if t["scope"] == "todas"]
        else:
            tasks = [
                t
                for t in tasks
                if (t["parcel_group_name"] or "").strip().lower() == filter_group
                or (include_global and t["scope"] == "todas")
            ]

    # Orden cronológico: mes -> día -> registros reales antes que planificados sin día -> id
    tasks.sort(
        key=lambda t: (
            int(t["month"]),
            t["planned_day"] is None,
            int(t["planned_day"]) if t["planned_day"] is not None else 99,
            0 if t["source_type"] != "planing" else 1,
            int(t["id"]),
        )
    )

    summary = build_planning_summary(tasks)
    available_years = _collect_planning_available_years(db, company.id, target_year)

    return {
        "campaign_year": target_year,
        "available_years": available_years,
        "tasks": tasks,
        **summary,
    }


@router.post("/planning", status_code=status.HTTP_201_CREATED)
def create_planned_task(
    payload: PlannedTaskCreate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    parcel: Parcel | None = None
    if payload.parcel_id is not None:
        parcel = (
            db.query(Parcel)
            .filter(Parcel.id == payload.parcel_id, Parcel.company_id == company.id)
            .first()
        )
        if not parcel:
            raise HTTPException(status_code=404, detail="Parcela no encontrada en esta empresa.")

    group_name = (payload.parcel_group_name or (parcel.name if parcel else "") or "").strip() or None
    if group_name and parcel is None:
        matched = (
            db.query(Parcel)
            .filter(
                Parcel.company_id == company.id,
                func.lower(Parcel.name) == group_name.lower(),
            )
            .first()
        )
        if matched:
            parcel = matched

    now_dt = datetime.now() if payload.status == "hecha" else None
    task = PlannedTask(
        company_id=company.id,
        campaign_year=payload.campaign_year,
        month=payload.month,
        planned_day=payload.planned_day,
        task_kind=payload.task_kind,
        title=payload.title.strip(),
        parcel_id=parcel.id if parcel else None,
        parcel_group_name=group_name,
        estimated_hours=round(float(payload.estimated_hours), 2) if payload.estimated_hours is not None else None,
        product_or_detail=(payload.product_or_detail or "").strip() or None,
        status=payload.status,
        completed_at=now_dt,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(task)
    db.commit()
    full = (
        db.query(PlannedTask)
        .options(joinedload(PlannedTask.parcel))
        .filter(PlannedTask.id == task.id)
        .first()
    )
    assert full is not None
    return _planned_task_to_dict(full)


@router.put("/planning/{task_id}")
def update_planned_task(
    task_id: int,
    payload: PlannedTaskUpdate,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    task = (
        db.query(PlannedTask)
        .filter(PlannedTask.id == task_id, PlannedTask.company_id == company.id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Tarea planificada no encontrada.")

    data = payload.model_dump(exclude_unset=True)
    clear_parcel = bool(data.pop("clear_parcel", False))

    if clear_parcel:
        task.parcel_id = None
        task.parcel_group_name = None
    else:
        if "parcel_id" in data:
            pid = data["parcel_id"]
            if pid is None:
                task.parcel_id = None
            else:
                parcel = (
                    db.query(Parcel)
                    .filter(Parcel.id == pid, Parcel.company_id == company.id)
                    .first()
                )
                if not parcel:
                    raise HTTPException(status_code=404, detail="Parcela no encontrada en esta empresa.")
                task.parcel_id = parcel.id
                if "parcel_group_name" not in data:
                    task.parcel_group_name = parcel.name.strip()

        if "parcel_group_name" in data:
            gname = (data["parcel_group_name"] or "").strip() or None
            task.parcel_group_name = gname
            if gname is None:
                task.parcel_id = None

    for field in ("campaign_year", "month", "planned_day", "task_kind", "estimated_hours"):
        if field in data:
            setattr(task, field, data[field])

    if "title" in data and data["title"] is not None:
        task.title = data["title"].strip()
    if "product_or_detail" in data:
        task.product_or_detail = (data["product_or_detail"] or "").strip() or None
    if "notes" in data:
        task.notes = (data["notes"] or "").strip() or None
    if "status" in data and data["status"] is not None:
        new_status = data["status"]
        if new_status == "hecha" and task.status != "hecha":
            task.completed_at = datetime.now()
        elif new_status != "hecha":
            task.completed_at = None
        task.status = new_status

    db.commit()
    full = (
        db.query(PlannedTask)
        .options(joinedload(PlannedTask.parcel))
        .filter(PlannedTask.id == task.id)
        .first()
    )
    assert full is not None
    return _planned_task_to_dict(full)


@router.delete("/planning/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_planned_task(
    task_id: int,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> None:
    task = (
        db.query(PlannedTask)
        .filter(PlannedTask.id == task_id, PlannedTask.company_id == company.id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Tarea planificada no encontrada.")
    db.delete(task)
    db.commit()


@router.post("/planning/suggest")
def suggest_planning_for_company(
    payload: PlanningSuggestRequest,
    company: Company = Depends(get_active_company),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Genera un planing mensual base según los cultivos reales de la finca o de toda la explotación."""
    parcels = db.query(Parcel).filter(Parcel.company_id == company.id).order_by(Parcel.id.asc()).all()
    if not parcels:
        raise HTTPException(
            status_code=400,
            detail="Añade primero al menos una finca en «Fincas» para sugerir un planing según tus cultivos.",
        )

    # Agrupar fincas por nombre identificativo para no duplicar tareas en recintos del mismo grupo
    grouped: dict[str, tuple[Parcel, str]] = {}
    for p in parcels:
        clean_name = p.name.strip()
        key = clean_name.lower()
        if key not in grouped:
            grouped[key] = (p, clean_name)

    target_filter = (payload.parcel_group_name or "").strip().lower()
    if target_filter and target_filter != "__global__":
        if target_filter not in grouped:
            raise HTTPException(status_code=404, detail="Finca no encontrada para generar sugerencias.")
        targets = [grouped[target_filter]]
    else:
        targets = list(grouped.values())

    existing_rows = (
        db.query(PlannedTask)
        .filter(
            PlannedTask.company_id == company.id,
            PlannedTask.campaign_year == payload.campaign_year,
        )
        .all()
    )
    existing_keys = {
        (
            r.month,
            (r.parcel_group_name or "").strip().lower(),
            r.title.strip().lower(),
        )
        for r in existing_rows
    }

    created_count = 0
    for rep_parcel, group_name in targets:
        suggestions = suggest_seasonal_tasks_for_crop(rep_parcel.crop_type)
        for s in suggestions:
            dedupe_key = (int(s["month"]), group_name.lower(), str(s["title"]).strip().lower())
            if dedupe_key in existing_keys:
                continue
            existing_keys.add(dedupe_key)
            db.add(
                PlannedTask(
                    company_id=company.id,
                    campaign_year=payload.campaign_year,
                    month=int(s["month"]),
                    task_kind=str(s["task_kind"]),
                    title=str(s["title"]),
                    parcel_id=rep_parcel.id,
                    parcel_group_name=group_name,
                    estimated_hours=float(s["estimated_hours"]) if s.get("estimated_hours") else None,
                    product_or_detail=str(s["product_or_detail"]) if s.get("product_or_detail") else None,
                    status="pendiente",
                    notes=f"Sugerencia orientativa para {rep_parcel.crop_type}. Ajústala a tu finca.",
                )
            )
            created_count += 1

    db.commit()
    return {
        "created": created_count,
        "campaign_year": payload.campaign_year,
        "message": (
            f"Se han añadido {created_count} labores y tratamientos orientativos al planing de {payload.campaign_year}."
            if created_count > 0
            else f"Tu planing de {payload.campaign_year} ya tenía todas las sugerencias cargadas."
        ),
    }


