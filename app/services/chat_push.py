"""Difusión en memoria de novedades de chat a los WebSocket conectados.

El bus vive en el proceso del servidor: funciona con una sola instancia de
uvicorn, que es como está publicado AdopPlant. Si se escala a varios procesos
haría falta un bus externo (Redis, NOTIFY de PostgreSQL, etc.). El cliente
siempre confirma el evento consultando la API, así que un evento perdido o
duplicado no rompe la conversación.
"""

import asyncio
from collections import defaultdict

from fastapi import WebSocket, WebSocketDisconnect


class ChatPush:
    def __init__(self):
        self._sockets: dict[int, set[WebSocket]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def conectar(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def suscribir(self, id_chat: int, socket: WebSocket) -> None:
        self._sockets[id_chat].add(socket)

    def desuscribir(self, socket: WebSocket, id_chat: int) -> None:
        sockets = self._sockets.get(id_chat)
        if sockets is not None:
            sockets.discard(socket)
            if not sockets:
                self._sockets.pop(id_chat, None)

    def avisar(self, id_chat: int, id_mensaje: int, id_usuario: int) -> None:
        """Avisa desde un endpoint síncrito, ejecutado en el pool de hilos."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        aviso = {
            "type": "mensaje",
            "id_chat": id_chat,
            "id_mensaje": id_mensaje,
            "id_usuario": id_usuario,
        }

        def programar():
            if not loop.is_closed():
                loop.create_task(self._difundir(id_chat, aviso))

        loop.call_soon_threadsafe(programar)

    async def _difundir(self, id_chat: int, aviso: dict) -> None:
        for socket in tuple(self._sockets.get(id_chat, ())):
            try:
                await socket.send_json(aviso)
            except (RuntimeError, OSError, WebSocketDisconnect):
                self.desuscribir(socket, id_chat)


chat_push = ChatPush()
