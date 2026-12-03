from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router
from app.db.database import Database
from app.db.schema import DatabaseInitializer


BASE_DIR = Path(__file__).parent

DatabaseInitializer(Database()).run()

app = FastAPI(title="Centrum Dowodzenia")
app.include_router(router)

FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
else:
    @app.get("/", response_class=HTMLResponse)
    def home():
        return (BASE_DIR / "web" / "index.html").read_text(encoding="utf-8")
