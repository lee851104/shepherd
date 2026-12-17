"""Build a static copy of the dashboard for GitHub Pages.

Every API response the front end needs is written as a JSON file under <out>/data/, and the
front end (static/static-api.js) reads those files instead of calling the Python server.

    python build_static.py                 # market data (+ company data if older than --company-max-age)
    python build_static.py --company force # also rebuild every company page
    python build_static.py --company skip  # market data only
    python build_static.py --limit 20      # quick test: only the first 20 company tickers

Company data is kept in ./company_data between runs (the workflow caches that folder) because
rebuilding ~520 companies takes several minutes and fundamentals change only once a quarter.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import yfinance as yf

import company
import data
import markets_ext

ROOT = Path(__file__).parent
COMPANY_DIR = ROOT / "company_data"

# ETFs used by the Technicals presets, the Rebalancing example and common look-ups
EXTRA_SYMBOLS = ["SPY", "QQQ", "IWM", "DIA", "VOO", "VTI", "RSP", "SMH", "SOXX", "XSD", "SPHB", "SPLV", "HYG", "LQD", "IEF",
                 "TLT", "SHY", "AGG", "BND", "GLD", "SLV", "USO", "UUP", "EEM", "EFA", "VEA", "VWO", "FXI", "EWJ", "EWT", "INDA",
                 "ARKK", "IBB", "XBI", "KRE", "KBE", "ITB", "XHB", "JETS", "TAN", "URA", "COPX", "GDX", "MAGS", "SCHD", "VIG",
                 "XLK", "XLF", "XLV", "XLY", "XLP", "XLE", "XLI", "XLB", "XLU", "XLRE", "XLC", "^GSPC", "^NDX", "^VIX"]


def fname(sym: str) -> str:
    """Symbol → safe file name (must match static-api.js)."""
    return sym.upper().replace("^", "_")


def clean(o):
    """NaN/inf → None so the output is strict JSON."""
    if isinstance(o, float):
        return None if (math.isnan(o) or math.isinf(o)) else o
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if isinstance(o, (np.floating,)):
        return clean(float(o))
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    return o


def write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean(obj), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def step(name, fn, *a, **k):
    t = time.time()
    try:
        out = fn(*a, **k)
        print(f"  ✓ {name} ({time.time() - t:.1f}s)", flush=True)
        return out
    except Exception:
        print(f"  ✗ {name} FAILED", flush=True)
        traceback.print_exc()
        return None


# ---------------------------------------------------------------- market pages
def build_market(out: Path) -> list[str]:
    d = out / "data"
    print("market pages", flush=True)
    for name, fn in [("markets", data.markets), ("fixed-income", data.fixed_income), ("macro", markets_ext.macro)]:
        r = step(name, fn)
        if r is not None:
            write(d / f"{name}.json", r)
    for idx in ("spx", "ndx"):
        r = step(f"heatmap {idx}", markets_ext.heatmap, idx)
        if r is not None:
            write(d / f"heatmap-{idx}.json", r)
    for level in ("sector", "sub"):
        for w in ("cap", "equal"):
            for lb in ("1M", "3M", "6M", "12M"):
                r = step(f"rrg {level}/{w}/{lb}", markets_ext.rrg, level, w, lb, 1)   # min_names filtered in the browser
                if r is not None:
                    write(d / "rrg" / f"{level}-{w}-{lb}.json", r)

    # price history for Technicals (relative strength + single ticker) and latest prices for Rebalancing
    syms = sorted(set(data.constituents()["symbol"]) | set(EXTRA_SYMBOLS))
    print(f"price history for {len(syms)} symbols", flush=True)
    t = time.time()
    raw = yf.download(syms, period="10y", interval="1d", auto_adjust=True, progress=False, threads=True, group_by="column")
    raw.index = pd.to_datetime(raw.index).tz_localize(None)
    print(f"  downloaded in {time.time() - t:.0f}s", flush=True)
    quotes, have = {}, []
    for s in syms:
        try:
            df = pd.DataFrame({k: raw[k][s] for k in ("Open", "High", "Low", "Close", "Volume")}).dropna(subset=["Close"])
        except KeyError:
            continue
        if len(df) < 30:
            continue
        last = float(df["Close"].iloc[-1])
        dp = 2 if last >= 10 else 3 if last >= 1 else 5     # enough precision for charts, much smaller files
        r = lambda col: [round(float(x), dp) if pd.notna(x) else None for x in df[col]]
        write(d / "hist" / f"{fname(s)}.json", {
            "symbol": s, "d": [i.strftime("%Y-%m-%d") for i in df.index],
            "o": r("Open"), "h": r("High"), "l": r("Low"), "c": r("Close"),
            "v": [int(x) if pd.notna(x) else 0 for x in df["Volume"]],
        })
        quotes[s] = round(float(df["Close"].iloc[-1]), 4)
        have.append(s)
    write(d / "quotes.json", quotes)
    write(d / "symbols.json", have)
    print(f"  wrote {len(have)} histories", flush=True)
    return have


# ---------------------------------------------------------------- company pages
def build_company(tickers: list[str], dest: Path) -> None:
    print(f"company pages for {len(tickers)} tickers", flush=True)
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    data.fixed_income()          # warm the 10Y yield used by every DCF
    cons = data.constituents().set_index("symbol")
    ok, infos = [], {}

    def one(t):
        base = dest / fname(t)
        try:
            company.cik_of(t)
        except Exception:
            return t, False, None                      # not an SEC filer (e.g. foreign ADR)
        got = 0
        for name, fn in [("overview", lambda: company.overview(t)), ("financials-annual", lambda: company.financials(t, "annual")),
                         ("financials-quarterly", lambda: company.financials(t, "quarterly")), ("dividends", lambda: company.dividends(t)),
                         ("filings", lambda: company.filings(t)), ("dcf", lambda: company.dcf_inputs(t))]:
            try:
                r = fn()
                if name == "filings":
                    r["filings"] = r["filings"][:250]
                write(base / f"{name}.json", r)
                got += 1
            except Exception as e:
                print(f"    {t} {name}: {type(e).__name__}: {str(e)[:120]}", flush=True)
        info = company.market(t)["info"] if got else None
        # free memory/disk: SEC company-facts files are large and not needed again this run
        try:
            cik = company.cik_of(t)[0]
            for k in [("facts", cik), ("stmt", t.upper()), ("mk", t.upper())]:
                company._mem.pop(k, None)
            (data.CACHE / f"sec_facts_{cik}.json").unlink(missing_ok=True)
        except Exception:
            pass
        return t, got > 0, info

    t0 = time.time()
    with ThreadPoolExecutor(4) as ex:         # SEC allows 10 req/s; Yahoo dislikes bursts
        for i, (t, good, info) in enumerate(ex.map(one, tickers), 1):
            if good:
                ok.append(t)
                infos[t] = info or {}
            if i % 50 == 0:
                print(f"  {i}/{len(tickers)} done, {len(ok)} ok, {time.time() - t0:.0f}s", flush=True)

    # peer table for the Rel Value page (assembled in the browser)
    rows = []
    for t in sorted(infos):
        i = infos[t]
        g = lambda k, m=1: (i.get(k) * m) if isinstance(i.get(k), (int, float)) else None
        rows.append({"symbol": t, "name": i.get("shortName") or (cons.loc[t, "name"] if t in cons.index else t),
                     "sector": cons.loc[t, "sector"] if t in cons.index else None, "sub": cons.loc[t, "sub"] if t in cons.index else None,
                     "industry": i.get("industry"),
                     "mcap": g("marketCap"), "price": g("currentPrice") or g("regularMarketPrice"),
                     "pe": g("trailingPE"), "fpe": g("forwardPE"), "peg": g("trailingPegRatio"), "ps": g("priceToSalesTrailing12Months"),
                     "pb": g("priceToBook"), "ev_ebitda": g("enterpriseToEbitda"), "ev_rev": g("enterpriseToRevenue"),
                     "gross_m": g("grossMargins", 100), "op_m": g("operatingMargins", 100), "net_m": g("profitMargins", 100),
                     "rev_g": g("revenueGrowth", 100), "roe": g("returnOnEquity", 100), "div_y": g("dividendYield"),
                     "y1": g("52WeekChange", 100), "beta": g("beta")})
    write(dest / "peers.json", rows)
    write(dest / "index.json", {"tickers": ok, "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    print(f"  company data: {len(ok)}/{len(tickers)} tickers in {time.time() - t0:.0f}s", flush=True)


def company_age_hours() -> float:
    f = COMPANY_DIR / "index.json"
    if not f.exists():
        return 1e9
    built = datetime.fromisoformat(json.loads(f.read_text(encoding="utf-8"))["built_at"])
    return (datetime.now(timezone.utc) - built).total_seconds() / 3600


# ---------------------------------------------------------------- site
def build_site(out: Path, base: str) -> None:
    if out.exists():
        for p in out.iterdir():
            if p.name != "data":
                shutil.rmtree(p) if p.is_dir() else p.unlink()
    out.mkdir(exist_ok=True)
    shutil.copytree(ROOT / "static", out / "static", dirs_exist_ok=True)
    html = (ROOT / "static" / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/static/', 'href="static/').replace('src="/static/', 'src="static/')
    html = html.replace('<script src="static/app.js"></script>',
                        '<script>window.MM_STATIC = true;</script>\n<script src="static/app.js"></script>\n<script src="static/static-api.js"></script>')
    (out / "index.html").write_text(html, encoding="utf-8")
    (out / ".nojekyll").write_text("", encoding="utf-8")
    (out / "404.html").write_text(html, encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="dist")
    ap.add_argument("--company", choices=["auto", "force", "skip"], default="auto")
    ap.add_argument("--company-max-age", type=float, default=20, help="hours before company data is rebuilt (auto mode)")
    ap.add_argument("--limit", type=int, default=0)
    a = ap.parse_args()
    out = ROOT / a.out
    t0 = time.time()

    build_site(out, "")
    if (out / "data").exists():
        shutil.rmtree(out / "data")
    build_market(out)

    age = company_age_hours()
    if a.company == "force" or (a.company == "auto" and age > a.company_max_age):
        tickers = data.constituents()["symbol"].tolist()
        if a.limit:
            tickers = tickers[: a.limit]
        build_company(tickers, COMPANY_DIR)
    else:
        print(f"company data kept ({age:.1f}h old)" if age < 1e8 else "no company data", flush=True)
    if (COMPANY_DIR / "index.json").exists():
        shutil.copytree(COMPANY_DIR, out / "data" / "company", dirs_exist_ok=True)

    ms = data.market_status()
    write(out / "data" / "status.json", {"built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "ny_time": ms["ny_time"]})
    print(f"done in {time.time() - t0:.0f}s → {out}", flush=True)
    return 0 if (out / "data" / "markets.json").exists() else 1


if __name__ == "__main__":
    sys.exit(main())
