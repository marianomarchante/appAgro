"""Añade campos oficiales SIGPAC (referencia, uso, pendiente, regadío y geometría GeoJSON) a parcels.

Revision ID: 0004_parcel_sigpac
Revises: 0003_multitenant_auth
Create Date: 2026-12-22 13:25:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0004_parcel_sigpac"
down_revision = "0003_multitenant_auth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("parcels", sa.Column("sigpac_ref", sa.String(length=64), nullable=True))
    op.add_column("parcels", sa.Column("sigpac_uso", sa.String(length=20), nullable=True))
    op.add_column("parcels", sa.Column("sigpac_slope_pct", sa.Float(), nullable=True))
    op.add_column("parcels", sa.Column("sigpac_irrigation_coef", sa.Float(), nullable=True))
    op.add_column("parcels", sa.Column("sigpac_geojson", sa.JSON(), nullable=True))
    op.create_index("ix_parcels_sigpac_ref", "parcels", ["sigpac_ref"])


def downgrade() -> None:
    op.drop_index("ix_parcels_sigpac_ref", table_name="parcels")
    op.drop_column("parcels", "sigpac_geojson")
    op.drop_column("parcels", "sigpac_irrigation_coef")
    op.drop_column("parcels", "sigpac_slope_pct")
    op.drop_column("parcels", "sigpac_uso")
    op.drop_column("parcels", "sigpac_ref")
