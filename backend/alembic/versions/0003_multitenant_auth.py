"""Añade autenticación (users, user_sessions) y aislamiento multi-empresa (companies + company_id).

Revision ID: 0003_multitenant_auth
Revises: 0002_profile_hours_estimates
Create Date: 2026-12-22 12:30:00
"""

from alembic import op
import sqlalchemy as sa

revision = "0003_multitenant_auth"
down_revision = "0002_profile_hours_estimates"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Crear tabla de empresas (tenants)
    op.create_table(
        "companies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("nif", sa.String(length=30), nullable=False, unique=True),
        sa.Column("address", sa.String(length=240), nullable=True),
        sa.Column("municipality", sa.String(length=120), nullable=True),
        sa.Column("province", sa.String(length=120), nullable=True),
        sa.Column("postal_code", sa.String(length=20), nullable=True),
        sa.Column("phone", sa.String(length=40), nullable=True),
        sa.Column("email", sa.String(length=160), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_companies_id", "companies", ["id"])
    op.create_index("ix_companies_nif", "companies", ["nif"], unique=True)

    # 2. Crear tabla de usuarios
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("email", sa.String(length=180), nullable=False, unique=True),
        sa.Column("full_name", sa.String(length=140), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False, server_default="user"),
        sa.Column(
            "company_id",
            sa.Integer(),
            sa.ForeignKey("companies.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_users_id", "users", ["id"])
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_company_id", "users", ["company_id"])

    # 3. Crear tabla de sesiones
    op.create_table(
        "user_sessions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
    )
    op.create_index("ix_user_sessions_id", "user_sessions", ["id"])
    op.create_index("ix_user_sessions_token_hash", "user_sessions", ["token_hash"], unique=True)
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_expires_at", "user_sessions", ["expires_at"])

    # 4. Añadir company_id (inicialmente nullable para migrar datos existentes sin pérdida)
    for table in ("farm_profiles", "parcels", "transactions", "simulation_records"):
        op.add_column(
            table,
            sa.Column(
                "company_id",
                sa.Integer(),
                sa.ForeignKey("companies.id", ondelete="CASCADE"),
                nullable=True,
            ),
        )
        op.create_index(f"ix_{table}_company_id", table, ["company_id"])

    # 5. Crear empresa por defecto para los datos ya existentes en la BD
    conn = op.get_bind()
    res = conn.execute(
        sa.text(
            "INSERT INTO companies (name, nif, municipality, province, is_active) "
            "VALUES ('Explotación Familiar Principal', 'B00000000', 'Villarta de San Juan', 'Ciudad Real', true) "
            "RETURNING id"
        )
    )
    default_company_id = res.scalar_one()

    # Si hubiera más de un farm_profile previo, dejar solo el primero antes de poner índice único
    conn.execute(
        sa.text(
            "DELETE FROM farm_profiles WHERE id NOT IN (SELECT MIN(id) FROM farm_profiles)"
        )
    )

    for table in ("farm_profiles", "parcels", "transactions", "simulation_records"):
        conn.execute(
            sa.text(f"UPDATE {table} SET company_id = :cid WHERE company_id IS NULL"),
            {"cid": default_company_id},
        )
        op.alter_column(table, "company_id", nullable=False)

    op.create_unique_constraint("uq_farm_profiles_company_id", "farm_profiles", ["company_id"])


def downgrade() -> None:
    op.drop_constraint("uq_farm_profiles_company_id", "farm_profiles", type_="unique")
    for table in ("simulation_records", "transactions", "parcels", "farm_profiles"):
        op.drop_index(f"ix_{table}_company_id", table_name=table)
        op.drop_column(table, "company_id")
    op.drop_table("user_sessions")
    op.drop_table("users")
    op.drop_table("companies")
