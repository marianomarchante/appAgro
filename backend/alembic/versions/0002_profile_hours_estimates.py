"""Añade perfil económico/horas (farm_profiles) y campos is_estimated y labor_hours en transactions.

Revision ID: 0002_profile_hours_estimates
Revises: 0001_initial_schema
Create Date: 2026-12-22 11:00:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_profile_hours_estimates"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "farm_profiles",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("farmer_name", sa.String(length=80), nullable=False, server_default="Virginia"),
        sa.Column("farm_name", sa.String(length=120), nullable=False, server_default="Mi Explotación"),
        sa.Column("has_other_job", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("savings_eur", sa.Float(), nullable=False, server_default="28000.0"),
        sa.Column("annual_debts_eur", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("free_hours_per_month", sa.Float(), nullable=False, server_default="60.0"),
        sa.Column("peak_month", sa.String(length=20), nullable=False, server_default="Septiembre"),
        sa.Column("monthly_hours_json", sa.JSON(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_farm_profiles_id", "farm_profiles", ["id"])

    op.add_column(
        "transactions",
        sa.Column("is_estimated", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "transactions",
        sa.Column("labor_hours", sa.Float(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("transactions", "labor_hours")
    op.drop_column("transactions", "is_estimated")
    op.drop_index("ix_farm_profiles_id", table_name="farm_profiles")
    op.drop_table("farm_profiles")
