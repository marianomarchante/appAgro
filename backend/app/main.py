from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.core.config import get_settings
from app.db.session import SessionLocal
from app.services.seed import seed_demo_data

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("agrocopiloto")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Asegurar carpeta de archivos subidos y cargar demo inicial si procede
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    if settings.auto_seed_demo:
        db = SessionLocal()
        try:
            seeded = seed_demo_data(db, force=False)
            if seeded:
                logger.info("Datos iniciales de demostración cargados correctamente.")
        except Exception as exc:
            logger.warning("No se pudieron cargar los datos de ejemplo al inicio: %s", exc)
        finally:
            db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Asesor económico agrícola inteligente con motor financiero determinista e IA multimodal.",
    lifespan=lifespan,
)

# CORS preparado para dominio detrás de Cloudflare y desarrollo local
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def cloudflare_proxy_security_headers(request: Request, call_next) -> Response:
    """
    Asegura compatibilidad con Cloudflare Tunnel / Proxy inverso (X-Forwarded-Proto,
    X-Forwarded-For, CF-Connecting-IP) y añade cabeceras básicas de seguridad.
    """
    forwarded_proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    client_ip = (
        request.headers.get("cf-connecting-ip")
        or request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        or (request.client.host if request.client else "unknown")
    )
    request.state.real_client_ip = client_ip
    request.state.forwarded_proto = forwarded_proto

    response: Response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(router)
