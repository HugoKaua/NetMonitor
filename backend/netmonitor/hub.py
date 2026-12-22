"""Distribui eventos para os painéis conectados por WebSocket."""
import asyncio
import contextlib

from fastapi import WebSocket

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
            while True:
                await ws.send_json(await queue.get())

        async def receive() -> None:  # termina quando o navegador fecha a conexão
            async for _ in ws.iter_text():
                pass

        tasks = [asyncio.create_task(send()), asyncio.create_task(receive())]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            self._queues.discard(queue)
            for task in tasks:
                task.cancel()
            with contextlib.suppress(Exception):
                await asyncio.gather(*tasks, return_exceptions=True)
