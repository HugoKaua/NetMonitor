"""Login do administrador e sessão em cookie HttpOnly assinado (JWT)."""
import hmac
import time
from collections import defaultdict

import jwt
from fastapi import HTTPException, Request, WebSocket

from .config import Settings, get_settings

COOKIE = "netmonitor_session"
MAX_FAILURES = 5
WINDOW_S = 300


class LoginLimiter:
    """Trava o endereço depois de 5 senhas erradas em 5 minutos."""

    def __init__(self) -> None:
        self._failures: dict[str, list[float]] = defaultdict(list)

    def check(self, ip: str) -> None:
        recent = [t for t in self._failures.get(ip, []) if t > time.monotonic() - WINDOW_S]
        if recent:
            self._failures[ip] = recent
        else:
            self._failures.pop(ip, None)
        if len(recent) >= MAX_FAILURES:
            raise HTTPException(429, "Muitas tentativas. Espere 5 minutos.")

    def fail(self, ip: str) -> None:
        self._failures[ip].append(time.monotonic())

    def clear(self, ip: str) -> None:
        self._failures.pop(ip, None)


def valid_credentials(username: str, password: str, settings: Settings) -> bool:
    # compare_digest leva o mesmo tempo acertando ou errando; & avalia os dois lados.
    user_ok = hmac.compare_digest(username.encode(), settings.admin_user.encode())
    return user_ok & hmac.compare_digest(password.encode(), settings.admin_password.encode())


def create_token(username: str, settings: Settings) -> str:
    expires = int(time.time()) + settings.session_hours * 3600
    return jwt.encode({"sub": username, "exp": expires}, settings.secret_key, algorithm="HS256")


def read_token(token: str | None, settings: Settings) -> str | None:
    if not token:
        return None
    try:
        return jwt.decode(token, settings.secret_key, algorithms=["HS256"])["sub"]
    except (jwt.InvalidTokenError, KeyError):
        return None


def current_user(request: Request) -> str:
    user = read_token(request.cookies.get(COOKIE), get_settings())
    if user is None:
        raise HTTPException(401, "Entre para continuar")
    return user


def websocket_user(ws: WebSocket) -> str | None:
    """Navegadores não aplicam CORS a WebSocket, então a origem é conferida aqui."""
    origin = ws.headers.get("origin")
    if origin and origin.split("://", 1)[-1] != ws.headers.get("host"):
        return None
    return read_token(ws.cookies.get(COOKIE), get_settings())
