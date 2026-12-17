"""Heat map, sector rotation (RRG), macro dashboard and quotes."""
from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd
import requests
import yfinance as yf

import data
from data import CACHE, BROWSER_UA, NY, _fresh, _num, series_points

# ---------------------------------------------------------------- market caps
_screen_mem: dict = {}


def screener() -> pd.DataFrame:
    """All US listed stocks from Nasdaq's screener: symbol -> marketCap, industry. Cached 1 day."""
    path = CACHE / "screener.parquet"
    if _screen_mem.get("ts", 0) > time.time() - 3600:
        return _screen_mem["df"]
    if _fresh(path, 86400):
        df = pd.read_parquet(path)
    else:
        try:
            rows = requests.get("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true",
                                headers=BROWSER_UA, timeout=60).json()["data"]["rows"]
            df = pd.DataFrame(rows)
            df["symbol"] = df["symbol"].str.strip().str.replace("/", "-", regex=False).str.replace("^", "-P", regex=False)
            df["cap"] = pd.to_numeric(df["marketCap"], errors="coerce")
            df = df[["symbol", "cap", "industry", "sector"]].drop_duplicates("symbol").set_index("symbol")
            df.to_parquet(path)
        except Exception:
            # Nasdaq unreachable (often blocks cloud runners): stale cache, else the snapshot in seed/
            import traceback
            traceback.print_exc()
            seed = Path(__file__).parent / "seed" / "screener.parquet"
            df = pd.read_parquet(path if path.exists() else seed)
    _screen_mem.update(df=df, ts=time.time())
    return df


def _caps(symbols, close: pd.DataFrame) -> pd.Series:
    """Market cap per symbol; Nasdaq screener first, falls back to median so nothing vanishes."""
    sc = screener()["cap"]
    caps = pd.Series({s: sc.get(s, np.nan) for s in symbols}, dtype=float)
    return caps.fillna(caps.median())


PERIODS = {"1D": 1, "1W": 5, "1M": 21, "3M": 63, "1Y": 252}


def _period_returns(c: pd.DataFrame) -> dict:
    out = {}
    for k, n in PERIODS.items():
        out[k] = (c.iloc[-1] / c.iloc[-1 - n] - 1) * 100 if len(c) > n else pd.Series(np.nan, index=c.columns)
    prev = c[c.index.year < c.index[-1].year]
    out["YTD"] = (c.iloc[-1] / prev.iloc[-1] - 1) * 100 if len(prev) else pd.Series(np.nan, index=c.columns)
    return out


# ---------------------------------------------------------------- heat map
def heatmap(index: str = "spx") -> dict:
    u = data.universe()
    close = u["close"]
    cons = data.constituents()
    members = cons[cons[index]] if index in ("spx", "ndx") else cons[cons["spx"]]
    syms = [s for s in members["symbol"] if s in close.columns]
    c = close[syms].ffill()
    caps = _caps(syms, close)
    total = caps.sum()
    rets = _period_returns(c)
    meta = members.set_index("symbol")
    stocks = []
    for s in syms:
        m = meta.loc[s]
        stocks.append({
            "symbol": s, "name": m["name"], "sector": m["sector"], "sub": m["sub"],
            "cap": _num(caps[s]), "weight": _num(caps[s] / total * 100), "price": _num(c[s].iloc[-1]),
            "r": {k: (None if pd.isna(v[s]) else round(float(v[s]), 2)) for k, v in rets.items()},
        })
    return {"as_of": close.index[-1].strftime("%Y-%m-%d"), "index": index, "stocks": stocks}


# ---------------------------------------------------------------- sector rotation (RRG)
LOOKBACK = {"1M": 21, "3M": 63, "6M": 126, "12M": 252}


def rrg(level: str = "sector", weighting: str = "cap", lookback: str = "1M", min_names: int = 3) -> dict:
    """Relative Rotation Graph of S&P 500 groups vs SPY.

    RS        = group index / SPY
    RS-Ratio  = 100 * RS / 50-day mean(RS)           (>100: stronger than its recent trend)
    RS-Mom    = 100 + 2 * (RS-Ratio - RS-Ratio 10 days ago)   (>100: relative strength improving)
    """
    u = data.universe()
    close, etf = u["close"], u["etf"]
    cons = data.constituents()
    spx = cons[cons["spx"]]
    syms = [s for s in spx["symbol"] if s in close.columns]
    c = close[syms].ffill()
    rets = c.pct_change().fillna(0)
    caps = _caps(syms, close)
    meta = spx.set_index("symbol")
    key = "sector" if level == "sector" else "sub"
    bench = etf["SPY"].reindex(c.index).ffill()
    n = LOOKBACK.get(lookback, 21)

    groups = []
    rs_lines = {}
    for g, members in meta.loc[syms].groupby(key):
        ss = members.index.tolist()
        if len(ss) < min_names:
            continue
        w = caps[ss] if weighting == "cap" else pd.Series(1.0, index=ss)
        w = w / w.sum()
        idx = (1 + (rets[ss] * w).sum(axis=1)).cumprod()
        rs = idx / bench
        ratio = 100 * rs / rs.rolling(50).mean()
        mom = 100 + 2 * (ratio - ratio.shift(10))
        tail_idx = list(range(len(rs) - 1 - n, len(rs), 5))
        if tail_idx[-1] != len(rs) - 1:
            tail_idx.append(len(rs) - 1)
        tail = [{"date": rs.index[i].strftime("%Y-%m-%d"), "x": _num(round(ratio.iloc[i], 3)), "y": _num(round(mom.iloc[i], 3))}
                for i in tail_idx if i >= 0]
        x, y = ratio.iloc[-1], mom.iloc[-1]
        quad = ("LEADING" if y >= 100 else "WEAKENING") if x >= 100 else ("IMPROVING" if y >= 100 else "LAGGING")
        grp_ret = (idx.iloc[-1] / idx.iloc[-1 - n] - 1) * 100
        bench_ret = (bench.iloc[-1] / bench.iloc[-1 - n] - 1) * 100
        up = (c[ss].iloc[-1] > c[ss].iloc[-1 - n]).mean() * 100
        top = w.idxmax()
        line = rs.iloc[-1 - n:] / rs.iloc[-1 - n] * 100
        rs_lines[g] = series_points(line, 3)
        groups.append({"group": g, "n": len(ss), "ret": _num(grp_ret), "rel": _num(grp_ret - bench_ret),
                       "x": _num(x), "y": _num(y), "quadrant": quad, "up_pct": _num(up),
                       "top": top, "top_w": _num(w[top] * 100), "tail": tail})
    groups.sort(key=lambda r: -(r["rel"] or -999))
    return {"as_of": c.index[-1].strftime("%Y-%m-%d"), "level": level, "weighting": weighting, "lookback": lookback,
            "members": len(syms), "groups": groups, "rs_lines": rs_lines}


# ---------------------------------------------------------------- quotes (rebalancing)
def quotes(symbols: list[str]) -> dict:
    """Latest price per symbol (Yahoo fast_info, in parallel)."""
    syms = sorted({s.strip().upper() for s in symbols if s.strip()})[:60]

    def one(s):
        try:
            return s, _num(yf.Ticker(s).fast_info["lastPrice"])
        except Exception:
            return s, None

    with ThreadPoolExecutor(10) as ex:
        return dict(ex.map(one, syms))


# ---------------------------------------------------------------- macro
# (label, FRED id, transform, unit)  transform: lvl | yoy | mom | diff | k
GROWTH = [
    ("Chicago Fed NAI (3-mo)", "CFNAIMA3", "lvl", "vs trend"),
    ("Atlanta Fed GDPNow", "GDPNOW", "lvl", "SAAR %"),
    ("Real GDP", "A191RL1Q225SBEA", "lvl", "QoQ SAAR %"),
    ("Industrial Production", "INDPRO", "yoy", "YoY %"),
    ("Real Retail Sales", "RRSFS", "yoy", "YoY %"),
    ("Personal Income", "PI", "mom", "MoM %"),
    ("Personal Spending", "PCE", "mom", "MoM %"),
    ("Empire State Mfg", "GACDISA066MSFRBNY", "lvl", "Index"),
    ("Philly Fed Mfg", "GACDFSA066MSFRBPHI", "lvl", "Index"),
]
LABOR = [
    ("Unemployment Rate", "UNRATE", "lvl", "%"),
    ("Nonfarm Payrolls", "PAYEMS", "diff", "MoM (k)"),
    ("Avg Hourly Earnings", "CES0500000003", "yoy", "YoY %"),
    ("Job Openings (JOLTS)", "JTSJOL", "lvl", "k"),
]
INFLATION = [
    ("Headline PCE", "PCEPI", "yoy", "YoY %"),
    ("Core PCE (ex food & energy)", "PCEPILFE", "yoy", "YoY %"),
    ("Trimmed Mean PCE — 1M ann.", "PCETRIM1M158SFRBDAL", "lvl", "Ann. %"),
    ("Trimmed Mean PCE — 6M ann.", "PCETRIM6M680SFRBDAL", "lvl", "Ann. %"),
    ("Trimmed Mean PCE — 12M", "PCETRIM12M159SFRBDAL", "lvl", "YoY %"),
    ("Headline CPI", "CPIAUCSL", "yoy", "YoY %"),
    ("Core CPI (ex food & energy)", "CPILFESL", "yoy", "YoY %"),
]
COMMODITIES = [
    ("Gold (USD/oz)", "GC=F"), ("Silver (USD/oz)", "SI=F"), ("Platinum (USD/oz)", "PL=F"),
    ("Palladium (USD/oz)", "PA=F"), ("WTI Crude Oil (USD/bbl)", "CL=F"), ("Copper (USD/lb)", "HG=F"),
    ("Natural Gas (USD/MMBtu)", "NG=F"), ("Uranium (URA ETF)", "URA"), ("US Dollar Index (DXY)", "DX-Y.NYB"),
]
MONTH_CODES = "FGHJKMNQUVXZ"


def _transform(s: pd.Series, how: str) -> pd.Series:
    s = s.dropna()
    if how == "yoy":
        s = s.resample("MS").last()
        return (s / s.shift(12) - 1) * 100
    if how == "mom":
        return (s / s.shift(1) - 1) * 100
    if how == "diff":
        return s.diff()
    return s


def _table(rows, fred, months) -> list[dict]:
    out = []
    for label, sid, how, unit in rows:
        s = _transform(fred[sid], how)
        monthly = s.resample("MS").last()
        if sid in ("A191RL1Q225SBEA",):
            monthly = monthly.ffill(limit=2)          # quarterly: show the quarter's value in each month
        vals = [_num(monthly.get(m)) for m in months]
        hist = monthly.dropna().iloc[-60:]            # 5y history for colouring
        out.append({"label": label, "sid": sid, "unit": unit, "values": vals,
                    "mean": _num(hist.mean()), "std": _num(hist.std())})
    return out


def _fed_path() -> dict:
    """Market-implied fed funds path from CME 30-day fed funds futures (100 − price)."""
    now = datetime.now(NY)
    tickers = []
    for k in range(0, 13):
        m = (now.month - 1 + k) % 12
        y = now.year + (now.month - 1 + k) // 12
        tickers.append((f"{y}-{m + 1:02d}", f"ZQ{MONTH_CODES[m]}{str(y)[2:]}.CBT"))
    df = yf.download([t for _, t in tickers], period="5d", progress=False, threads=True)["Close"]
    path = []
    for label, t in tickers:
        if t in df.columns and df[t].dropna().size:
            path.append({"month": label, "rate": round(100 - float(df[t].dropna().iloc[-1]), 3)})
    effr = data._fred("EFFR")
    cur = float(effr.iloc[-1])
    horizons = []
    for h in (3, 6, 12):
        if len(path) > h:
            d = (path[h]["rate"] - cur) * 100
            horizons.append({"horizon": f"{h}M", "rate": path[h]["rate"], "bps": round(d, 1), "moves": round(d / 25, 2)})
    return {"effr": cur, "effr_date": effr.index[-1].strftime("%Y-%m-%d"), "path": path, "horizons": horizons}


def _ofr() -> pd.DataFrame:
    path = CACHE / "ofr_fsi.csv"
    if not _fresh(path, 6 * 3600):
        r = requests.get("https://www.financialresearch.gov/financial-stress-index/data/fsi.csv", headers=BROWSER_UA, timeout=60)
        r.raise_for_status()
        path.write_text(r.text, encoding="utf-8")
    df = pd.read_csv(path, parse_dates=["Date"]).set_index("Date")
    return df


def macro() -> dict:
    ids = sorted({r[1] for r in GROWTH + LABOR + INFLATION} | {"NFCI"})
    with ThreadPoolExecutor(10) as ex:
        fred = dict(zip(ids, ex.map(data._fred, ids)))
    end = fred["PAYEMS"].index[-1].to_period("M").to_timestamp()   # latest monthly release
    months = list(pd.date_range(end=end, periods=12, freq="MS"))
    growth, labor, infl = _table(GROWTH, fred, months), _table(LABOR, fred, months), _table(INFLATION, fred, months)

    # regime: growth vs trend (CFNAI-MA3 > 0) x inflation direction (trimmed-mean PCE 6M vs 12M)
    cf = fred["CFNAIMA3"].dropna()
    t6, t12 = fred["PCETRIM6M680SFRBDAL"].dropna(), fred["PCETRIM12M159SFRBDAL"].dropna()
    g_up, i_up = cf.iloc[-1] > 0, t6.iloc[-1] > t12.iloc[-1]
    regime = {(True, True): "Reflation", (True, False): "Goldilocks",
              (False, True): "Stagflation", (False, False): "Disinflationary slowdown"}[(g_up, i_up)]
    regime_text = (f"{regime} — growth {'above' if g_up else 'below'} trend (CFNAI 3-mo {cf.iloc[-1]:+.2f}), "
                   f"inflation {'accelerating' if i_up else 'decelerating'} (trimmed-mean PCE 6M {t6.iloc[-1]:.2f}% vs 12M {t12.iloc[-1]:.2f}%)")

    ofr = _ofr()
    ofr = ofr[ofr.index >= ofr.index[-1] - pd.Timedelta(days=365 * 5)]
    ofr_cols = ["Credit", "Equity valuation", "Safe assets", "Funding", "Volatility"]

    com = yf.download([t for _, t in COMMODITIES], period="2y", progress=False, threads=True)["Close"]
    com.index = pd.to_datetime(com.index).tz_localize(None)
    commodities = []
    for label, t in COMMODITIES:
        s = com[t].dropna() if t in com.columns else pd.Series(dtype=float)
        if s.empty:
            continue
        r = lambda n: _num((s.iloc[-1] / s.iloc[-1 - n] - 1) * 100) if len(s) > n else None
        commodities.append({"label": label, "symbol": t, "price": _num(s.iloc[-1]),
                            "d1": r(1), "w1": r(5), "m1": r(21), "ytd": data._ytd(s), "y1": r(252),
                            "spark": [round(float(v), 3) for v in s.iloc[-63:]]})
    try:
        fed = _fed_path()
    except Exception as e:  # futures data is the most fragile piece; don't sink the page
        fed = {"error": str(e)}

    return {
        "months": [m.strftime("%b %Y") for m in months],
        "regime": regime, "regime_text": regime_text, "regime_month": cf.index[-1].strftime("%b %Y"),
        "growth": growth, "labor": labor, "inflation": infl,
        "fed": fed,
        "nfci": series_points(fred["NFCI"][fred["NFCI"].index >= fred["NFCI"].index[-1] - pd.Timedelta(days=365 * 5)], 3),
        "ofr": {"total": series_points(ofr["OFR FSI"], 3), **{k: series_points(ofr[k], 3) for k in ofr_cols}},
        "ofr_as_of": ofr.index[-1].strftime("%Y-%m-%d"),
        "commodities": commodities,
    }
