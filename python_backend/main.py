from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from surveillance_engine import PipelineOutput, process_nse_csv_files

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "investigations.db"

app = FastAPI(title="MarketWatch AI API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_STATE: Optional[PipelineOutput] = None


def _init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS investigations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                observation_id TEXT NOT NULL,
                symbol TEXT NOT NULL,
                observation_date TEXT NOT NULL,
                alert_tier TEXT NOT NULL,
                ml_output TEXT NOT NULL,
                close_price REAL NOT NULL,
                daily_return REAL,
                status TEXT NOT NULL DEFAULT 'Open',
                analyst_notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )


@app.on_event("startup")
def on_startup() -> None:
    global _STATE
    _init_db()
    csvs = sorted(UPLOAD_DIR.glob("*.csv")) if UPLOAD_DIR.exists() else []
    if not csvs and DATA_DIR.exists():
        csvs = sorted(DATA_DIR.glob("*.csv"))
    if csvs:
        _STATE = process_nse_csv_files(csvs)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "datasetLoaded": _STATE is not None,
        "observationsCount": len(_STATE.df) if _STATE else 0,
    }


@app.post("/api/dataset/upload")
async def upload_csv(files: list[UploadFile] = File(...)) -> dict:
    global _STATE
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    for f in files:
        safe_name = Path(f.filename or "dataset.csv").name
        dest = (UPLOAD_DIR / safe_name).resolve()
        if not str(dest).startswith(str(UPLOAD_DIR.resolve())):
            raise HTTPException(status_code=400, detail="Invalid filename.")
        dest.write_bytes(await f.read())
        saved.append(dest)
    _STATE = process_nse_csv_files(saved)
    return {"loaded": True, "validation": _STATE.validation, "mlStats": _STATE.ml_stats}


class InvestigationCreate(BaseModel):
    observationId: str
    status: str = "Open"
    analystNotes: str = ""


@app.get("/api/investigations")
def get_investigations() -> dict:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM investigations ORDER BY updated_at DESC").fetchall()
        return {"items": [dict(r) for r in rows]}
