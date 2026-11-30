"""Handshake, autenticación y avisos del canal WebSocket del chat."""
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.database import get_db
from app.main import app
from app.security import crear_token_acceso
from app.services.chat_push import chat_push


class ResultadoFalso:
    def scalars(self):
        return self

    def all(self):
        return [8]

    def scalar_one_or_none(self):
        return 8


class BaseFalsa:
    def execute(self, _consulta):
        return ResultadoFalso()

    def get(self, _modelo, id_usuario):
        return SimpleNamespace(id_usuario=id_usuario, estado="ACTIVO")


def test_websocket_rechaza_token_invalido():
    with TestClient(app) as client:
        with client.websocket_connect("/api/ws/chats") as socket:
            socket.send_text("token-invalido")
            with pytest.raises(WebSocketDisconnect) as cerrado:
                socket.receive_text()
            assert cerrado.value.code == 1008


def test_websocket_autentica_y_entrega_avisos():
    app.dependency_overrides[get_db] = lambda: BaseFalsa()
    try:
        with TestClient(app) as client:
            with client.websocket_connect("/api/ws/chats") as socket:
                socket.send_text(crear_token_acceso(7))
                assert socket.receive_json() == {"type": "listo", "chats": [8]}
                chat_push.avisar(8, 11, 1)
                assert socket.receive_json() == {
                    "type": "mensaje", "id_chat": 8, "id_mensaje": 11, "id_usuario": 1,
                }
    finally:
        app.dependency_overrides.clear()
