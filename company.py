"""Company fundamentals from SEC EDGAR XBRL 'company facts', plus Yahoo for price / beta / dividends.

SEC asks automated clients to identify themselves.  Set the SEC_USER_AGENT environment variable to
"<your app name> <contact email>" if you want to use your own; a generic one is used otherwise.
"""
from __future__ import annotations

import json
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import numpy as np
import pandas as pd
import requests
import yfinance as yf

import data
from data import CACHE, _fresh, _num

SEC_UA = {"User-Agent": os.environ.get("SEC_USER_AGENT") or "MeridianDashboard personal-research research@example.com"}
_mem: dict = {}


def _get_json(url: str, path, max_age: float):
    if _fresh(path, max_age):
        return json.loads(path.read_text(encoding="utf-8"))
    r = requests.get(url, headers=SEC_UA, timeout=60)
    if r.status_code == 404:
        raise ValueError("Not found at SEC")
    r.raise_for_status()
    path.write_text(r.text, encoding="utf-8")
    return r.json()


def ticker_map() -> dict:
    if "tickers" not in _mem:
        j = _get_json("https://www.sec.gov/files/company_tickers.json", CACHE / "sec_tickers.json", 7 * 86400)
        _mem["tickers"] = {v["ticker"].upper().replace(".", "-"): (int(v["cik_str"]), v["title"]) for v in j.values()}
    return _mem["tickers"]


def cik_of(ticker: str) -> tuple[int, str]:
    t = ticker.upper().replace(".", "-")
    m = ticker_map()
    if t not in m:
        raise ValueError(f"{ticker} is not an SEC filer (US-listed companies only)")
    return m[t]


def facts(ticker: str) -> dict:
    cik, _ = cik_of(ticker)
    key = ("facts", cik)
    hit = _mem.get(key)
    if hit and time.time() - hit[0] < 3600:
        return hit[1]
    j = _get_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json", CACHE / f"sec_facts_{cik}.json", 86400)
    _mem[key] = (time.time(), j)
    return j


# ---------------------------------------------------------------- XBRL extraction
def _items(fx: dict, tags: list[str], unit: str = "USD") -> list[dict]:
    """All facts for the first-listed tag that has each (start, end); later tags only fill gaps."""
    seen, out = set(), []
    for tag in tags:
        for ns in ("us-gaap", "dei", "ifrs-full"):
            node = fx["facts"].get(ns, {}).get(tag)
            if not node:
                continue
            for u, rows in node["units"].items():
                if u != unit:
                    continue
                best = {}
                for r in rows:
                    k = (r.get("start"), r["end"])
                    if k in seen:
                        continue
                    if k not in best or r["filed"] > best[k]["filed"]:
                        best[k] = r
                for k, r in best.items():
                    seen.add(k)
                    out.append(r)
    return out


def _days(r):
    return (date.fromisoformat(r["end"]) - date.fromisoformat(r["start"])).days


def flow(fx, tags, unit="USD"):
    """Duration item -> (annual Series by FY end, quarterly Series by quarter end)."""
    rows = [r for r in _items(fx, tags, unit) if r.get("start")]
    annual = {r["end"]: r["val"] for r in rows if 350 <= _days(r) <= 380}
    quarters = {r["end"]: r["val"] for r in rows if 80 <= _days(r) <= 100}
    # cumulative year-to-date periods (cash-flow statements report 6M / 9M / 12M)
    by_start = {}
    for r in rows:
        if _days(r) >= 80:
            by_start.setdefault(r["start"], {})[r["end"]] = r["val"]
    if unit == "USD":   # per-share values cannot be differenced
        for start, cum in by_start.items():
            ends = sorted(cum)
            prev_end, prev_val = None, 0.0
            for e in ends:
                d = (date.fromisoformat(e) - date.fromisoformat(start)).days
                if d > 380:
                    break
                if e not in quarters:
                    if prev_end is None and 80 <= d <= 100:
                        quarters[e] = cum[e]
                    elif prev_end is not None and 80 <= (date.fromisoformat(e) - date.fromisoformat(prev_end)).days <= 100:
                        quarters[e] = cum[e] - prev_val
                prev_end, prev_val = e, cum[e]
    a = pd.Series(annual, dtype=float)
    q = pd.Series(quarters, dtype=float)
    a.index, q.index = pd.to_datetime(a.index), pd.to_datetime(q.index)
    return a.sort_index(), q.sort_index()


def instant(fx, tags, unit="USD") -> pd.Series:
    rows = [r for r in _items(fx, tags, unit) if not r.get("start")]
    s = pd.Series({r["end"]: r["val"] for r in rows}, dtype=float)
    s.index = pd.to_datetime(s.index)
    return s.sort_index()


TAGS = {
    "revenue": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet",
                "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueGoodsNet"],
    "cogs": ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"],
    "gross": ["GrossProfit"],
    "rnd": ["ResearchAndDevelopmentExpense"],
    "sga": ["SellingGeneralAndAdministrativeExpense"],
    "opinc": ["OperatingIncomeLoss"],
    "pretax": ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
               "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"],
    "tax": ["IncomeTaxExpenseBenefit"],
    "netinc": ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"],
    "interest": ["InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt"],
    "da": ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization", "DepreciationAmortizationAndAccretionNet", "Depreciation"],
    "sbc": ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
    "cfo": ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsForCapitalImprovements"],
    "cfi": ["NetCashProvidedByUsedInInvestingActivities"],
    "cff": ["NetCashProvidedByUsedInFinancingActivities"],
    "divpaid": ["PaymentsOfDividends", "PaymentsOfDividendsCommonStock"],
    "buyback": ["PaymentsForRepurchaseOfCommonStock"],
    "dshares": ["WeightedAverageNumberOfDilutedSharesOutstanding"],
}
TAGS_BS = {
    "cash": ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash"],
    "stinv": ["MarketableSecuritiesCurrent", "ShortTermInvestments", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"],
    "recv": ["AccountsReceivableNetCurrent"],
    "inventory": ["InventoryNet"],
    "curassets": ["AssetsCurrent"],
    "assets": ["Assets"],
    "curliab": ["LiabilitiesCurrent"],
    "liab": ["Liabilities"],
    "ltdebt": ["LongTermDebt", "LongTermDebtAndCapitalLeaseObligations"],
    "ltdebt_nc": ["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligationsNoncurrent"],
    "ltdebt_c": ["LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent"],
    "stdebt": ["CommercialPaper", "ShortTermBorrowings", "DebtCurrent"],
    "equity": ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
}


def statements(ticker: str) -> dict:
    """Annual + quarterly series for every line item.  Cached per ticker for an hour."""
    key = ("stmt", ticker.upper())
    hit = _mem.get(key)
    if hit and time.time() - hit[0] < 3600:
        return hit[1]
    fx = facts(ticker)
    A, Q = {}, {}
    for k, tags in TAGS.items():
        A[k], Q[k] = flow(fx, tags, "shares" if k == "dshares" else "USD")
    A["eps"], Q["eps"] = flow(fx, ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "EarningsPerShareBasic"], "USD/shares")
    A["dps"], Q["dps"] = flow(fx, ["CommonStockDividendsPerShareDeclared", "CommonStockDividendsPerShareCashPaid"], "USD/shares")
    for k, tags in TAGS_BS.items():
        A[k] = Q[k] = instant(fx, tags)
    so = instant(fx, ["EntityCommonStockSharesOutstanding"], "shares")
    out = {"A": A, "Q": Q, "shares_out": so, "name": fx.get("entityName", ticker)}
    _mem[key] = (time.time(), out)
    return out


def _derive(S: dict, freq: str) -> pd.DataFrame:
    """Align line items on one period index and compute derived lines."""
    base = S["revenue"] if len(S["revenue"]) else S["netinc"]
    idx = base.index
    df = pd.DataFrame(index=idx)
    for k, s in S.items():
        if k in TAGS_BS:
            # balance sheet: value at (or just before) each period end
            df[k] = s.reindex(idx, method="ffill", tolerance=pd.Timedelta(days=10)) if len(s) else np.nan
        else:
            df[k] = s.reindex(idx) if len(s) else np.nan
    if df["gross"].isna().all() and not df["cogs"].isna().all():
        df["gross"] = df["revenue"] - df["cogs"]
    df["gross"] = df["gross"].fillna(df["revenue"] - df["cogs"])
    df["capex"] = df["capex"].abs()
    df["fcf"] = df["cfo"] - df["capex"].fillna(0)
    df["ebitda"] = df["opinc"] + df["da"].fillna(0)
    ltd = df["ltdebt"].fillna(df["ltdebt_nc"].fillna(0) + df["ltdebt_c"].fillna(0))
    df["debt"] = ltd.fillna(0) + df["stdebt"].fillna(0)
    df["netdebt"] = df["debt"] - df["cash"].fillna(0) - df["stinv"].fillna(0)
    sh = df["dshares"].ffill()
    df["eps"] = df["eps"].fillna(df["netinc"] / sh)
    return df


def ttm_frame(Q: pd.DataFrame) -> pd.DataFrame:
    """Rolling 4-quarter sums for flow items (balance items left as point-in-time)."""
    flows = [k for k in TAGS if k != "dshares"] + ["gross", "fcf", "ebitda"]
    t = Q.copy()
    for k in flows:
        if k in t:
            t[k] = Q[k].rolling(4, min_periods=4).sum()
    t["eps"] = t["netinc"] / Q["dshares"].ffill()
    t["equity_avg"] = (Q["equity"] + Q["equity"].shift(4)) / 2
    return t


def market(ticker: str) -> dict:
    """Price, beta and Yahoo info for a ticker; memoised for 10 minutes (VAL, DCF and SOTP share it)."""
    key = ("mk", ticker.upper())
    hit = _mem.get(key)
    if hit and time.time() - hit[0] < 600:
        return hit[1]
    tk = yf.Ticker(ticker)
    try:
        info = tk.info
    except Exception:
        info = {}
    price = info.get("currentPrice") or info.get("regularMarketPrice")
    shares = info.get("sharesOutstanding")
    if not price:
        fi = tk.fast_info
        price, shares = fi.get("lastPrice"), shares or fi.get("shares")
    out = {"price": _num(price), "beta": _num(info.get("beta")), "info": info,
           "currency": info.get("currency"), "yf_shares": _num(shares)}
    _mem[key] = (time.time(), out)
    return out


def _shares(st, mk) -> float:
    so = st["shares_out"]
    if len(so):
        return float(so.iloc[-1])
    return mk["yf_shares"] or np.nan


def _pts(s: pd.Series, scale=1.0, digits=4):
    s = s.dropna()
    return [{"time": d.strftime("%Y-%m-%d"), "value": round(float(v) * scale, digits)} for d, v in s.items()]


# ---------------------------------------------------------------- VAL
def overview(ticker: str) -> dict:
    st = statements(ticker)
    mk = market(ticker)
    A, Q = _derive(st["A"], "A"), _derive(st["Q"], "Q")
    T = ttm_frame(Q)
    price, shares = mk["price"], _shares(st, mk)
    mcap = price * shares if price and shares else np.nan
    last = T.dropna(subset=["revenue"]).iloc[-1] if T["revenue"].notna().any() else A.iloc[-1]
    prev = T.dropna(subset=["revenue"]).iloc[-5] if T["revenue"].notna().sum() >= 5 else None
    bal = Q.iloc[-1]
    ev = mcap + (bal["debt"] or 0) - (bal["cash"] or 0) - (0 if pd.isna(bal["stinv"]) else bal["stinv"])

    def quality(r, eq_prev=None):
        if r is None:
            return {}
        ic = (r["debt"] or 0) + (r["equity"] or 0) - (r["cash"] or 0)
        nopat = r["opinc"] * (1 - 0.21)
        return {
            "gross_m": r["gross"] / r["revenue"] * 100, "op_m": r["opinc"] / r["revenue"] * 100,
            "net_m": r["netinc"] / r["revenue"] * 100, "fcf_m": r["fcf"] / r["revenue"] * 100,
            "roe": r["netinc"] / (r.get("equity_avg") if pd.notna(r.get("equity_avg")) else r["equity"]) * 100 if r["equity"] else np.nan,
            "roic": nopat / ic * 100 if ic and ic > 0 else np.nan,
            "cash_conv": r["fcf"] / r["netinc"] * 100 if r["netinc"] else np.nan,
            "nd_ebitda": r["netdebt"] / r["ebitda"] if r["ebitda"] else np.nan,
        }

    qn, qp = quality(last), quality(prev)
    growth = (last["revenue"] / prev["revenue"] - 1) * 100 if prev is not None else np.nan
    prev2 = T.dropna(subset=["revenue"]).iloc[-9] if T["revenue"].notna().sum() >= 9 else None
    growth_prev = (prev["revenue"] / prev2["revenue"] - 1) * 100 if prev2 is not None else np.nan
    qn.update(growth=growth, rule40=growth + qn.get("fcf_m", np.nan))
    if qp:
        qp.update(growth=growth_prev, rule40=growth_prev + qp.get("fcf_m", np.nan))

    def trend(df, n):
        d = df.dropna(subset=["revenue"]).iloc[-n:]
        g = df["revenue"].pct_change(4 if df is Q else 1) * 100
        return {
            "periods": [i.strftime("%Y-%m-%d") for i in d.index],
            "revenue": [_num(v / 1e9) for v in d["revenue"]], "growth": [_num(g.get(i)) for i in d.index],
            "gross_m": [_num(v) for v in d["gross"] / d["revenue"] * 100], "op_m": [_num(v) for v in d["opinc"] / d["revenue"] * 100],
            "net_m": [_num(v) for v in d["netinc"] / d["revenue"] * 100],
            "netinc": [_num(v / 1e9) for v in d["netinc"]], "eps": [_num(v) for v in d["eps"]],
            "fcf": [_num(v / 1e9) for v in d["fcf"]], "fcf_m": [_num(v) for v in d["fcf"] / d["revenue"] * 100],
        }

    clean = lambda d: {k: _num(v) for k, v in d.items()}
    return {
        "ticker": ticker.upper(), "name": st["name"], "price": price, "as_of": T.index[-1].strftime("%Y-%m-%d"),
        "multiples": clean({
            "pe": price / last["eps"] if last["eps"] and last["eps"] > 0 else np.nan,
            "ps": mcap / last["revenue"], "pb": mcap / bal["equity"] if bal["equity"] and bal["equity"] > 0 else np.nan,
            "ev_ebitda": ev / last["ebitda"] if last["ebitda"] and last["ebitda"] > 0 else np.nan,
            "ev_rev": ev / last["revenue"], "eps": last["eps"], "mcap": mcap, "ev": ev,
        }),
        "quality": clean(qn), "quality_prev": clean(qp),
        "annual": trend(A, 10), "quarterly": trend(Q, 12),
    }


# ---------------------------------------------------------------- FA
FA_ROWS = {
    "income": [("Revenue", "revenue"), ("Cost of revenue", "cogs"), ("Gross profit", "gross"), ("R&D", "rnd"), ("SG&A", "sga"),
               ("Operating income", "opinc"), ("Interest expense", "interest"), ("Pre-tax income", "pretax"), ("Income tax", "tax"),
               ("Net income", "netinc"), ("Diluted EPS", "eps"), ("Diluted shares", "dshares"), ("EBITDA", "ebitda")],
    "balance": [("Cash & equivalents", "cash"), ("Short-term investments", "stinv"), ("Receivables", "recv"), ("Inventory", "inventory"),
                ("Current assets", "curassets"), ("Total assets", "assets"), ("Current liabilities", "curliab"),
                ("Total debt", "debt"), ("Total liabilities", "liab"), ("Shareholders' equity", "equity"), ("Net debt", "netdebt")],
    "cashflow": [("Operating cash flow", "cfo"), ("Capital expenditure", "capex"), ("Free cash flow", "fcf"), ("D&A", "da"),
                 ("Stock-based comp", "sbc"), ("Investing cash flow", "cfi"), ("Financing cash flow", "cff"),
                 ("Dividends paid", "divpaid"), ("Buybacks", "buyback")],
}


def financials(ticker: str, freq: str = "annual") -> dict:
    st = statements(ticker)
    df = _derive(st["A"] if freq == "annual" else st["Q"], freq).dropna(how="all")
    df = df.iloc[-10:] if freq == "annual" else df.iloc[-12:]
    per_share = {"eps"}
    tables = {}
    for name, rows in FA_ROWS.items():
        tables[name] = [{"label": lab, "key": k, "values": [
            _num(v if k in per_share else (v / 1e6 if pd.notna(v) else None)) for v in df[k]]} for lab, k in rows]
    return {"ticker": ticker.upper(), "name": st["name"], "freq": freq,
            "periods": [i.strftime("%Y-%m-%d") for i in df.index], "tables": tables,
            "source": "SEC EDGAR XBRL company facts (10-K / 10-Q). $ millions except per-share."}


# ---------------------------------------------------------------- DVD
def dividends(ticker: str) -> dict:
    tk = yf.Ticker(ticker)
    dv = tk.dividends
    hist = tk.history(period="max", auto_adjust=False)
    if hist.empty:
        raise ValueError(f"No price data for {ticker}")
    hist.index = pd.to_datetime(hist.index).tz_localize(None)
    price = float(hist["Close"].dropna().iloc[-1])
    out = {"ticker": ticker.upper(), "price": price, "pays": bool(len(dv))}
    if not len(dv):
        return out
    dv.index = pd.to_datetime(dv.index).tz_localize(None)
    ttm = dv[dv.index > dv.index[-1] - pd.Timedelta(days=365)].sum()
    annual = dv.groupby(dv.index.year).sum()
    this_year = date.today().year
    full = annual[annual.index < this_year]
    cagr = lambda n: _num(((full.iloc[-1] / full.iloc[-1 - n]) ** (1 / n) - 1) * 100) if len(full) > n and full.iloc[-1 - n] > 0 else None
    # streak: consecutive calendar years whose typical (median) payment beat the prior year's
    # (per-payment amounts avoid false breaks when a payment slips across a year boundary)
    top = dv.groupby(dv.index.year).median()   # median resists bad data points
    top = top[top.index <= this_year]
    streak = 0
    for i in range(len(top) - 1, 0, -1):
        if top.iloc[i] > top.iloc[i - 1] * 1.0001:
            streak += 1
        elif top.index[i] == this_year:
            continue      # current year may not have had its raise yet
        else:
            break
    # trailing yield through time (TTM dividends / price), monthly
    m = hist["Close"].resample("ME").last()
    ttm_series = dv.rolling("365D").sum().reindex(m.index, method="ffill")
    yld = (ttm_series / m * 100).dropna()
    try:
        st = statements(ticker)
        A = _derive(st["A"], "A")
        payout_eps = _num(ttm / float(ttm_frame(_derive(st["Q"], "Q"))["eps"].dropna().iloc[-1]) * 100)
        fcf_cov = A[["fcf", "divpaid"]].dropna().iloc[-5:]
        coverage = [{"year": i.strftime("%Y"), "fcf": _num(r.fcf / 1e6), "div": _num(abs(r.divpaid) / 1e6),
                     "ratio": _num(r.fcf / abs(r.divpaid)) if r.divpaid else None} for i, r in fcf_cov.iterrows()]
    except Exception:
        payout_eps, coverage = None, []
    out.update({
        "ttm_dps": _num(ttm), "yield": _num(ttm / price * 100), "payout_eps": payout_eps,
        "cagr": {"1Y": cagr(1), "3Y": cagr(3), "5Y": cagr(5), "10Y": cagr(10)}, "streak": streak,
        "annual": [{"year": int(y), "dps": _num(v), "partial": int(y) == this_year} for y, v in annual.iloc[-25:].items()],
        "payments": [{"date": d.strftime("%Y-%m-%d"), "amount": _num(v)} for d, v in dv.iloc[-12:][::-1].items()],
        "yield_series": _pts(yld[yld.index >= yld.index[-1] - pd.Timedelta(days=365 * 15)], 1, 3),
        "coverage": coverage,
    })
    return out


# ---------------------------------------------------------------- CF
def filings(ticker: str) -> dict:
    cik, title = cik_of(ticker)
    j = _get_json(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", CACHE / f"sec_subs_{cik}.json", 3 * 3600)
    r = j["filings"]["recent"]
    rows = []
    for i in range(len(r["form"])):
        acc = r["accessionNumber"][i].replace("-", "")
        doc = r["primaryDocument"][i]
        rows.append({"form": r["form"][i], "filed": r["filingDate"][i], "period": r["reportDate"][i],
                     "desc": r["primaryDocDescription"][i] or "", "items": r.get("items", [""] * len(r["form"]))[i],
                     "url": f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{doc}" if doc else
                            f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/"})
    return {"ticker": ticker.upper(), "name": j.get("name", title), "cik": cik, "sic": j.get("sicDescription"),
            "fiscal_year_end": j.get("fiscalYearEnd"), "exchange": ", ".join(j.get("exchanges") or []),
            "filings": rows,
            "edgar": f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik}&type=&dateb=&owner=include&count=40"}


# ---------------------------------------------------------------- DCF / SOTP inputs
def dcf_inputs(ticker: str) -> dict:
    st = statements(ticker)
    mk = market(ticker)
    A = _derive(st["A"], "A").dropna(subset=["revenue"]).iloc[-5:]
    Q = _derive(st["Q"], "Q")
    T = ttm_frame(Q)
    bal = Q.iloc[-1]
    shares = _shares(st, mk)
    # change in net working capital (operating): (current assets − cash − ST inv) − (current liabilities − current debt)
    nwc = (A["curassets"] - A["cash"].fillna(0) - A["stinv"].fillna(0)) - (A["curliab"] - A["ltdebt_c"].fillna(0) - A["stdebt"].fillna(0))
    hist = []
    for i, (d, r) in enumerate(A.iterrows()):
        tax_rate = r["tax"] / r["pretax"] if r["pretax"] and r["pretax"] > 0 else np.nan
        hist.append({"year": d.strftime("%Y"), "end": d.strftime("%Y-%m-%d"),
                     "revenue": _num(r["revenue"] / 1e6), "ebit": _num(r["opinc"] / 1e6), "taxes": _num(r["tax"] / 1e6),
                     "tax_rate": _num(tax_rate * 100), "da": _num(r["da"] / 1e6), "capex": _num(r["capex"] / 1e6),
                     "dnwc": _num((nwc.iloc[i] - nwc.iloc[i - 1]) / 1e6) if i > 0 else None})
    last = A.iloc[-1]
    rates = data.fixed_income()
    rf = next((r["yield"] for r in rates["table"] if r["tenor"] == "10 Yr"), 4.5)
    tax_eff = [h["tax_rate"] for h in hist if h["tax_rate"] is not None and 0 < h["tax_rate"] < 40]
    cost_debt = (abs(last["interest"]) / last["debt"] * 100) if last["debt"] and pd.notna(last["interest"]) else rf + 1
    ttm = T.dropna(subset=["revenue"]).iloc[-1] if T["revenue"].notna().any() else last
    return {
        "ticker": ticker.upper(), "name": st["name"], "price": mk["price"], "shares_m": _num(shares / 1e6),
        "debt_m": _num(bal["debt"] / 1e6), "cash_m": _num(((bal["cash"] or 0) + (0 if pd.isna(bal["stinv"]) else bal["stinv"])) / 1e6),
        "balance_date": Q.index[-1].strftime("%Y-%m-%d"),
        "beta": mk["beta"] or 1.0, "rf": rf, "erp": 5.0, "cost_debt": _num(min(max(cost_debt, 2), 15)),
        "tax_rate": _num(np.median(tax_eff)) if tax_eff else 21.0,
        "ttm": {"revenue": _num(ttm["revenue"] / 1e6), "ebitda": _num(ttm["ebitda"] / 1e6), "ebit": _num(ttm["opinc"] / 1e6),
                "netinc": _num(ttm["netinc"] / 1e6), "fcf": _num(ttm["fcf"] / 1e6)},
        "hist": hist,
    }


# ---------------------------------------------------------------- RV
def peers(ticker: str, extra: list[str] | None = None) -> dict:
    t = ticker.upper()
    cons = data.constituents().set_index("symbol")
    peer_syms = []
    sub = sector = None
    if t in cons.index:
        sub, sector = cons.loc[t, "sub"], cons.loc[t, "sector"]
        same = cons[cons["sub"] == sub].index.tolist()
        if len(same) < 5:
            same += [s for s in cons[cons["sector"] == sector].index if s not in same]
        peer_syms = [s for s in same if s != t]
    else:
        info = yf.Ticker(t).info
        sub = info.get("industry")
        try:
            import markets_ext
            sc = markets_ext.screener()
            ind = sc.loc[t, "industry"] if t in sc.index else None
            if ind:
                peer_syms = sc[(sc["industry"] == ind) & (sc.index != t)].sort_values("cap", ascending=False).index.tolist()
        except Exception:
            pass
    if extra:
        peer_syms = [s.upper() for s in extra if s.strip()] + [s for s in peer_syms if s not in extra]
    caps = {}
    try:
        import markets_ext
        sc = markets_ext.screener()["cap"]
        caps = {s: sc.get(s, 0) for s in peer_syms}
    except Exception:
        pass
    if not extra:
        peer_syms = sorted(peer_syms, key=lambda s: -(caps.get(s) or 0))[:10]
    syms = [t] + peer_syms[:14]

    def one(s):
        try:
            i = yf.Ticker(s).info
        except Exception:
            return None
        g = lambda k, m=1: _num(i.get(k) * m) if i.get(k) is not None else None
        return {"symbol": s, "name": i.get("shortName") or s, "mcap": g("marketCap"), "price": g("currentPrice") or g("regularMarketPrice"),
                "pe": g("trailingPE"), "fpe": g("forwardPE"), "peg": g("trailingPegRatio"), "ps": g("priceToSalesTrailing12Months"),
                "pb": g("priceToBook"), "ev_ebitda": g("enterpriseToEbitda"), "ev_rev": g("enterpriseToRevenue"),
                "gross_m": g("grossMargins", 100), "op_m": g("operatingMargins", 100), "net_m": g("profitMargins", 100),
                "rev_g": g("revenueGrowth", 100), "roe": g("returnOnEquity", 100), "div_y": g("dividendYield"),
                "y1": g("52WeekChange", 100), "beta": g("beta")}

    with ThreadPoolExecutor(8) as ex:
        rows = [r for r in ex.map(one, syms) if r]
    return {"ticker": t, "sub": sub, "sector": sector, "rows": rows}
