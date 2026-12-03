import re

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from sqlalchemy import select

from app.database import get_db
from app.models import Administrador, Usuario
from app.security import JWT_ALGORITHM, JWT_SECRET_KEY


bearer = HTTPBearer(auto_error=False)


def usuario_por_token(token: str | None, db: Session) -> Usuario:
    """Valida un JWT y devuelve su usuario; la usan HTTP y WebSocket."""
    error_autenticacion = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token ausente, inválido o vencido",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not token:
        raise error_autenticacion

    try:
        contenido = jwt.decode(
            token,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp", "iat"]},
        )

        identificador = contenido["sub"]

        if not isinstance(identificador, str):
            raise error_autenticacion

        if re.fullmatch(r"[1-9][0-9]{0,9}", identificador) is None:
            raise error_autenticacion

        id_usuario = int(identificador)

        if id_usuario > 2_147_483_647:
            raise error_autenticacion

    except jwt.InvalidTokenError:
        raise error_autenticacion from None

    usuario = db.get(Usuario, id_usuario)

    if usuario is None:
        raise error_autenticacion

    if usuario.estado != "ACTIVO":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La cuenta está bloqueada",
        )

    return usuario


def obtener_usuario_actual(
    credenciales: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> Usuario:
    return usuario_por_token(
        credenciales.credentials if credenciales is not None else None, db
    )


def obtener_funcion_actual(
    usuario: Usuario = Depends(obtener_usuario_actual),
    db: Session = Depends(get_db),
) -> str:
    consulta = select(Administrador.rol).where(
        Administrador.id_usuario == usuario.id_usuario
    )
    rol = db.execute(consulta).scalar_one_or_none()
    if rol not in ("ADMINISTRADOR", "MODERADOR", "ANALISTA"):
        raise HTTPException(
            status_code=403, detail="Tu cuenta no tiene acceso al panel"
        )
    return rol


def obtener_administrador_actual(
    usuario: Usuario = Depends(obtener_usuario_actual),
    db: Session = Depends(get_db),
) -> Usuario:
    if obtener_funcion_actual(usuario, db) != "ADMINISTRADOR":
        raise HTTPException(403, "Se requieren permisos de administrador")
    return usuario


def obtener_moderador_actual(
    usuario: Usuario = Depends(obtener_usuario_actual),
    rol: str = Depends(obtener_funcion_actual),
) -> Usuario:
    if rol not in ("ADMINISTRADOR", "MODERADOR"):
        raise HTTPException(403, "Se requieren permisos de moderación")
    return usuario
