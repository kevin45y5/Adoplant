from contextlib import contextmanager

from app.database import get_db
from app.main import app
from test_admin_usuarios import admin_api, cabecera


def test_permisos_por_funcion_y_cambios_auditados(admin_api):
    client, password = admin_api
    admin = cabecera(client, password)
    moderador = cabecera(client, password, 2)
    analista = cabecera(client, password, 3)
    for id_usuario, rol in [(2, "MODERADOR"), (3, "ANALISTA")]:
        respuesta = client.patch(f"/api/admin/equipo/{id_usuario}", headers=admin, json={"rol": rol})
        assert respuesta.status_code == 200
        assert respuesta.json()["rol"] == rol
    assert client.get("/api/admin/me", headers=moderador).json()["rol"] == "MODERADOR"
    assert client.get("/api/admin/me", headers=analista).json()["administrador"] is False
    assert client.get("/api/admin/usuarios", headers=moderador).status_code == 403
    assert client.get("/api/admin/reportes/pendientes", headers=analista).status_code == 403
    assert client.get("/api/admin/metricas/resumen", headers=moderador).status_code == 403
    assert client.get("/api/admin/metricas/reportes", headers=analista).status_code == 403
    assert client.patch("/api/admin/equipo/2", headers=analista, json={"rol": "ADMINISTRADOR"}).status_code == 403
    assert client.patch("/api/admin/equipo/1", headers=admin, json={"rol": "SIN_ACCESO"}).status_code == 409
    equipo = client.get("/api/admin/equipo", headers=admin).json()
    assert [fila["rol"] for fila in equipo["filas"]] == ["ADMINISTRADOR", "MODERADOR", "ANALISTA"]
    assert client.patch("/api/admin/equipo/2", headers=admin, json={"rol": "SIN_ACCESO"}).status_code == 200
    assert client.get("/api/admin/me", headers=moderador).status_code == 403
    assert client.get("/api/admin/historial", headers=analista).status_code == 403
    evento = client.get("/api/admin/historial?limit=1", headers=admin).json()
    assert evento["hay_mas"] is True
    assert evento["filas"][0]["detalle"] == "MODERADOR → SIN_ACCESO"


def test_bandeja_de_reportes_y_auditoria_tienen_el_mismo_estado(admin_api):
    client, password = admin_api
    admin = cabecera(client, password)
    moderador = cabecera(client, password, 2)
    assert client.patch("/api/admin/equipo/2", headers=admin, json={"rol": "MODERADOR"}).status_code == 200
    with contextmanager(app.dependency_overrides[get_db])() as db:
        db.connection().exec_driver_sql(
            "CREATE TABLE reporte (id_reporte INTEGER PRIMARY KEY, motivo TEXT, estado TEXT, "
            "fecha_creacion DATETIME, id_reportante INTEGER, id_reportado INTEGER, id_administrador INTEGER)"
        )
        db.connection().exec_driver_sql(
            "INSERT INTO reporte VALUES (1,'Aviso reciente','EN_REVISION','2026-12-02 10:00:00',1,3,NULL),"
            "(2,'Aviso antiguo','EN_REVISION','2026-12-01 10:00:00',1,3,NULL)"
        )
        db.commit()

    bandeja = client.get("/api/admin/reportes/pendientes?limit=1", headers=moderador).json()
    assert bandeja["total"] == 2
    assert bandeja["filas"][0]["id_reporte"] == 2
    for _ in range(2):
        assert client.patch("/api/admin/reportes/2", headers=moderador, json={"estado": "RESUELTO"}).status_code == 200
    assert client.get("/api/admin/reportes/pendientes", headers=moderador).json()["total"] == 1
    eventos = client.get("/api/admin/historial", headers=admin).json()["filas"]
    assert [evento["accion"] for evento in eventos] == ["Resolvió reporte", "Cambió permisos"]
    assert eventos[0]["id_actor"] == 2
