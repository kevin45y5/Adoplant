"""Canal de novedades de chat para la web.

La autenticación va en el primer mensaje (no en la URL) para no filtrar el JWT
en los registros del servidor. El cliente vuelve a consultar la API al recibir
un aviso, así que el WebSocket solo acelera la detección de mensajes nuevos.
"""

import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import usuario_por_token
from app.models import ChatParticipante
from app.services.chat_push import chat_push

router = APIRouter(tags=["Chat"])


async def _chats_del_usuario(db: Session, id_usuario: int) -> list[int]:
    return list(
        db.execute(
            select(ChatParticipante.id_chat).where(
                ChatParticipante.id_usuario == id_usuario
            )
        ).scalars().all()
    )


@router.websocket("/ws/chats")
async def novedades_chat(websocket: WebSocket, db: Session = Depends(get_db)):
    await websocket.accept()
    chat_push.conectar(asyncio.get_running_loop())
    suscritos: set[int] = set()
    try:
        try:
            token = await asyncio.wait_for(websocket.receive_text(), timeout=10)
        except TimeoutError:
            await websocket.close(code=1008)
            return

        try:
            usuario = usuario_por_token(token, db)
        except HTTPException:
            await websocket.close(code=1008)
            return

        for id_chat in await _chats_del_usuario(db, usuario.id_usuario):
            chat_push.suscribir(id_chat, websocket)
            suscritos.add(id_chat)
        await websocket.send_json({"type": "listo", "chats": sorted(suscritos)})

        while True:
            texto = await websocket.receive_text()
            if len(texto) > 256:
                continue
            try:
                datos = json.loads(texto)
            except ValueError:
                continue
            if not isinstance(datos, dict) or datos.get("type") != "suscribir":
                continue
            id_chat = datos.get("id_chat")
            if isinstance(id_chat, bool) or not isinstance(id_chat, int):
                continue
            pertenece = db.execute(
                select(ChatParticipante.id_chat).where(
                    ChatParticipante.id_chat == id_chat,
                    ChatParticipante.id_usuario == usuario.id_usuario,
                )
            ).scalar_one_or_none()
            if pertenece is not None and id_chat not in suscritos:
                chat_push.suscribir(id_chat, websocket)
                suscritos.add(id_chat)
                await websocket.send_json({"type": "suscrito", "id_chat": id_chat})
    except WebSocketDisconnect:
        pass
    except RuntimeError:
        pass
    finally:
        for id_chat in suscritos:
            chat_push.desuscribir(websocket, id_chat)
