from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, TypeAdapter, field_validator, model_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import obtener_administrador_actual, obtener_usuario_actual
from app.models import GuiaCuidado, Usuario

router = APIRouter(prefix="/guias", tags=["Guías de cuidado"])
TipoGuia = Literal["guia", "consejo"]
OrigenGuia = Literal["equipo", "comunidad"]
url_http = TypeAdapter(HttpUrl)


class GuiaEntrada(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    tipo: TipoGuia
    titulo: str = Field(min_length=4, max_length=110)
    planta: str | None = Field(default=None, max_length=100)
    luz: str | None = Field(default=None, max_length=240)
    riego: str | None = Field(default=None, max_length=240)
    sustrato: str | None = Field(default=None, max_length=240)
    contenido: str = Field(min_length=20, max_length=3000)
    fuente: str | None = Field(default=None, max_length=500)

    @field_validator("fuente")
    @classmethod
    def validar_fuente(cls, fuente):
        if not fuente:
            return None
        url = url_http.validate_python(fuente)
        if url.username is not None or url.password is not None or len(str(url)) > 500:
            raise ValueError("Introduce un enlace público sin credenciales")
        return str(url)

    @model_validator(mode="after")
    def comprobar_cuidados(self):
        if self.tipo == "guia" and not all((self.planta, self.luz, self.riego, self.sustrato)):
            raise ValueError("Indica la planta, la luz, el riego y el sustrato para publicar una guía")
        return self


class GuiaRespuesta(GuiaEntrada):
    model_config = ConfigDict(from_attributes=True)

    id_guia: int
    oficial: bool
    autor: str
    propia: bool
    fecha_publicacion: datetime


class BibliotecaGuias(BaseModel):
    guias: list[GuiaRespuesta]
    siguiente: int | None


def presentar(guia: GuiaCuidado, nombre: str | None, id_usuario: int) -> GuiaRespuesta:
    return GuiaRespuesta(
        tipo=guia.tipo, titulo=guia.titulo, planta=guia.planta, luz=guia.luz,
        riego=guia.riego, sustrato=guia.sustrato, contenido=guia.contenido,
        fuente=guia.fuente, id_guia=guia.id_guia, oficial=guia.oficial,
        autor="Equipo PlantHaven" if guia.oficial else nombre or "Comunidad",
        propia=guia.id_autor == id_usuario, fecha_publicacion=guia.fecha_publicacion,
    )


@router.get("", response_model=BibliotecaGuias)
def listar_guias(
    q: str = Query(default="", max_length=110),
    tipo: TipoGuia | None = None,
    origen: OrigenGuia | None = None,
    antes_de: int | None = Query(default=None, gt=0),
    limite: int = Query(default=12, ge=1, le=50),
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(obtener_usuario_actual),
):
    consulta = (
        select(GuiaCuidado, Usuario.nombre)
        .outerjoin(Usuario, GuiaCuidado.id_autor == Usuario.id_usuario)
        .order_by(GuiaCuidado.id_guia.desc())
        .limit(limite + 1)
    )
    if q.strip():
        consulta = consulta.where(or_(
            GuiaCuidado.titulo.icontains(q.strip(), autoescape=True),
            GuiaCuidado.planta.icontains(q.strip(), autoescape=True),
        ))
    if tipo:
        consulta = consulta.where(GuiaCuidado.tipo == tipo)
    if origen:
        consulta = consulta.where(GuiaCuidado.oficial == (origen == "equipo"))
    if antes_de is not None:
        consulta = consulta.where(GuiaCuidado.id_guia < antes_de)

    filas = db.execute(consulta).all()
    guias = [presentar(guia, nombre, usuario.id_usuario) for guia, nombre in filas[:limite]]
    return BibliotecaGuias(guias=guias, siguiente=guias[-1].id_guia if len(filas) > limite else None)


@router.post("", response_model=GuiaRespuesta, status_code=201)
def publicar_aporte(
    datos: GuiaEntrada,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(obtener_usuario_actual),
):
    return guardar_guia(datos, db, usuario, oficial=False)


@router.post("/equipo", response_model=GuiaRespuesta, status_code=201)
def publicar_oficial(
    datos: GuiaEntrada,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(obtener_administrador_actual),
):
    return guardar_guia(datos, db, usuario, oficial=True)


def guardar_guia(datos: GuiaEntrada, db: Session, usuario: Usuario, *, oficial: bool):
    guia = GuiaCuidado(**datos.model_dump(), id_autor=usuario.id_usuario, oficial=oficial)
    db.add(guia)
    db.flush()
    respuesta = presentar(guia, usuario.nombre, usuario.id_usuario)
    db.commit()
    return respuesta


@router.delete("/{id_guia}", status_code=204)
def retirar_guia(
    id_guia: int,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(obtener_usuario_actual),
):
    guia = db.get(GuiaCuidado, id_guia)
    if guia is None:
        raise HTTPException(status_code=404, detail="La publicación de cuidados ya no está disponible")
    if guia.oficial or guia.id_autor != usuario.id_usuario:
        obtener_administrador_actual(usuario, db)
    db.delete(guia)
    db.commit()
    return Response(status_code=204)
