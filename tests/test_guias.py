from contextlib import contextmanager

import pytest

from app.database import get_db
from app.main import app
from app.models import GuiaCuidado
from test_admin_usuarios import admin_api, cabecera


@pytest.fixture
def biblioteca(admin_api):
    with contextmanager(app.dependency_overrides[get_db])() as db:
        GuiaCuidado.__table__.create(db.connection())
        db.commit()
    return admin_api


def test_publicacion_visible_a_otra_cuenta_y_permisos(biblioteca):
    cliente, password = biblioteca
    admin = cabecera(cliente, password)
    autor = cabecera(cliente, password, 2)
    lector = cabecera(cliente, password, 3)
    consejo = {
        "tipo": "consejo",
        "titulo": "Revisa el sustrato de tu monstera",
        "planta": "Monstera",
        "contenido": "Comprueba la tierra con un dedo antes de añadir agua.",
    }

    assert cliente.get("/api/guias").status_code == 401
    assert cliente.post("/api/guias/equipo", json=consejo, headers=autor).status_code == 403
    assert cliente.post("/api/guias", json={**consejo, "oficial": True}, headers=autor).status_code == 422
    aporte = cliente.post("/api/guias", json=consejo, headers=autor)
    assert aporte.status_code == 201
    assert aporte.json()["propia"] is True
    oficial = cliente.post("/api/guias/equipo", json=consejo, headers=admin)
    assert oficial.status_code == 201
    assert oficial.json()["autor"] == "Equipo PlantHaven"

    pagina = cliente.get("/api/guias?q=MONSTERA&limite=1", headers=lector).json()
    assert pagina["guias"][0]["oficial"] is True
    segunda = cliente.get("/api/guias", params={"antes_de": pagina["siguiente"]}, headers=lector).json()
    vista = segunda["guias"][0]
    assert vista["id_guia"] == aporte.json()["id_guia"]
    assert vista["autor"] == "Lucia"
    assert vista["propia"] is False
    assert "correo" not in vista
    assert cliente.get("/api/guias?q=%25", headers=lector).json()["guias"] == []

    ruta = f"/api/guias/{vista['id_guia']}"
    assert cliente.delete(ruta, headers=lector).status_code == 403
    assert cliente.delete(ruta, headers=autor).status_code == 204
    assert cliente.get("/api/guias?origen=comunidad", headers=lector).json()["guias"] == []


def test_guia_requiere_cuidados_y_fuente_web(biblioteca):
    cliente, password = biblioteca
    autor = cabecera(cliente, password, 2)
    guia = {
        "tipo": "guia",
        "titulo": "Cómo cuido mi monstera",
        "planta": "Monstera",
        "contenido": "Usa un tutor para guiar el crecimiento de los tallos.",
        "luz": "Indirecta",
        "riego": "Cuando la tierra esté casi seca",
        "sustrato": "Mezcla con buen drenaje",
    }
    assert cliente.post("/api/guias", json={**guia, "riego": " "}, headers=autor).status_code == 422
    assert cliente.post("/api/guias", json={**guia, "fuente": "javascript:alert(1)"}, headers=autor).status_code == 422
    assert cliente.post("/api/guias", json={**guia, "fuente": "https://example.org/guia"}, headers=autor).status_code == 201
