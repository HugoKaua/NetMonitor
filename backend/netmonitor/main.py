import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .api.routes import private, public
from .config import get_settings
from .db import init_db
from .hub import Hub
from .monitor import Monitor
from .probes import Prober
from .services import discover


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    init_db(settings.database_url)
    if settings.demo:
        from .demo import SimulatedProber, seed_demo, simulated_discover

        seed_demo()
        prober, app.state.discover = SimulatedProber(), simulated_discover
    else:
        prober, app.state.discover = Prober(), discover
    app.state.hub = Hub()
    app.state.monitor = Monitor(settings, prober, app.state.hub)
    await app.state.monitor.start()
    yield
    await app.state.monitor.stop()
    prober.close()


def create_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    app = FastAPI(title="NetMonitor", version="1.0.0", lifespan=lifespan)
    app.include_router(public)
    app.include_router(private)
    static = get_settings().static_dir
    if static and Path(static).is_dir():
        app.mount("/", StaticFiles(directory=static, html=True), name="painel")
    return app


app = create_app()
