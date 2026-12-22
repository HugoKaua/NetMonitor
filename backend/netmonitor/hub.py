"""Distribui eventos para os painéis conectados por WebSocket."""
import asyncio
import contextlib

from fastapi import WebSocket, WebSocketDisconnect

QUEUE_SIZE = 200


class Hub:
    def __init__(self) -> None:
        self._queues: set[asyncio.Queue] = set()

    def publish(self, message: dict) -> None:
        for queue in list(self._queues):
            if queue.full():
                # Painel lento perde o evento mais antigo; nunca atrasa a coleta nem os outros.
                queue.get_nowait()
            queue.put_nowait(message)

    async def serve(self, ws: WebSocket) -> None:
        queue: asyncio.Queue = asyncio.Queue(QUEUE_SIZE)
        self._queues.add(queue)

        async def send() -> None:
            # Conexão fechada no meio do envio: quem percebe e encerra é o laço de leitura abaixo.
            with contextlib.suppress(WebSocketDisconnect, RuntimeError):
                while True:
                    await ws.send_json(await queue.get())

        sender = asyncio.create_task(send())
        try:
            async for _ in ws.iter_text():  # termina quando o navegador fecha a conexão
                pass
        finally:
            self._queues.discard(queue)
            sender.cancel()
