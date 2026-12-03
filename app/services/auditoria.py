from sqlalchemy.orm import Session

from app.models import AccionAdministrativa, Usuario


def registrar_accion(
    db: Session, actor: Usuario, accion: str, entidad: str, id_objetivo: int, detalle: str | None = None,
):
    db.add(AccionAdministrativa(
        id_actor=actor.id_usuario, accion=accion, entidad=entidad,
        id_objetivo=id_objetivo, detalle=detalle,
    ))
