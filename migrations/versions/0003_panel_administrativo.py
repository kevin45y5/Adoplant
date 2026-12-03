"""Agrega roles del panel e historial de acciones."""
from alembic import op
import sqlalchemy as sa

revision = "0003_panel_administrativo"
down_revision = "0002_guias_cuidado"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "administrador",
        sa.Column("rol", sa.String(20), nullable=False, server_default="ADMINISTRADOR"),
        schema="public",
    )
    op.create_check_constraint(
        "ck_administrador_rol", "administrador",
        "rol IN ('ADMINISTRADOR', 'MODERADOR', 'ANALISTA', 'SIN_ACCESO')", schema="public",
    )
    op.create_table(
        "accion_administrativa",
        sa.Column("id_accion", sa.Integer(), primary_key=True),
        sa.Column("id_actor", sa.Integer(), nullable=False),
        sa.Column("accion", sa.String(60), nullable=False),
        sa.Column("entidad", sa.String(20), nullable=False),
        sa.Column("id_objetivo", sa.Integer(), nullable=False),
        sa.Column("detalle", sa.String(500)),
        sa.Column("fecha", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        schema="public",
    )


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM public.administrador WHERE rol <> 'ADMINISTRADOR')")):
        raise RuntimeError("El esquema anterior daría acceso completo a las cuentas con permisos limitados")
    op.drop_table("accion_administrativa", schema="public")
    op.drop_constraint("ck_administrador_rol", "administrador", schema="public", type_="check")
    op.drop_column("administrador", "rol", schema="public")
