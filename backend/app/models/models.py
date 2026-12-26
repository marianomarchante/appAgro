from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class Company(Base):
    """Empresa o explotación agrícola independiente (tenant)."""

    __tablename__ = "companies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    nif: Mapped[str] = mapped_column(String(30), nullable=False, unique=True, index=True)
    address: Mapped[str | None] = mapped_column(String(240), nullable=True)
    municipality: Mapped[str | None] = mapped_column(String(120), nullable=True)
    province: Mapped[str | None] = mapped_column(String(120), nullable=True)
    postal_code: Mapped[str | None] = mapped_column(String(20), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    email: Mapped[str | None] = mapped_column(String(160), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    enable_crop_studies: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    enable_decisions: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    users: Mapped[list["User"]] = relationship("User", back_populates="company")
    parcels: Mapped[list["Parcel"]] = relationship(
        "Parcel", back_populates="company", cascade="all, delete-orphan"
    )
    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction", back_populates="company", cascade="all, delete-orphan"
    )
    profiles: Mapped[list["FarmProfile"]] = relationship(
        "FarmProfile", back_populates="company", cascade="all, delete-orphan"
    )


class User(Base):
    """Usuario registrado con acceso a AgroCopiloto."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(180), nullable=False, unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="user")  # admin | user
    company_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="SET NULL"), nullable=True, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    company: Mapped[Company | None] = relationship("Company", back_populates="users")
    sessions: Mapped[list["UserSession"]] = relationship(
        "UserSession", back_populates="user", cascade="all, delete-orphan"
    )


class UserSession(Base):
    """Sesión activa respaldada en PostgreSQL (guarda solo SHA-256 del token)."""

    __tablename__ = "user_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    user: Mapped[User] = relationship("User", back_populates="sessions")


class FarmProfile(Base):
    """Perfil económico familiar y de disponibilidad de horas de cada empresa."""

    __tablename__ = "farm_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    farmer_name: Mapped[str] = mapped_column(String(80), nullable=False, default="Virginia")
    farm_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Mi Explotación")
    has_other_job: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    savings_eur: Mapped[float] = mapped_column(Float, nullable=False, default=28000.0)
    annual_debts_eur: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    free_hours_per_month: Mapped[float] = mapped_column(Float, nullable=False, default=60.0)
    peak_month: Mapped[str] = mapped_column(String(20), nullable=False, default="Septiembre")
    monthly_hours_json: Mapped[dict] = mapped_column(
        JSON,
        nullable=False,
        default=lambda: {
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
        },
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    company: Mapped[Company] = relationship("Company", back_populates="profiles")


class Parcel(Base):
    """Parcela o cultivo perteneciente exclusivamente a una empresa."""

    __tablename__ = "parcels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    crop_type: Mapped[str] = mapped_column(String(80), nullable=False)
    hectares: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    irrigation_type: Mapped[str] = mapped_column(String(40), nullable=False, default="secano")
    sigpac_ref: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    sigpac_uso: Mapped[str | None] = mapped_column(String(20), nullable=True)
    sigpac_slope_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    sigpac_irrigation_coef: Mapped[float | None] = mapped_column(Float, nullable=True)
    sigpac_geojson: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    company: Mapped[Company] = relationship("Company", back_populates="parcels")
    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction", back_populates="parcel", passive_deletes=True
    )


class Transaction(Base):
    """Movimiento económico agrícola aislado por empresa."""

    __tablename__ = "transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    tx_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    concept: Mapped[str] = mapped_column(String(240), nullable=False)
    tx_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    parcel_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("parcels.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="pendiente", index=True
    )
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="manual")
    is_estimated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    labor_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    original_filename: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ai_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    ai_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    raw_input: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    company: Mapped[Company] = relationship("Company", back_populates="transactions")
    parcel: Mapped[Parcel | None] = relationship("Parcel", back_populates="transactions")


class SimulationRecord(Base):
    """Historial de simulaciones económicas aislado por empresa."""

    __tablename__ = "simulation_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    simulator_type: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    inputs_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    results_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    ai_explanation_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# ==============================================================================
# CUADERNO DIGITAL DE EXPLOTACIÓN AGRÍCOLA (CUE · COMPATIBLE ANEXO V SIEX)
# ==============================================================================


class CueConfig(Base):
    """Configuración general CUE / REA por empresa (1 registro por empresa)."""

    __tablename__ = "cue_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, unique=True, index=True
    )
    rea_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    campaign_year: Mapped[int] = mapped_column(Integer, nullable=False, default=2026)
    advisor_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    advisor_ropo: Mapped[str | None] = mapped_column(String(60), nullable=True)
    integrated_pest_mgmt: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class CueApplicator(Base):
    """Aplicador de productos fitosanitarios (carné ROPO) de la empresa."""

    __tablename__ = "cue_applicators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    nif: Mapped[str | None] = mapped_column(String(30), nullable=True)
    ropo_number: Mapped[str] = mapped_column(String(60), nullable=False)
    ropo_level: Mapped[str] = mapped_column(String(40), nullable=False, default="cualificado")
    ropo_expiry: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CueEquipment(Base):
    """Equipo de aplicación de fitosanitarios o abonado (ROMA / ITEAF) de la empresa."""

    __tablename__ = "cue_equipments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    equipment_type: Mapped[str] = mapped_column(String(60), nullable=False, default="atomizador")
    roma_number: Mapped[str | None] = mapped_column(String(60), nullable=True)
    iteaf_last_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    iteaf_next_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CueEntry(Base):
    """Anotación oficial del Cuaderno de Campo (fitosanitario, fertilización, riego, cosecha, labor)."""

    __tablename__ = "cue_entries"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    entry_type: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    entry_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    parcel_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("parcels.id", ondelete="SET NULL"), nullable=True, index=True
    )
    sigpac_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    crop_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    treated_area_ha: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Fitosanitario y nombre comercial de abono
    product_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    mapa_reg_number: Mapped[str | None] = mapped_column(String(40), nullable=True)
    active_substance: Mapped[str | None] = mapped_column(String(160), nullable=True)
    pest_target: Mapped[str | None] = mapped_column(String(140), nullable=True)
    dose_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    dose_unit: Mapped[str | None] = mapped_column(String(30), nullable=True)
    broth_volume_l_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    safety_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    applicator_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("cue_applicators.id", ondelete="SET NULL"), nullable=True
    )
    equipment_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("cue_equipments.id", ondelete="SET NULL"), nullable=True
    )

    # Fertilización (N-P-K)
    fertilizer_type: Mapped[str | None] = mapped_column(String(60), nullable=True)
    n_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    p_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    k_pct: Mapped[float | None] = mapped_column(Float, nullable=True)

    # Riego
    water_m3_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    irrigation_system: Mapped[str | None] = mapped_column(String(40), nullable=True)

    # Cosecha / trazabilidad
    harvest_kg: Mapped[float | None] = mapped_column(Float, nullable=True)
    harvest_destination: Mapped[str | None] = mapped_column(String(140), nullable=True)
    batch_lot: Mapped[str | None] = mapped_column(String(80), nullable=True)

    # Clima, enlace económico y origen
    weather_snapshot_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    linked_transaction_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    cost_eur: Mapped[float | None] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="manual")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    parcel: Mapped[Parcel | None] = relationship("Parcel")
    applicator: Mapped[CueApplicator | None] = relationship("CueApplicator")
    equipment: Mapped[CueEquipment | None] = relationship("CueEquipment")


# ==============================================================================
# PLANING MENSUAL DE LABORES Y TRATAMIENTOS (POR FINCA O GLOBAL)
# ==============================================================================


class PlannedTask(Base):
    """Labor o tratamiento programado en el planing mensual de la empresa."""

    __tablename__ = "planned_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True
    )
    campaign_year: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    month: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    planned_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    task_kind: Mapped[str] = mapped_column(String(30), nullable=False, default="labor")
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    parcel_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("parcels.id", ondelete="SET NULL"), nullable=True, index=True
    )
    parcel_group_name: Mapped[str | None] = mapped_column(String(140), nullable=True)
    estimated_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    product_or_detail: Mapped[str | None] = mapped_column(String(200), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pendiente")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    parcel: Mapped[Parcel | None] = relationship("Parcel")


