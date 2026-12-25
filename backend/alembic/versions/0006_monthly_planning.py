"""Crea tabla de Planing Mensual de Labores y Tratamientos por finca o global.

Revision ID: 0006_monthly_planning
Revises: 0005_cue_field_notebook
Create Date: 2026-12-25 11:50:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0006_monthly_planning"
down_revision = "0005_cue_field_notebook"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "planned_tasks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("campaign_year", sa.Integer(), nullable=False, server_default="2026"),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("planned_day", sa.Integer(), nullable=True),
        sa.Column("task_kind", sa.String(length=30), nullable=False, server_default="labor"),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column(
            "parcel_id",
            sa.Integer(),
            sa.ForeignKey("parcels.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("parcel_group_name", sa.String(length=140), nullable=True),
        sa.Column("estimated_hours", sa.Float(), nullable=True),
        sa.Column("product_or_detail", sa.String(length=200), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pendiente"),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index("ix_planned_tasks_company_id", "planned_tasks", ["company_id"])
    op.create_index("ix_planned_tasks_campaign_year", "planned_tasks", ["campaign_year"])
    op.create_index("ix_planned_tasks_month", "planned_tasks", ["month"])
    op.create_index("ix_planned_tasks_parcel_id", "planned_tasks", ["parcel_id"])


def downgrade() -> None:
    op.drop_index("ix_planned_tasks_parcel_id", table_name="planned_tasks")
    op.drop_index("ix_planned_tasks_month", table_name="planned_tasks")
    op.drop_index("ix_planned_tasks_campaign_year", table_name="planned_tasks")
    op.drop_index("ix_planned_tasks_company_id", table_name="planned_tasks")
    op.drop_table("planned_tasks")
