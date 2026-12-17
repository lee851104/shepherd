"""Data layer: fetches from Yahoo Finance (yfinance), FRED, US Treasury, Wikipedia, Nasdaq.

Everything is cached on disk under ./cache so restarts are fast.
"""
from __future__ import annotations

import io
import json
import math
import re
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd
import requests
import yfinance as yf

ROOT = Path(__file__).parent
CACHE = ROOT / "cache"
CACHE.mkdir(exist_ok=True)
NY = ZoneInfo("America/New_York")
BROWSER_UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

SECTOR_ETFS = {
    "Information Technology": "XLK",
    "Financials": "XLF",
    "Health Care": "XLV",
    "Consumer Discretionary": "XLY",
    "Communication Services": "XLC",
    "Industrials": "XLI",
    "Consumer Staples": "XLP",
    "Energy": "XLE",
    "Utilities": "XLU",
    "Real Estate": "XLRE",
    "Materials": "XLB",
}
YF_SECTOR_MAP = {
    "Technology": "Information Technology",
    "Consumer Cyclical": "Consumer Discretionary",
    "Consumer Defensive": "Consumer Staples",
    "Healthcare": "Health Care",
    "Financial Services": "Financials",
    "Basic Materials": "Materials",
}
CORE_ETFS = ["SPY", "QQQ", "IWM", "^GSPC", "^NDX", *SECTOR_ETFS.values()]


# ---------------------------------------------------------------- helpers
def _bp(x):
    v = _num(x)
    return None if v is None else round(v, 1)


def _num(x):
    if x is None:
        return None
    try:
        f = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def series_points(s: pd.Series, digits: int = 4) -> list[dict]:
    s = s.dropna()
    return [{"time": d.strftime("%Y-%m-%d"), "value": round(float(v), digits)} for d, v in s.items()]


def _fresh(path: Path, max_age: float) -> bool:
    return path.exists() and (time.time() - path.stat().st_mtime) < max_age


def market_status() -> dict:
    now = datetime.now(NY)
    wd = now.weekday()
    t = now.hour * 60 + now.minute
    if wd >= 5:
        state = "CLOSED"
    elif 570 <= t < 960:
        state = "OPEN"
    elif 240 <= t < 570:
        state = "PRE-MARKET"
    elif 960 <= t < 1200:
        state = "AFTER HOURS"
    else:
        state = "CLOSED"
    return {"state": state, "ny_time": now.strftime("%Y-%m-%d %H:%M ET")}


def price_ttl() -> float:
    """Short cache while the market is moving, long otherwise."""
    return 600 if market_status()["state"] in ("OPEN", "PRE-MARKET", "AFTER HOURS") else 6 * 3600


def _yf_download(tickers, period, auto_adjust=True) -> pd.DataFrame:
    df = yf.download(
        tickers, period=period, interval="1d", auto_adjust=auto_adjust,
        progress=False, threads=True, group_by="column",
    )
    if df is None or df.empty:
        raise RuntimeError(f"No data returned for {tickers}")
    if not isinstance(df.columns, pd.MultiIndex):  # single ticker
        t = tickers if isinstance(tickers, str) else tickers[0]
        df.columns = pd.MultiIndex.from_product([df.columns, [t]])
    df.index = pd.to_datetime(df.index).tz_localize(None)
    return df


# ---------------------------------------------------------------- constituents
_const_lock = threading.Lock()


def constituents() -> pd.DataFrame:
    """Columns: symbol, name, sector, sub, spx (bool), ndx (bool). Cached 7 days."""
    path = CACHE / "constituents.json"
    with _const_lock:
        if _fresh(path, 7 * 86400):
            return pd.read_json(path)
        try:
            return _constituents_live(path)
        except Exception:
            # live sources unreachable (e.g. blocked from a cloud runner): stale cache, else the snapshot in seed/
            traceback.print_exc()
            for p in (path, ROOT / "seed" / "constituents.json"):
                if p.exists():
                    return pd.read_json(p)
            raise


def _constituents_live(path: Path) -> pd.DataFrame:
    if True:
        html = requests.get("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies",
                            headers=BROWSER_UA, timeout=30).text
        spx = pd.read_html(io.StringIO(html))[0]
        spx = pd.DataFrame({
            "symbol": spx["Symbol"].str.replace(".", "-", regex=False),
            "name": spx["Security"], "sector": spx["GICS Sector"], "sub": spx["GICS Sub-Industry"],
        })
        spx["spx"] = True

        rows = requests.get("https://api.nasdaq.com/api/quote/list-type/nasdaq100",
                            headers=BROWSER_UA, timeout=30).json()["data"]["data"]["rows"]
        ndx_syms = [r["symbol"].replace(".", "-") for r in rows]
        ndx_names = {r["symbol"].replace(".", "-"): re.sub(
            r"\s+(Common Stock|Class [A-C].*|Ordinary Shares.*|American Depositary.*|Inc\.?$).*$", "",
            r["companyName"]).strip() for r in rows}

        df = spx.set_index("symbol")
        df["ndx"] = df.index.isin(ndx_syms)
        missing = [s for s in ndx_syms if s not in df.index]

        def info(sym):
            try:
                i = yf.Ticker(sym).info
                return sym, YF_SECTOR_MAP.get(i.get("sector"), i.get("sector") or "—"), i.get("industry") or "—"
            except Exception:
                return sym, "—", "—"

        with ThreadPoolExecutor(8) as ex:
            for sym, sec, ind in ex.map(info, missing):
                df.loc[sym, ["name", "sector", "sub", "spx", "ndx"]] = [ndx_names.get(sym, sym), sec, ind, False, True]
        df = df.reset_index().rename(columns={"index": "symbol"})
        df["spx"] = df["spx"].astype(bool)
        df["ndx"] = df["ndx"].astype(bool)
        df.to_json(path, orient="records")
        return df


# ---------------------------------------------------------------- universe prices
_uni_lock = threading.Lock()
_uni_mem: dict = {}


def universe() -> dict:
    """Daily close/volume for all S&P 500 + Nasdaq-100 members (3y) and core ETFs (10y)."""
    pc, pv, pe = CACHE / "uni_close.parquet", CACHE / "uni_vol.parquet", CACHE / "etf_close.parquet"
    with _uni_lock:
        ttl = price_ttl()
        if _uni_mem and time.time() - _uni_mem["ts"] < ttl:
            return _uni_mem
        if _fresh(pc, ttl) and _fresh(pe, ttl):
            close, vol, etf = pd.read_parquet(pc), pd.read_parquet(pv), pd.read_parquet(pe)
        else:
            syms = constituents()["symbol"].tolist()
            raw = _yf_download(syms, "3y")
            close = raw["Close"].dropna(how="all")
            vol = raw["Volume"].reindex(close.index)
            etf = _yf_download(CORE_ETFS, "10y")["Close"].dropna(how="all")
            close.to_parquet(pc)
            vol.to_parquet(pv)
            etf.to_parquet(pe)
        _uni_mem.clear()
        _uni_mem.update(close=close, vol=vol, etf=etf, ts=time.time())
        return _uni_mem


def after_hours(tickers: list[str]) -> dict:
    """Latest extended-hours price per ticker (None if unavailable)."""
    out = {}
    for t in tickers:
        try:
            h = yf.Ticker(t).history(period="1d", interval="1m", prepost=True)
            out[t] = _num(h["Close"].iloc[-1]) if not h.empty else None
        except Exception:
            out[t] = None
    return out


# ---------------------------------------------------------------- markets page
def _drawdown(s: pd.Series) -> dict:
    s = s.dropna()
    hi_date = s.idxmax()
    return {
        "dd": _num((s.iloc[-1] / s.max() - 1) * 100),
        "days": int((s.index > hi_date).sum()),
        "high_date": hi_date.strftime("%Y-%m-%d"),
    }


def _ret(s: pd.Series, n: int):
    s = s.dropna()
    return _num((s.iloc[-1] / s.iloc[-1 - n] - 1) * 100) if len(s) > n else None


def _ytd(s: pd.Series):
    s = s.dropna()
    prev = s[s.index.year < s.index[-1].year]
    return _num((s.iloc[-1] / prev.iloc[-1] - 1) * 100) if len(prev) else None


def _index_block(members: pd.DataFrame, close: pd.DataFrame, vol: pd.DataFrame) -> dict:
    syms = [s for s in members["symbol"] if s in close.columns]
    c = close[syms]
    meta = members.set_index("symbol")

    # breadth: % above 200DMA through time
    sma200 = c.rolling(200, min_periods=200).mean()
    valid = sma200.notna()
    pct200 = ((c > sma200) & valid).sum(axis=1) / valid.sum(axis=1).replace(0, np.nan) * 100
    pct200 = pct200[valid.sum(axis=1) > len(syms) * 0.8]

    # today's movers + advance/decline
    last, prev = c.iloc[-1], c.iloc[-2]
    chg = ((last / prev - 1) * 100).dropna()
    adv, dec = int((chg > 0).sum()), int((chg < 0).sum())
    unch = int((chg == 0).sum())

    def row(sym):
        m = meta.loc[sym]
        return {"symbol": sym, "name": m["name"], "sector": m["sector"], "sub": m["sub"],
                "price": _num(last[sym]), "chg": _num(chg[sym])}

    srt = chg.sort_values()
    gainers = [row(s) for s in srt.index[::-1][:10]]
    losers = [row(s) for s in srt.index[:10]]

    # sector breadth: % above N-DMA, and median SMA slope (% change of SMA over 5 days)
    breadth, slopes = [], []
    windows = [5, 20, 50, 100, 200]
    smas = {w: c.rolling(w, min_periods=w).mean() for w in windows}
    for sector, grp in meta.loc[syms].groupby("sector"):
        ss = grp.index.tolist()
        b = {"sector": sector, "n": len(ss)}
        sl = {"sector": sector}
        for w in windows:
            sm = smas[w][ss]
            b[f"a{w}"] = _num((c[ss].iloc[-1] > sm.iloc[-1]).mean() * 100)
            sl[f"s{w}"] = _num(((sm.iloc[-1] / sm.iloc[-6] - 1) * 100).median())
        breadth.append(b)
        slopes.append(sl)
    breadth.sort(key=lambda r: -r["n"])
    slopes.sort(key=lambda r: -(r["s20"] or -999))

    return {
        "pct_above_200": series_points(pct200, 2),
        "adv": adv, "dec": dec, "unch": unch,
        "ratio": _num(adv / dec) if dec else None,
        "gainers": gainers, "losers": losers,
        "sector_breadth": breadth, "ma_slopes": slopes,
    }


def markets() -> dict:
    u = universe()
    close, vol, etf = u["close"], u["vol"], u["etf"]
    cons = constituents()
    ah = after_hours(["SPY", "QQQ", "IWM"])

    cards = []
    for t in ["SPY", "QQQ", "IWM"]:
        s = etf[t].dropna()
        cards.append({"symbol": t, "price": _num(s.iloc[-1]), "chg": _num(s.iloc[-1] - s.iloc[-2]),
                      "pct": _num((s.iloc[-1] / s.iloc[-2] - 1) * 100), "ah": ah.get(t),
                      "ah_pct": _num((ah[t] / s.iloc[-1] - 1) * 100) if ah.get(t) else None})

    sectors = []
    for name, t in SECTOR_ETFS.items():
        s = etf[t].dropna()
        sectors.append({"sector": name, "etf": t, "price": _num(s.iloc[-1]),
                        "d1": _ret(s, 1), "w1": _ret(s, 5), "m1": _ret(s, 21), "m3": _ret(s, 63),
                        "ytd": _ytd(s), "y1": _ret(s, 252),
                        "spark": [round(float(v), 2) for v in s.iloc[-63:]]})
    sectors.sort(key=lambda r: -(r["d1"] or -999))

    # S&P 500 weight per sector (market caps from the Nasdaq screener)
    try:
        import markets_ext
        spx_syms = cons[cons["spx"]]["symbol"].tolist()
        caps = markets_ext._caps(spx_syms, close)
        sec_of = cons.set_index("symbol")["sector"]
        w = caps.groupby(sec_of.reindex(caps.index)).sum()
        w = w / w.sum() * 100
        for r in sectors:
            r["weight"] = _num(w.get(r["sector"]))
    except Exception:
        traceback.print_exc()

    # 1-year cumulative return lines, rebased to 100
    sector_lines = {}
    for name, t in [("S&P 500", "SPY"), *SECTOR_ETFS.items()]:
        s = etf[t].dropna().iloc[-253:]
        sector_lines[name if t == "SPY" else t] = series_points(s / s.iloc[0] * 100, 2)

    return {
        "as_of": close.index[-1].strftime("%Y-%m-%d"),
        "cards": cards,
        "spx_dd": _drawdown(etf["^GSPC"]),
        "ndx_dd": _drawdown(etf["^NDX"]),
        "sectors": sectors,
        "sector_lines": sector_lines,
        "spx": {**_index_block(cons[cons["spx"]], close, vol), "price": series_points(etf["SPY"], 2)},
        "ndx": {**_index_block(cons[cons["ndx"]], close, vol), "price": series_points(etf["QQQ"], 2)},
    }


# ---------------------------------------------------------------- technicals
PERIOD_DAYS = {"6M": 126, "1Y": 252, "2Y": 504, "3Y": 756, "5Y": 1260, "10Y": 2520}
_hist_cache: dict = {}


def history(symbol: str, years: int = 10) -> pd.DataFrame:
    """OHLCV for one symbol, cached in memory per TTL."""
    key = (symbol.upper(), years)
    hit = _hist_cache.get(key)
    if hit and time.time() - hit[0] < price_ttl():
        return hit[1]
    df = yf.Ticker(symbol).history(period=f"{years}y", interval="1d", auto_adjust=True)
    if df.empty:
        raise ValueError(f"No data for {symbol}")
    df.index = pd.to_datetime(df.index).tz_localize(None).normalize()
    _hist_cache[key] = (time.time(), df)
    return df


def _ema(s: pd.Series, n: int) -> pd.Series:
    return s.ewm(span=n, adjust=False).mean()


def relative_strength(num: str, den: str, period: str = "1Y") -> dict:
    n = PERIOD_DAYS.get(period, 252)
    a, b = history(num)["Close"], history(den)["Close"]
    ratio = (a / b).dropna()
    ma60, ma200 = ratio.rolling(60).mean(), ratio.rolling(200).mean()
    macd = _ema(ratio, 8) - _ema(ratio, 17)
    sig = _ema(macd, 9)
    cut = ratio.index[-min(n, len(ratio))]
    f = lambda s: series_points(s[s.index >= cut], 5)
    return {
        "num": num.upper(), "den": den.upper(), "as_of": ratio.index[-1].strftime("%Y-%m-%d"),
        "ratio": f(ratio), "ma60": f(ma60), "ma200": f(ma200),
        "macd": f(macd), "signal": f(sig), "hist": f(macd - sig),
    }


def ticker_technicals(symbol: str, mas: list[int], slope_win: int = 5, period: str = "5Y") -> dict:
    df = history(symbol)
    c, v = df["Close"], df["Volume"]
    n = PERIOD_DAYS.get(period, 1260)
    cut = df.index[-min(n, len(df))]

    smas = {m: c.rolling(m).mean() for m in mas}
    slopes = {m: ((s / s.shift(slope_win)) ** (1 / slope_win) - 1) * 100 for m, s in smas.items()}
    sma200 = c.rolling(200).mean()
    z = (c - sma200) / c.rolling(200).std()

    last = df.iloc[-1]
    year = c[c.index >= c.index[-1] - pd.Timedelta(days=365)]
    s200 = sma200.dropna()
    stats = {
        "price": _num(last["Close"]),
        "day": _num((c.iloc[-1] / c.iloc[-2] - 1) * 100),
        "hi52": _num(df["High"][year.index].max()),
        "lo52": _num(df["Low"][year.index].min()),
        "relvol": _num(v.iloc[-1] / v.iloc[-21:-1].mean()) if v.iloc[-21:-1].mean() else None,
        "smas": {str(m): _num(s.iloc[-1]) for m, s in smas.items()},
        "dist200": _num((c.iloc[-1] / s200.iloc[-1] - 1) * 100) if len(s200) else None,
        "z": _num(z.iloc[-1]),
        # 200-SMA slope over the slope window, annualised
        "slope200": _num(((s200.iloc[-1] / s200.iloc[-1 - slope_win]) ** (252 / slope_win) - 1) * 100)
        if len(s200) > slope_win else None,
    }
    w = df[df.index >= cut]
    return {
        "symbol": symbol.upper(), "as_of": df.index[-1].strftime("%Y-%m-%d"), "stats": stats,
        "ohlc": [{"time": d.strftime("%Y-%m-%d"), "open": round(r.Open, 4), "high": round(r.High, 4),
                  "low": round(r.Low, 4), "close": round(r.Close, 4)} for d, r in w.iterrows()],
        "smas": {str(m): series_points(s[s.index >= cut]) for m, s in smas.items()},
        "slopes": {str(m): series_points(s[s.index >= cut], 4) for m, s in slopes.items()},
        "z": series_points(z[z.index >= cut], 3),
    }


# ---------------------------------------------------------------- fixed income
TREASURY_COLS = ["1 Mo", "2 Mo", "3 Mo", "4 Mo", "6 Mo", "1 Yr", "2 Yr", "3 Yr", "5 Yr", "7 Yr", "10 Yr", "20 Yr", "30 Yr"]
FRED_SERIES = {
    "DGS10": "10Y", "DGS2": "2Y", "DGS3MO": "3M",
    "BAMLH0A1HYBB": "BB", "BAMLH0A2HYB": "B", "BAMLH0A3HYC": "CCC & lower",
    "BAMLC0A4CBBB": "BBB (IG)", "BAMLH0A0HYM2": "HY aggregate",
    "BAMLH0A0HYM2EY": "HY yield", "BAMLC0A0CMEY": "IG yield",
}


def _treasury_year(year: int) -> pd.DataFrame:
    path = CACHE / f"ust_{year}.csv"
    current = year == datetime.now(NY).year
    if not _fresh(path, 3 * 3600 if current else 30 * 86400):
        url = ("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
               f"daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
               f"&field_tdr_date_value={year}&page&_format=csv")
        r = requests.get(url, timeout=60)
        r.raise_for_status()
        path.write_text(r.text, encoding="utf-8")
    df = pd.read_csv(path)
    df["Date"] = pd.to_datetime(df["Date"])
    return df.set_index("Date").sort_index()


def _fred(sid: str) -> pd.Series:
    path = CACHE / f"fred_{sid}.csv"
    if not _fresh(path, 6 * 3600):
        start = (datetime.now() - timedelta(days=365 * 12)).strftime("%Y-%m-%d")
        r = requests.get(f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={start}", timeout=90)
        r.raise_for_status()
        path.write_text(r.text, encoding="utf-8")
    df = pd.read_csv(path)
    df.columns = ["date", "v"]
    df["date"] = pd.to_datetime(df["date"])
    return pd.to_numeric(df.set_index("date")["v"], errors="coerce").dropna()


def fixed_income() -> dict:
    year = datetime.now(NY).year
    ust = pd.concat([_treasury_year(year - 1), _treasury_year(year)]).sort_index()
    ust = ust[[c for c in TREASURY_COLS if c in ust.columns]]
    latest_date = ust.index[-1]

    def at_or_before(d):
        sub = ust[ust.index <= d]
        return sub.index[-1], sub.iloc[-1]

    d1, r1 = at_or_before(latest_date - pd.Timedelta(days=1))
    dw, rw = at_or_before(latest_date - pd.Timedelta(days=7))
    dm, rm = at_or_before(latest_date - pd.Timedelta(days=30))
    dy, ry = at_or_before(pd.Timestamp(year=latest_date.year, month=1, day=1) - pd.Timedelta(days=1))
    cur = ust.iloc[-1]

    table = []
    for col in ust.columns:
        table.append({"tenor": col, "yield": _num(cur[col]),
                      "d1": _bp((cur[col] - r1[col]) * 100), "w1": _bp((cur[col] - rw[col]) * 100),
                      "m1": _bp((cur[col] - rm[col]) * 100), "ytd": _bp((cur[col] - ry[col]) * 100)})
    for name, a, b in [("10Y − 2Y", "10 Yr", "2 Yr"), ("10Y − 3M", "10 Yr", "3 Mo")]:
        sp = lambda r: r[a] - r[b]
        table.append({"tenor": name, "spread": True, "yield": _bp(sp(cur) * 100),
                      "d1": _bp((sp(cur) - sp(r1)) * 100), "w1": _bp((sp(cur) - sp(rw)) * 100),
                      "m1": _bp((sp(cur) - sp(rm)) * 100), "ytd": _bp((sp(cur) - sp(ry)) * 100)})

    curve = lambda d, r: {"date": d.strftime("%Y-%m-%d"), "points": [_num(r[c]) for c in ust.columns]}

    with ThreadPoolExecutor(6) as ex:
        fred = dict(zip(FRED_SERIES, ex.map(_fred, FRED_SERIES)))

    s2s10 = (fred["DGS10"] - fred["DGS2"]).dropna() * 100
    s3m10 = (fred["DGS10"] - fred["DGS3MO"]).dropna() * 100
    spreads = {FRED_SERIES[k]: series_points(fred[k], 2)
               for k in ["BAMLH0A1HYBB", "BAMLH0A2HYB", "BAMLH0A3HYC", "BAMLC0A4CBBB", "BAMLH0A0HYM2"]}
    return {
        "as_of": latest_date.strftime("%Y-%m-%d"),
        "tenors": list(ust.columns),
        "table": table,
        "curves": [
            {"label": "Latest", **curve(latest_date, cur)},
            {"label": "1 Week Ago", **curve(dw, rw)},
            {"label": "1 Month Ago", **curve(dm, rm)},
            {"label": "Start of Year", **curve(dy, ry)},
        ],
        "slopes": {"2s10s": series_points(s2s10, 1), "3m10s": series_points(s3m10, 1)},
        "slopes_as_of": s2s10.index[-1].strftime("%Y-%m-%d"),
        "spreads": spreads,
        "spreads_as_of": fred["BAMLH0A0HYM2"].index[-1].strftime("%Y-%m-%d"),
        "yields": {"HY effective yield": series_points(fred["BAMLH0A0HYM2EY"], 2),
                   "IG effective yield": series_points(fred["BAMLC0A0CMEY"], 2)},
    }
