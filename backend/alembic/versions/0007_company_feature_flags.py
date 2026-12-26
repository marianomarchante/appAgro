"""Añade banderas opcionales de menú (Cultivos y Decisiones) en companies.

Revision ID: 0007_company_feature_flags
Revises: 0006_monthly_planning
Create Date: 2026-12-26 13:22:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0007_company_feature_flags"
down_revision = "0006_monthly_planning"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "companies",
        sa.Column(
            "enable_crop_studies",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )
    op.add_column(
        "companies",
        sa.Column(
            "enable_decisions",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
    )


def downgrade() -> None:
    op.drop_column("companies", "enable_decisions")
    op.drop_column("companies", "enable_crop_studies")
