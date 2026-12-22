"""Esquema inicial de AgroCopiloto: parcelas, movimientos y simulaciones.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-01-01 00:00:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "parcels",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("crop_type", sa.String(length=80), nullable=False),
        sa.Column("hectares", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("irrigation_type", sa.String(length=40), nullable=False, server_default="secano"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_parcels_id", "parcels", ["id"])

    op.create_table(
        "transactions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tx_date", sa.Date(), nullable=False),
        sa.Column("concept", sa.String(length=240), nullable=False),
        sa.Column("tx_type", sa.String(length=20), nullable=False),
        sa.Column("category", sa.String(length=60), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False),
        sa.Column(
            "parcel_id",
            sa.Integer(),
            sa.ForeignKey("parcels.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pendiente"),
        sa.Column("source", sa.String(length=20), nullable=False, server_default="manual"),
        sa.Column("file_path", sa.String(length=300), nullable=True),
        sa.Column("original_filename", sa.String(length=200), nullable=True),
        sa.Column("ai_confidence", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("ai_notes", sa.Text(), nullable=True),
        sa.Column("raw_input", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_transactions_id", "transactions", ["id"])
    op.create_index("ix_transactions_tx_date", "transactions", ["tx_date"])
    op.create_index("ix_transactions_tx_type", "transactions", ["tx_type"])
    op.create_index("ix_transactions_category", "transactions", ["category"])
    op.create_index("ix_transactions_parcel_id", "transactions", ["parcel_id"])
    op.create_index("ix_transactions_status", "transactions", ["status"])

    op.create_table(
        "simulation_records",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("simulator_type", sa.String(length=50), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("inputs_json", sa.JSON(), nullable=False),
        sa.Column("results_json", sa.JSON(), nullable=False),
        sa.Column("ai_explanation_json", sa.JSON(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_simulation_records_id", "simulation_records", ["id"])
    op.create_index("ix_simulation_records_simulator_type", "simulation_records", ["simulator_type"])


def downgrade() -> None:
    op.drop_table("simulation_records")
    op.drop_table("transactions")
    op.drop_table("parcels")
