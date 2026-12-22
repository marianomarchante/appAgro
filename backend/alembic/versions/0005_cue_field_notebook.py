"""Crea tablas del Cuaderno Digital de Explotación Agrícola (CUE / Anexo V SIEX).

Revision ID: 0005_cue_field_notebook
Revises: 0004_parcel_sigpac
Create Date: 2026-12-22 17:30:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0005_cue_field_notebook"
down_revision = "0004_parcel_sigpac"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cue_configs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("rea_code", sa.String(length=60), nullable=True),
        sa.Column("campaign_year", sa.Integer(), nullable=False, server_default="2026"),
        sa.Column("advisor_name", sa.String(length=140), nullable=True),
        sa.Column("advisor_ropo", sa.String(length=60), nullable=True),
        sa.Column("integrated_pest_mgmt", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_cue_configs_company_id", "cue_configs", ["company_id"])

    op.create_table(
        "cue_applicators",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("full_name", sa.String(length=140), nullable=False),
        sa.Column("nif", sa.String(length=30), nullable=True),
        sa.Column("ropo_number", sa.String(length=60), nullable=False),
        sa.Column("ropo_level", sa.String(length=40), nullable=False, server_default="cualificado"),
        sa.Column("ropo_expiry", sa.Date(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_cue_applicators_company_id", "cue_applicators", ["company_id"])

    op.create_table(
        "cue_equipments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=140), nullable=False),
        sa.Column("equipment_type", sa.String(length=60), nullable=False, server_default="atomizador"),
        sa.Column("roma_number", sa.String(length=60), nullable=True),
        sa.Column("iteaf_last_date", sa.Date(), nullable=True),
        sa.Column("iteaf_next_date", sa.Date(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_cue_equipments_company_id", "cue_equipments", ["company_id"])

    op.create_table(
        "cue_entries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("entry_type", sa.String(length=30), nullable=False),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "parcel_id",
            sa.Integer(),
            sa.ForeignKey("parcels.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("sigpac_ref", sa.String(length=64), nullable=True),
        sa.Column("crop_name", sa.String(length=100), nullable=True),
        sa.Column("treated_area_ha", sa.Float(), nullable=True),
        sa.Column("product_name", sa.String(length=160), nullable=True),
        sa.Column("mapa_reg_number", sa.String(length=40), nullable=True),
        sa.Column("active_substance", sa.String(length=160), nullable=True),
        sa.Column("pest_target", sa.String(length=140), nullable=True),
        sa.Column("dose_value", sa.Float(), nullable=True),
        sa.Column("dose_unit", sa.String(length=30), nullable=True),
        sa.Column("broth_volume_l_ha", sa.Float(), nullable=True),
        sa.Column("safety_days", sa.Integer(), nullable=True),
        sa.Column(
            "applicator_id",
            sa.Integer(),
            sa.ForeignKey("cue_applicators.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "equipment_id",
            sa.Integer(),
            sa.ForeignKey("cue_equipments.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("fertilizer_type", sa.String(length=60), nullable=True),
        sa.Column("n_pct", sa.Float(), nullable=True),
        sa.Column("p_pct", sa.Float(), nullable=True),
        sa.Column("k_pct", sa.Float(), nullable=True),
        sa.Column("water_m3_ha", sa.Float(), nullable=True),
        sa.Column("irrigation_system", sa.String(length=40), nullable=True),
        sa.Column("harvest_kg", sa.Float(), nullable=True),
        sa.Column("harvest_destination", sa.String(length=140), nullable=True),
        sa.Column("batch_lot", sa.String(length=80), nullable=True),
        sa.Column("weather_snapshot_json", sa.JSON(), nullable=True),
        sa.Column(
            "linked_transaction_id",
            sa.Integer(),
            sa.ForeignKey("transactions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("cost_eur", sa.Float(), nullable=True),
        sa.Column("source", sa.String(length=20), nullable=False, server_default="manual"),
        sa.Column("notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_cue_entries_company_id", "cue_entries", ["company_id"])
    op.create_index("ix_cue_entries_entry_type", "cue_entries", ["entry_type"])
    op.create_index("ix_cue_entries_entry_date", "cue_entries", ["entry_date"])
    op.create_index("ix_cue_entries_parcel_id", "cue_entries", ["parcel_id"])


def downgrade() -> None:
    op.drop_index("ix_cue_entries_parcel_id", table_name="cue_entries")
    op.drop_index("ix_cue_entries_entry_date", table_name="cue_entries")
    op.drop_index("ix_cue_entries_entry_type", table_name="cue_entries")
    op.drop_index("ix_cue_entries_company_id", table_name="cue_entries")
    op.drop_table("cue_entries")

    op.drop_index("ix_cue_equipments_company_id", table_name="cue_equipments")
    op.drop_table("cue_equipments")

    op.drop_index("ix_cue_applicators_company_id", table_name="cue_applicators")
    op.drop_table("cue_applicators")

    op.drop_index("ix_cue_configs_company_id", table_name="cue_configs")
    op.drop_table("cue_configs")
