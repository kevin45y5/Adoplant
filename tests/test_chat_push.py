"""El bus de avisos solo entrega a los suscritos al chat correcto."""
import asyncio
import unittest

from app.services.chat_push import ChatPush


class SocketFalso:
    def __init__(self, falla=False):
        self.mensajes = []
        self.falla = falla

    async def send_json(self, dato):
        if self.falla:
            raise RuntimeError("socket cerrado")
        self.mensajes.append(dato)


class ChatPushTests(unittest.TestCase):
    def test_aviso_llega_solo_a_los_suscritos_del_chat(self):
        manager = ChatPush()
        donante = SocketFalso()
        otro = SocketFalso()

        async def escenario():
            manager.conectar(asyncio.get_running_loop())
            manager.suscribir(8, donante)
            manager.suscribir(9, otro)
            manager.avisar(8, 12, 3)
            await asyncio.sleep(0)
            await asyncio.sleep(0)

        asyncio.run(escenario())
        self.assertEqual(
            donante.mensajes,
            [{"type": "mensaje", "id_chat": 8, "id_mensaje": 12, "id_usuario": 3}],
        )
        self.assertEqual(otro.mensajes, [])

    def test_desuscribir_y_socket_cerrado_no_rompen_el_bus(self):
        manager = ChatPush()
        cerrado = SocketFalso(falla=True)
        activo = SocketFalso()

        async def escenario():
            manager.conectar(asyncio.get_running_loop())
            manager.suscribir(8, cerrado)
            manager.suscribir(8, activo)
            manager.avisar(8, 1, 3)
            await asyncio.sleep(0)
            await asyncio.sleep(0)
            manager.avisar(8, 2, 3)
            await asyncio.sleep(0)
            await asyncio.sleep(0)

        asyncio.run(escenario())
        self.assertEqual([m["id_mensaje"] for m in activo.mensajes], [1, 2])
        self.assertEqual(cerrado.mensajes, [])
