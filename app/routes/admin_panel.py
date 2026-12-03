from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import obtener_administrador_actual, obtener_funcion_actual, obtener_usuario_actual
from app.models import AccionAdministrativa, Administrador, Usuario
from app.services.auditoria import registrar_accion

router = APIRouter(prefix="/admin", tags=["Administración"])


@router.get("/me")
def perfil_admin(
    usuario: Usuario = Depends(obtener_usuario_actual),
    rol: str = Depends(obtener_funcion_actual),
):
    return {"id_usuario": usuario.id_usuario, "nombre": usuario.nombre,
            "correo": usuario.correo, "administrador": rol == "ADMINISTRADOR", "rol": rol}


@router.get("/historial", dependencies=[Depends(obtener_administrador_actual)])
def historial(
    db: Session = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    consulta = (
        select(AccionAdministrativa, Usuario.nombre, Usuario.apellido)
        .outerjoin(Usuario, Usuario.id_usuario == AccionAdministrativa.id_actor)
        .order_by(AccionAdministrativa.id_accion.desc())
        .offset(skip).limit(limit + 1)
    )
    filas = db.execute(consulta).all()
    return {"filas": [
        {"id_accion": a.id_accion, "fecha": a.fecha, "id_actor": a.id_actor,
         "actor": " ".join(filter(None, (nombre, apellido))) or f"Usuario #{a.id_actor}",
         "accion": a.accion, "entidad": a.entidad, "id_objetivo": a.id_objetivo, "detalle": a.detalle}
        for a, nombre, apellido in filas[:limit]
    ], "hay_mas": len(filas) > limit}


@router.get("/equipo", dependencies=[Depends(obtener_administrador_actual)])
def listar_equipo(
    db: Session = Depends(get_db),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
):
    filas = db.execute(
        select(Usuario.id_usuario, Usuario.nombre, Usuario.apellido, Usuario.estado, Administrador.rol)
        .join(Administrador, Administrador.id_usuario == Usuario.id_usuario)
        .where(Administrador.rol != "SIN_ACCESO")
        .order_by(Usuario.id_usuario).offset(skip).limit(limit + 1)
    ).mappings().all()
    return {"filas": filas[:limit], "hay_mas": len(filas) > limit}


class CambioFuncion(BaseModel):
    rol: Literal["ADMINISTRADOR", "MODERADOR", "ANALISTA", "SIN_ACCESO"]


@router.patch("/equipo/{id_usuario}")
def cambiar_funcion(
    datos: CambioFuncion,
    id_usuario: int = Path(ge=1, le=2_147_483_647),
    actor: Usuario = Depends(obtener_administrador_actual),
    db: Session = Depends(get_db),
):
    ids = (actor.id_usuario, id_usuario)
    usuarios = {u.id_usuario: u for u in db.scalars(
        select(Usuario).where(Usuario.id_usuario.in_(ids)).order_by(Usuario.id_usuario)
        .with_for_update().execution_options(populate_existing=True)
    )}
    destino = usuarios.get(id_usuario)
    rol_actor = db.scalar(select(Administrador.rol).where(Administrador.id_usuario == actor.id_usuario))
    if actor.estado != "ACTIVO" or rol_actor != "ADMINISTRADOR":
        raise HTTPException(403, "Se requieren permisos de administrador")
    if destino is None:
        raise HTTPException(404, "Usuario no encontrado")
    if id_usuario == actor.id_usuario and datos.rol != "ADMINISTRADOR":
        raise HTTPException(409, "Tu cuenta debe conservar la administración del panel")
    if destino.estado != "ACTIVO" and datos.rol != "SIN_ACCESO":
        raise HTTPException(409, "Activa la cuenta antes de asignarle acceso")

    miembro = db.scalar(select(Administrador).where(Administrador.id_usuario == id_usuario))
    anterior = miembro.rol if miembro else "SIN_ACCESO"
    if anterior != datos.rol:
        if miembro is None:
            db.add(Administrador(id_usuario=id_usuario, rol=datos.rol))
        else:
            miembro.rol = datos.rol
        registrar_accion(db, actor, "Cambió permisos", "Usuario", id_usuario, f"{anterior} → {datos.rol}")
        db.commit()
    return {"id_usuario": id_usuario, "rol": datos.rol}
