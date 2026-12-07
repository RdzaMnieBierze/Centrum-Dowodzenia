from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.config import settings
from app.db.database import Database
from app.db.schema import DatabaseInitializer


BASE_DIR = Path(__file__).parent

if settings.storage_backend == "sqlite":
    DatabaseInitializer(Database()).run()

app = FastAPI(title="Centrum Dowodzenia")
cors_origins = settings.cors_origins or ("http://localhost:5173",)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(cors_origins),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(router)

FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:
    @app.get("/", response_class=HTMLResponse)
    def home():
        return (BASE_DIR / "web" / "index.html").read_text(encoding="utf-8")
