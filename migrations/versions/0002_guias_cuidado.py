"""Crea la biblioteca de cuidados y sus primeras fichas."""
from alembic import op
import sqlalchemy as sa

revision = "0002_guias_cuidado"
down_revision = "0001_base_existente"
branch_labels = None
depends_on = None


def upgrade():
    guias = op.create_table(
        "guia_cuidado",
        sa.Column("id_guia", sa.Integer(), primary_key=True),
        sa.Column("id_autor", sa.Integer(), sa.ForeignKey("public.usuario.id_usuario", ondelete="SET NULL")),
        sa.Column("oficial", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("tipo", sa.String(10), nullable=False),
        sa.Column("titulo", sa.String(110), nullable=False),
        sa.Column("planta", sa.String(100)),
        sa.Column("luz", sa.String(240)),
        sa.Column("riego", sa.String(240)),
        sa.Column("sustrato", sa.String(240)),
        sa.Column("contenido", sa.Text(), nullable=False),
        sa.Column("fuente", sa.String(500)),
        sa.Column("fecha_publicacion", sa.DateTime(timezone=True), nullable=False,
                  server_default=sa.func.now()),
        sa.CheckConstraint("tipo IN ('guia', 'consejo')", name="ck_guia_cuidado_tipo"),
        schema="public",
    )
    op.bulk_insert(guias, [
        {
            "oficial": True,
            "tipo": "consejo",
            "titulo": "Revisa la tierra antes de regar",
            "planta": None,
            "luz": None,
            "riego": None,
            "sustrato": None,
            "contenido": (
                "Antes de regar una planta que acabas de recibir, toca el sustrato y pregunta a la "
                "persona donante cuándo la regó por última vez. Con poca luz, algunas plantas usan "
                "menos agua y su tierra tarda más en secarse. Ajusta el riego a la especie y al "
                "lugar donde la pusiste."
            ),
            "fuente": "https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/lighting-for-indoor-plants",
        },
        {
            "oficial": True,
            "tipo": "guia",
            "titulo": "Primeros cuidados de una monstera",
            "planta": "Monstera deliciosa",
            "luz": "Busca un lugar cálido con luz abundante e indirecta, como una ventana con cortina ligera.",
            "riego": "Deja que el sustrato esté casi seco antes de regar a fondo. Vacía el plato debajo de la maceta.",
            "sustrato": "Usa una mezcla para macetas con buen drenaje y una maceta con orificios.",
            "contenido": (
                "Si recibiste una monstera que ya trepa, dale un tutor para sostener sus tallos. "
                "Mantenla fuera del alcance de niños y mascotas, ya que puede causar daño si la ingieren."
            ),
            "fuente": "https://www.rhs.org.uk/plants/swiss-cheese-plants/how-to-grow-swiss-cheese-plants",
        },
    ])


def downgrade():
    op.drop_table("guia_cuidado", schema="public")
