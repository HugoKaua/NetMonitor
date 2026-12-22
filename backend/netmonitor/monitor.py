"""Agenda as verificações, grava amostras e incidentes e avisa os painéis."""
import asyncio
import logging
import time

import httpx
from sqlalchemy import delete, select

from .config import Settings
from .db import SessionLocal
from .hub import Hub
from .models import Device, Incident, Sample
from .probes import Result
from .state import RECENT_SIZE, LiveState, Transition

log = logging.getLogger("netmonitor")


class Monitor:
    def __init__(self, settings: Settings, prober, hub: Hub) -> None:
        self.settings, self.prober, self.hub = settings, prober, hub
        self.live: dict[int, LiveState] = {}
        self._due: dict[int, float] = {}
        self._locks: dict[int, asyncio.Lock] = {}  # uma verificação por vez em cada dispositivo
        self._tasks: set[asyncio.Task] = set()
        self._slots = asyncio.Semaphore(settings.max_parallel_checks)

    # ---- ciclo de vida

    async def start(self) -> None:
        await asyncio.to_thread(self._restore)
        self._spawn(self._loop())
        self._spawn(self._purge_loop())

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)

    def _spawn(self, coro) -> None:
        task = asyncio.create_task(coro)
        self._tasks.add(task)  # sem referência, o asyncio pode descartar a tarefa no meio
        task.add_done_callback(self._tasks.discard)

    def _restore(self) -> None:
        """Retoma quedas em aberto, para um reinício não duplicar incidentes."""
        with SessionLocal() as db:
            for device in db.scalars(select(Device)):
                state = self.state(device.id)
                rows = db.execute(
                    select(Sample.ts, Sample.ok, Sample.latency_ms)
                    .where(Sample.device_id == device.id)
                    .order_by(Sample.ts.desc())
                    .limit(RECENT_SIZE)
                ).all()
                state.recent.extend(r.latency_ms if r.ok else None for r in reversed(rows))
                open_incident = db.scalar(
                    select(Incident).where(Incident.device_id == device.id, Incident.ended_at.is_(None))
                )
                if open_incident:
                    state.status, state.since = "down", open_incident.started_at
                    state.error, state.last_check = open_incident.cause, rows[0].ts if rows else None

    def state(self, device_id: int) -> LiveState:
        return self.live.setdefault(device_id, LiveState(self.settings.failures_to_down))

    def forget(self, device_id: int) -> None:
        self.live.pop(device_id, None)
        self._due.pop(device_id, None)
        self._locks.pop(device_id, None)

    def _lock(self, device_id: int) -> asyncio.Lock:
        return self._locks.setdefault(device_id, asyncio.Lock())

    def reset(self, device_id: int) -> None:
        """Verifica o quanto antes, por exemplo depois de editar o endereço."""
        self._due.pop(device_id, None)

    # ---- agenda

    async def _loop(self) -> None:
        while True:
            try:
                now = time.monotonic()
                for device in await asyncio.to_thread(self._enabled_devices):
                    if self._lock(device.id).locked() or self._due.get(device.id, 0) > now:
                        continue
                    self._due[device.id] = now + device.interval_s
                    self._spawn(self.check(device))
            except Exception:
                log.exception("Falha ao agendar verificações")
            await asyncio.sleep(1)

    @staticmethod
    def _enabled_devices() -> list[Device]:
        with SessionLocal() as db:
            return list(db.scalars(select(Device).where(Device.enabled)))

    async def check(self, device: Device) -> None:
        """Verifica agora. Se já houver uma verificação em curso, espera ela terminar e faz outra."""
        async with self._lock(device.id):
            async with self._slots:
                try:
                    result = await self.prober.check(device)
                except Exception:
                    log.exception("Erro ao verificar %s", device.name)
                    result = Result(False, error="Erro interno na verificação")
            await self._record(device, result)

    # ---- resultado

    async def _record(self, device: Device, result: Result) -> None:
        now = int(time.time())
        state = self.state(device.id)
        transition = state.apply(result, now, device.latency_warn_ms)
        incident = await asyncio.to_thread(self._save, device.id, state, result, transition, now)
        if incident is False:  # removido enquanto a verificação rodava
            self.forget(device.id)
            return

        from .services import device_out  # evita import circular

        self.hub.publish({"type": "device", "device": device_out(device, state).model_dump()})
        if incident:
            payload = {
                "id": incident.id,
                "device_id": device.id,
                "device_name": device.name,
                "started_at": incident.started_at,
                "ended_at": incident.ended_at,
                "cause": incident.cause,
            }
            self.hub.publish({"type": "incident", "incident": payload})
            if self.settings.webhook_url:
                self._spawn(self._notify(device, incident))

    @staticmethod
    def _save(device_id: int, state: LiveState, result: Result, transition, now: int) -> Incident | None | bool:
        with SessionLocal.begin() as db:
            if db.get(Device, device_id) is None:
                return False
            db.add(
                Sample(
                    device_id=device_id,
                    ts=now,
                    ok=result.ok,
                    latency_ms=result.latency_ms if result.ok else None,
                    in_bps=state.in_bps,
                    out_bps=state.out_bps,
                )
            )
            incident = None
            if transition is Transition.WENT_DOWN:
                incident = Incident(device_id=device_id, started_at=state.since, cause=result.error)
                db.add(incident)
                db.flush()
            elif transition is Transition.RECOVERED:
                incident = db.scalar(
                    select(Incident).where(Incident.device_id == device_id, Incident.ended_at.is_(None))
                )
                if incident:
                    incident.ended_at = now
            return incident

    async def _notify(self, device: Device, incident: Incident) -> None:
        if incident.ended_at is None:
            event, text = "down", f"🔴 {device.name} ({device.host}) caiu: {incident.cause}"
        else:
            minutes = max(1, round((incident.ended_at - incident.started_at) / 60))
            event, text = "up", f"🟢 {device.name} ({device.host}) voltou depois de {minutes} min"
        body = {"content": text, "event": event, "device": device.name, "host": device.host}
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                (await client.post(self.settings.webhook_url, json=body)).raise_for_status()
        except httpx.HTTPError as exc:
            log.warning("Aviso não entregue (%s)", type(exc).__name__)  # não registra a URL, que é secreta

    async def _purge_loop(self) -> None:
        while True:
            limit = int(time.time()) - self.settings.retention_days * 86400
            try:
                await asyncio.to_thread(self._purge, limit)
            except Exception:
                log.exception("Falha ao limpar histórico")
            await asyncio.sleep(3600)

    @staticmethod
    def _purge(limit: int) -> None:
        with SessionLocal.begin() as db:
            db.execute(delete(Sample).where(Sample.ts < limit))
