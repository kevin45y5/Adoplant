import unittest

from pydantic import ValidationError

from app.main import app
from app.schemas import MensajeCrear


class ChatOpenApiTests(unittest.TestCase):
    def test_rutas_chat_registradas(self):
        paths = app.openapi()["paths"]
        assert "/api/chats" in paths
        assert "post" in paths["/api/chats"]
        assert "get" in paths["/api/chats"]
        assert "/api/chats/{id_chat}/mensajes" in paths

    def test_ruta_websocket_registrada(self):
        def rutas(router):
            for route in router.routes:
                yield route
                original = getattr(route, "original_router", None)
                if original is not None:
                    yield from rutas(original)

        assert any(
            type(route).__name__ == "APIWebSocketRoute"
            and str(getattr(route, "path", "")).endswith("/ws/chats")
            for route in rutas(app)
        )


class MensajeValidacionTests(unittest.TestCase):
    def test_rechaza_mensaje_vacio(self):
        for valor in ["", "   "]:
            with self.subTest(valor=valor), self.assertRaises(ValidationError):
                MensajeCrear(contenido=valor)

    def test_acepta_mensaje_con_texto(self):
        mensaje = MensajeCrear(contenido="  Hola  ")
        self.assertEqual(mensaje.contenido, "Hola")
