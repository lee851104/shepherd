"""Local market dashboard server.  Run:  python server.py  then open http://127.0.0.1:8050"""
from __future__ import annotations

import os
import threading
import traceback
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

import data
import markets_ext
import company

app = FastAPI(title="Market Dashboard")
STATIC = Path(__file__).parent / "static"


def _wrap(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except HTTPException:
        raise
    except Exception as e:  # surface data errors to the UI instead of a bare 500
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=f"{type(e).__name__}: {e}")


@app.get("/api/status")
def status():
    return data.market_status()


@app.get("/api/markets")
def markets():
    return _wrap(data.markets)


@app.get("/api/rs")
def rs(num: str, den: str, period: str = "1Y"):
    return _wrap(data.relative_strength, num.strip(), den.strip(), period)


@app.get("/api/ticker")
def ticker(symbol: str, mas: str = "20,50,200", slope: int = 5, period: str = "5Y"):
    try:
        ma_list = sorted({int(x) for x in mas.split(",") if x.strip()})[:6]
    except ValueError:
        raise HTTPException(400, "MA periods must be comma-separated integers")
    if not ma_list or slope < 1:
        raise HTTPException(400, "Need at least one MA period and slope window >= 1")
    return _wrap(data.ticker_technicals, symbol.strip(), ma_list, slope, period)


@app.get("/api/fixed-income")
def fixed_income():
    return _wrap(data.fixed_income)


@app.get("/api/heatmap")
def heatmap(index: str = "spx"):
    return _wrap(markets_ext.heatmap, index)


@app.get("/api/rrg")
def rrg(level: str = "sector", weighting: str = "cap", lookback: str = "1M", min_names: int = 3):
    return _wrap(markets_ext.rrg, level, weighting, lookback, max(1, min_names))


@app.get("/api/quotes")
def quotes(symbols: str):
    return _wrap(markets_ext.quotes, symbols.split(","))


@app.get("/api/macro")
def macro():
    return _wrap(markets_ext.macro)


@app.get("/api/company/{kind}")
def company_api(kind: str, t: str, freq: str = "annual", peers: str = ""):
    t = t.strip().upper()
    if not t or len(t) > 12:
        raise HTTPException(400, "Bad ticker")
    fns = {
        "overview": lambda: company.overview(t),
        "financials": lambda: company.financials(t, freq),
        "dividends": lambda: company.dividends(t),
        "filings": lambda: company.filings(t),
        "dcf": lambda: company.dcf_inputs(t),
        "peers": lambda: company.peers(t, [p for p in peers.split(",") if p.strip()] or None),
    }
    if kind not in fns:
        raise HTTPException(404, "Unknown company endpoint")
    return _wrap(fns[kind])


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")


app.mount("/static", StaticFiles(directory=STATIC), name="static")


def _warm():
    """Pre-load the heavy universe download so the first page view is quick."""
    try:
        data.universe()
        print("[warm] universe ready")
    except Exception:
        traceback.print_exc()


if __name__ == "__main__":
    threading.Thread(target=_warm, daemon=True).start()
    # local default 127.0.0.1:8050; the Docker image (Hugging Face Space) sets HOST=0.0.0.0 PORT=7860
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8050")))
