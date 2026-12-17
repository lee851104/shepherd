"use strict";
/* Static (GitHub Pages) mode: answers the same /api/* requests as server.py, from JSON files that
   build_static.py writes under data/.  Technicals are computed here from price history,
   mirroring data.relative_strength / data.ticker_technicals. */

const SDATA = "data/";
const _sCache = new Map();
const fileOf = (sym) => sym.toUpperCase().replace(/\^/g, "_");
const NOT_LISTED = (sym) => new Error(`${sym} 不在網站收錄範圍內。網站版收錄 S&P 500、那斯達克 100 成分股與常見 ETF（約 580 檔），每小時更新；想查任意代號請在自己電腦執行 python server.py。`);

async function sJson(path, missing) {
  if (_sCache.has(path)) return _sCache.get(path);
  const p = fetch(SDATA + path).then((r) => {
    if (!r.ok) throw missing || new Error(`資料檔不存在：${path}`);
    return r.json();
  });
  _sCache.set(path, p);
  p.catch(() => _sCache.delete(path));
  return p;
}

// ---------------------------------------------------------------- math helpers (pandas equivalents)
function rollMean(x, n) {
  const out = new Array(x.length).fill(null);
  let sum = 0, cnt = 0;
  for (let i = 0; i < x.length; i++) {
    sum += x[i]; cnt++;
    if (cnt > n) { sum -= x[i - n]; cnt--; }
    if (cnt === n) out[i] = sum / n;
  }
  return out;
}
function rollStd(x, n) {      // sample std (ddof = 1), like pandas
  const out = new Array(x.length).fill(null);
  for (let i = n - 1; i < x.length; i++) {
    let m = 0;
    for (let j = i - n + 1; j <= i; j++) m += x[j];
    m /= n;
    let v = 0;
    for (let j = i - n + 1; j <= i; j++) v += (x[j] - m) ** 2;
    out[i] = Math.sqrt(v / (n - 1));
  }
  return out;
}
function ema(x, n) {          // ewm(span=n, adjust=False)
  const a = 2 / (n + 1), out = [];
  x.forEach((v, i) => out.push(i === 0 ? v : a * v + (1 - a) * out[i - 1]));
  return out;
}
const pts = (dates, vals, from, digits) => {
  const out = [];
  for (let i = from; i < dates.length; i++) if (vals[i] != null && isFinite(vals[i])) out.push({ time: dates[i], value: +vals[i].toFixed(digits) });
  return out;
};
const PERIOD_DAYS = { "6M": 126, "1Y": 252, "2Y": 504, "3Y": 756, "5Y": 1260, "10Y": 2520 };

async function sHist(sym) {
  const s = sym.toUpperCase();
  const list = await sJson("symbols.json");
  if (!list.includes(s)) throw NOT_LISTED(s);
  return sJson(`hist/${fileOf(s)}.json`, NOT_LISTED(s));
}

async function sRS(num, den, period) {
  const [A, B] = await Promise.all([sHist(num), sHist(den)]);
  const bm = new Map(B.d.map((d, i) => [d, B.c[i]]));
  const dates = [], ratio = [];
  A.d.forEach((d, i) => { const b = bm.get(d); if (b && A.c[i] != null) { dates.push(d); ratio.push(A.c[i] / b); } });
  if (ratio.length < 30) throw new Error("兩檔共同交易日太少，無法計算");
  const ma60 = rollMean(ratio, 60), ma200 = rollMean(ratio, 200);
  const e17 = ema(ratio, 17), e8 = ema(ratio, 8);
  const m = e8.map((v, i) => v - e17[i]), sig = ema(m, 9);
  const n = PERIOD_DAYS[period] || 252, from = ratio.length - Math.min(n, ratio.length);
  return {
    num: num.toUpperCase(), den: den.toUpperCase(), as_of: dates.at(-1),
    ratio: pts(dates, ratio, from, 5), ma60: pts(dates, ma60, from, 5), ma200: pts(dates, ma200, from, 5),
    macd: pts(dates, m, from, 5), signal: pts(dates, sig, from, 5), hist: pts(dates, m.map((v, i) => v - sig[i]), from, 5),
  };
}

async function sTicker(sym, mas, slopeWin, period) {
  const H = await sHist(sym);
  const idx = H.c.map((v, i) => i).filter((i) => H.c[i] != null);
  const d = idx.map((i) => H.d[i]), c = idx.map((i) => H.c[i]), o = idx.map((i) => H.o[i] ?? H.c[i]),
        hi = idx.map((i) => H.h[i] ?? H.c[i]), lo = idx.map((i) => H.l[i] ?? H.c[i]), v = idx.map((i) => H.v[i] || 0);
  const L = c.length, n = PERIOD_DAYS[period] || 1260, from = L - Math.min(n, L);
  const smas = {}, slopes = {};
  for (const m of mas) {
    const s = rollMean(c, m);
    smas[m] = s;
    slopes[m] = s.map((x, i) => (i >= slopeWin && x != null && s[i - slopeWin] ? ((x / s[i - slopeWin]) ** (1 / slopeWin) - 1) * 100 : null));
  }
  const sma200 = rollMean(c, 200), sd200 = rollStd(c, 200);
  const z = c.map((x, i) => (sma200[i] != null && sd200[i] ? (x - sma200[i]) / sd200[i] : null));
  const lastDate = new Date(d[L - 1] + "T00:00:00Z");
  const yearFrom = new Date(lastDate - 365 * 86400000).toISOString().slice(0, 10);
  let hi52 = -Infinity, lo52 = Infinity;
  for (let i = 0; i < L; i++) if (d[i] >= yearFrom) { hi52 = Math.max(hi52, hi[i]); lo52 = Math.min(lo52, lo[i]); }
  const prev20 = v.slice(-21, -1), avgV = prev20.reduce((a, b) => a + b, 0) / (prev20.length || 1);
  const s200 = sma200.filter((x) => x != null);
  const r2 = (x) => (x == null || !isFinite(x) ? null : x);
  const stats = {
    price: c[L - 1], day: (c[L - 1] / c[L - 2] - 1) * 100, hi52, lo52,
    relvol: avgV ? v[L - 1] / avgV : null,
    smas: Object.fromEntries(mas.map((m) => [String(m), r2(smas[m][L - 1])])),
    dist200: s200.length ? (c[L - 1] / s200.at(-1) - 1) * 100 : null,
    z: r2(z[L - 1]),
    slope200: s200.length > slopeWin ? ((s200.at(-1) / s200.at(-1 - slopeWin)) ** (252 / slopeWin) - 1) * 100 : null,
  };
  const ohlc = [];
  for (let i = from; i < L; i++) ohlc.push({ time: d[i], open: o[i], high: hi[i], low: lo[i], close: c[i] });
  return {
    symbol: sym.toUpperCase(), as_of: d[L - 1], stats, ohlc,
    smas: Object.fromEntries(mas.map((m) => [String(m), pts(d, smas[m], from, 4)])),
    slopes: Object.fromEntries(mas.map((m) => [String(m), pts(d, slopes[m], from, 4)])),
    z: pts(d, z, from, 3),
  };
}

// ---------------------------------------------------------------- status (market clock is computed here)
function sStatus() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((p) => [p.type, p.value]));
  const t = (+parts.hour % 24) * 60 + +parts.minute, wk = ["Sat", "Sun"].includes(parts.weekday);
  const state = wk ? "CLOSED" : t >= 570 && t < 960 ? "OPEN" : t >= 240 && t < 570 ? "PRE-MARKET" : t >= 960 && t < 1200 ? "AFTER HOURS" : "CLOSED";
  return sJson("status.json").then((s) => ({ state, ny_time: `${parts.year}-${parts.month}-${parts.day} ${String(+parts.hour % 24).padStart(2, "0")}:${parts.minute} ET`, built_at: s.built_at }))
    .catch(() => ({ state, ny_time: "" }));
}

// ---------------------------------------------------------------- company
async function sCompany(kind, t, q) {
  const idx = await sJson("company/index.json", new Error("個股資料尚未產生，請稍後再試。"));
  if (!idx.tickers.includes(t)) throw new Error(`${t} 不在網站收錄範圍內。網站版的個股頁收錄 S&P 500 與那斯達克 100 成分股（每天更新一次）；想查其他美股請在自己電腦執行 python server.py。`);
  if (kind === "peers") return sPeers(t, (q.get("peers") || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean));
  const file = kind === "financials" ? `financials-${q.get("freq") || "annual"}` : kind;
  return sJson(`company/${fileOf(t)}/${file}.json`, new Error(`${t} 沒有這一頁的資料（可能是資料來源缺漏）。`));
}

async function sPeers(t, extra) {
  const rows = await sJson("company/peers.json");
  const by = new Map(rows.map((r) => [r.symbol, r]));
  const me = by.get(t);
  if (!me) throw new Error(`${t} 沒有同業比較資料`);
  let peers = [];
  if (me.sub) {
    peers = rows.filter((r) => r.sub === me.sub && r.symbol !== t).map((r) => r.symbol);
    if (peers.length < 4) peers.push(...rows.filter((r) => r.sector === me.sector && r.symbol !== t && !peers.includes(r.symbol)).map((r) => r.symbol));
  }
  const cap = (s) => by.get(s)?.mcap || 0;
  if (extra.length) peers = [...extra, ...peers.filter((s) => !extra.includes(s))];
  else peers = peers.sort((a, b) => cap(b) - cap(a)).slice(0, 10);
  const syms = [t, ...peers.slice(0, 14)];
  return { ticker: t, sub: me.sub, sector: me.sector, rows: syms.map((s) => by.get(s)).filter(Boolean) };
}

// ---------------------------------------------------------------- router
async function staticApi(path) {
  const u = new URL(path, location.origin), q = u.searchParams, p = u.pathname.replace(/^\/api\//, "");
  switch (p) {
    case "status": return sStatus();
    case "markets": case "fixed-income": case "macro": return sJson(`${p}.json`);
    case "heatmap": return sJson(`heatmap-${q.get("index") || "spx"}.json`);
    case "rrg": {
      const d = structuredClone(await sJson(`rrg/${q.get("level")}-${q.get("weighting")}-${q.get("lookback")}.json`));
      const min = Math.max(1, +q.get("min_names") || 1);
      d.groups = d.groups.filter((g) => g.n >= min);
      const keep = new Set(d.groups.map((g) => g.group));
      d.rs_lines = Object.fromEntries(Object.entries(d.rs_lines).filter(([k]) => keep.has(k)));
      return d;
    }
    case "quotes": {
      const all = await sJson("quotes.json");
      return Object.fromEntries((q.get("symbols") || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).map((s) => [s, all[s] ?? null]));
    }
    case "rs": return sRS(q.get("num"), q.get("den"), q.get("period"));
    case "ticker": {
      const mas = (q.get("mas") || "20,50,200").split(",").map((x) => parseInt(x)).filter((x) => x > 0 && x <= 400);
      return sTicker(q.get("symbol"), mas.length ? mas : [20, 50, 200], Math.max(1, parseInt(q.get("slope")) || 5), q.get("period") || "5Y");
    }
  }
  const m = p.match(/^company\/(\w+)$/);
  if (m) return sCompany(m[1], (q.get("t") || "").toUpperCase(), q);
  throw new Error("網站版不支援這個查詢");
}
