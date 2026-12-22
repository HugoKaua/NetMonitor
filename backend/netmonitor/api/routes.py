import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, WebSocket
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import services
from ..config import get_settings
from ..db import get_db
from ..models import Device, Incident, Sample
from ..schemas import (
    DeviceIn,
    DeviceListItem,
    DeviceOut,
    Discovered,
    DiscoveryIn,
    History,
    IncidentOut,
    LoginIn,
)
from ..security import COOKIE, LoginLimiter, create_token, current_user, valid_credentials, websocket_user

public = APIRouter(prefix="/api")
private = APIRouter(prefix="/api", dependencies=[Depends(current_user)])
limiter = LoginLimiter()


def _device(db: Session, device_id: int) -> Device:
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(404, "Dispositivo não encontrado")
    return device


# ---- sessão


@public.get("/health")
def health():
    return {"status": "ok"}


@public.post("/login")
def login(body: LoginIn, request: Request, response: Response):
    settings = get_settings()
    ip = request.client.host if request.client else "?"
    limiter.check(ip)
    if not valid_credentials(body.username, body.password, settings):
        limiter.fail(ip)
        raise HTTPException(401, "Usuário ou senha incorretos")
    limiter.clear(ip)
    response.set_cookie(
        COOKIE,
        create_token(body.username, settings),
        max_age=settings.session_hours * 3600,
        httponly=True,
        samesite="strict",
        secure=settings.cookie_secure,
    )
    return {"username": body.username, "demo": settings.demo}


@public.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE)


@private.get("/me")
def me(user: str = Depends(current_user)):
    return {"username": user, "demo": get_settings().demo}


# ---- dispositivos


@private.get("/devices", response_model=list[DeviceListItem])
def list_devices(request: Request, db: Session = Depends(get_db)):
    return services.list_devices(db, request.app.state.monitor)


# As rotas que publicam eventos são async: a fila do WebSocket pertence ao laço de eventos.
@private.post("/devices", response_model=DeviceOut, status_code=201)
async def create_device(body: DeviceIn, request: Request, db: Session = Depends(get_db)):
    data = body.model_dump()
    data["snmp_community"] = data["snmp_community"] or None
    device = Device(**data)
    db.add(device)
    db.commit()
    request.app.state.hub.publish({"type": "devices_changed"})
    return services.device_out(device, request.app.state.monitor.state(device.id))


@private.put("/devices/{device_id}", response_model=DeviceOut)
async def update_device(device_id: int, body: DeviceIn, request: Request, db: Session = Depends(get_db)):
    device = _device(db, device_id)
    data = body.model_dump()
    if data["snmp_community"] is None:
        del data["snmp_community"]
    elif data["snmp_community"] == "":
        data["snmp_community"] = None
    for key, value in data.items():
        setattr(device, key, value)
    db.commit()
    monitor = request.app.state.monitor
    monitor.reset(device_id)
    request.app.state.hub.publish({"type": "devices_changed"})
    return services.device_out(device, monitor.state(device_id))


@private.delete("/devices/{device_id}", status_code=204)
async def delete_device(device_id: int, request: Request, db: Session = Depends(get_db)):
    _device(db, device_id)
    for table in (Sample, Incident):
        db.execute(delete(table).where(table.device_id == device_id))
    db.execute(delete(Device).where(Device.id == device_id))
    db.commit()
    request.app.state.monitor.forget(device_id)
    request.app.state.hub.publish({"type": "devices_changed"})


@private.post("/devices/{device_id}/check", response_model=DeviceOut)
async def check_now(device_id: int, request: Request, db: Session = Depends(get_db)):
    device = _device(db, device_id)
    if not device.enabled:
        raise HTTPException(409, "O monitoramento deste dispositivo está pausado")
    monitor = request.app.state.monitor
    await monitor.check(device)
    return services.device_out(device, monitor.state(device_id))


@private.get("/devices/{device_id}/history", response_model=History)
def device_history(
    device_id: int, range: Literal["1h", "24h", "7d", "30d"] = "24h", db: Session = Depends(get_db)
):
    _device(db, device_id)
    return services.history(db, device_id, range)


# ---- incidentes e descoberta


@private.get("/incidents", response_model=list[IncidentOut])
def list_incidents(device_id: int | None = None, limit: int = 100, db: Session = Depends(get_db)):
    query = select(Incident, Device.name).join(Device, Device.id == Incident.device_id)
    if device_id is not None:
        query = query.where(Incident.device_id == device_id)
    rows = db.execute(query.order_by(Incident.started_at.desc()).limit(max(1, min(limit, 500))))
    return [
        IncidentOut(
            id=i.id, device_id=i.device_id, device_name=name,
            started_at=i.started_at, ended_at=i.ended_at, cause=i.cause,
        )
        for i, name in rows
    ]  # fmt: skip


@private.post("/discovery", response_model=list[Discovered])
async def discovery(body: DiscoveryIn, request: Request, db: Session = Depends(get_db)):
    known = set(await asyncio.to_thread(lambda: db.scalars(select(Device.host)).all()))
    find = request.app.state.discover
    try:
        return await find(body.cidr, known)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@public.websocket("/ws")
async def live(ws: WebSocket):
    if websocket_user(ws) is None:
        await ws.close(code=4401)
        return
    await ws.accept()
    await ws.app.state.hub.serve(ws)
