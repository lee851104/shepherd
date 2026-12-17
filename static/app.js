/* Meridian Markets — front end. Vanilla JS + TradingView lightweight-charts. */
"use strict";

/* Colours are theme-dependent: read C.* at draw time (never cache). */
const PALETTES = {
  light: { bg: "#ffffff", grid: "#eef1f5", text: "#627084", line: "#e2e6ec", strong: "#1b2433", faint: "#95a0b0", panel2: "#f8f9fb",
           accent: "#2456d3", blue: "#2f6fe4", grey: "#8792a2", purple: "#7c4dd6", teal: "#0f8fa8", amber: "#c77700",
           green: "#12875f", red: "#d23c45" },
  dark:  { bg: "#151a22", grid: "#1e2530", text: "#95a1b3", line: "#262e3a", strong: "#e4e9f0", faint: "#677386", panel2: "#1a2029",
           accent: "#6a9bff", blue: "#6a9bff", grey: "#8792a2", purple: "#b48cf2", teal: "#4fc1d8", amber: "#f0b14a",
           green: "#34c38f", red: "#f2606a" },
};
const C = {};
const Prefs = {
  theme: () => localStorage.getItem("mm.theme") || "light",
  colors: () => localStorage.getItem("mm.colors") || "us",   // us = 綠漲紅跌, tw = 紅漲綠跌
};
function applyTheme() {
  const theme = Prefs.theme(), P = PALETTES[theme];
  Object.assign(C, P);
  const tw = Prefs.colors() === "tw";
  C.up = tw ? P.red : P.green;          // C.up / C.down = direction colours (follow the user's convention)
  C.down = tw ? P.green : P.red;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.removeProperty("--up"); root.style.removeProperty("--down"); root.style.removeProperty("--up-soft"); root.style.removeProperty("--down-soft");
  if (tw) {
    const base = getComputedStyle(root);
    const [u, d, us, ds] = ["--up", "--down", "--up-soft", "--down-soft"].map((v) => base.getPropertyValue(v).trim());
    root.style.setProperty("--up", d); root.style.setProperty("--down", u);
    root.style.setProperty("--up-soft", ds); root.style.setProperty("--down-soft", us);
  }
  const tb = document.getElementById("theme-btn"), cb = document.getElementById("color-btn");
  if (tb) tb.textContent = theme === "light" ? "☾ 深色" : "☀ 亮色";
  if (cb) cb.innerHTML = tw ? `<span style="color:var(--up)">紅漲</span><span style="color:var(--down)">綠跌</span>` : `<span style="color:var(--up)">綠漲</span><span style="color:var(--down)">紅跌</span>`;
}
/** hex colour + alpha → rgba() */
const alpha = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
applyTheme();
const LC = window.LightweightCharts;
const app = document.getElementById("app");
let charts = [];
const PAGES = {};    // filled by static/pages/*.js          // live chart instances; disposed on page change

// ------------------------------------------------------------------ utils
const $ = (sel, root = document) => root.querySelector(sel);
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (v, d = 2) => (v == null ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
const money = (v, d = 2) => (v == null ? "—" : "$" + fmt(v, d));
const sgn = (v, d = 2, suf = "%") => (v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), d) + suf);
const cls = (v) => (v == null || v === 0 ? "muted" : v > 0 ? "up" : "down");
const pctCell = (v, d = 2, suf = "%") => `<td class="n ${cls(v)}">${sgn(v, d, suf)}</td>`;
const info = (text) => `<span class="info" data-tip="${esc(text)}">i</span>`;

async function api(path) {
  if (window.MM_STATIC) return staticApi(path);     // GitHub Pages build: pre-generated JSON (static-api.js)
  const r = await fetch(path);
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  return r.json();
}

function disposeCharts() { charts.forEach((c) => { try { c.remove(); } catch (_) {} }); charts = []; }

// colour for 0..100 breadth cells: 0 = down colour, 50 = neutral, 100 = up colour
function heat(v) {
  if (v == null) return "";
  const t = Math.max(0, Math.min(1, v / 100));
  return `color: ${t >= 0.5 ? mixHex(C.text, C.up, (t - 0.5) * 2) : mixHex(C.text, C.down, (0.5 - t) * 2)}; font-weight: 600`;
}
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// tooltips for (i) icons
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-tip]");
  const tip = $("#tip");
  if (!el) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  tip.style.left = Math.min(r.left, innerWidth - 340) + "px";
  tip.style.top = r.bottom + 6 + "px";
});

// ------------------------------------------------------------------ charts
function makeChart(el, height, opts = {}) {
  const chart = LC.createChart(el, {
    height, autoSize: false, width: el.clientWidth,
    layout: { background: { color: C.bg }, textColor: C.text, fontFamily: "Inter, 'Noto Sans TC', system-ui, sans-serif", fontSize: 11 },
    grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
    rightPriceScale: { borderColor: C.line, minimumWidth: 72 },
    timeScale: { borderColor: C.line, timeVisible: false },
    crosshair: { mode: LC.CrosshairMode.Normal },
    localization: { locale: "en-US", dateFormat: "yyyy-MM-dd" },
    handleScroll: true, handleScale: true,
    ...opts,
  });
  new ResizeObserver(() => { if (el.clientWidth) chart.applyOptions({ width: el.clientWidth }); }).observe(el);
  charts.push(chart);
  return chart;
}

/** Floating legend that follows the crosshair. series: [{s, name, color, fmt}] */
function attachLegend(chart, el, series) {
  const box = h(`<div class="chart-legend"></div>`);
  el.appendChild(box);
  chart.subscribeCrosshairMove((p) => {
    if (!p.time || !p.point || p.point.x < 0) { box.style.display = "none"; return; }
    let rows = "";
    for (const it of series) {
      const d = p.seriesData.get(it.s);
      if (!d) continue;
      const v = d.value ?? d.close;
      rows += `<div><i style="background:${it.color}"></i>${it.name}: ${it.fmt ? it.fmt(v, d) : fmt(v, 3)}</div>`;
    }
    const t = typeof p.time === "string" ? p.time : `${p.time.year}-${String(p.time.month).padStart(2, "0")}-${String(p.time.day).padStart(2, "0")}`;
    box.innerHTML = `<div class="d">${t}</div>${rows}`;
    box.style.display = "block";
  });
}

function addDate(dateStr, unit, n) {
  const d = new Date(dateStr + "T00:00:00Z");
  if (unit === "M") d.setUTCMonth(d.getUTCMonth() - n);
  if (unit === "Y") d.setUTCFullYear(d.getUTCFullYear() - n);
  return d.toISOString().slice(0, 10);
}

/** Range buttons (1M 3M … MAX, LOG). Sets the visible window on one or more synced charts. */
function rangeBar(el, chartList, firstDate, lastDate, ranges, initial, withLog = true) {
  el.innerHTML = "";
  const apply = (r) => {
    let from = firstDate;
    if (r === "YTD") from = lastDate.slice(0, 4) + "-01-01";
    else if (r !== "MAX") from = addDate(lastDate, r.slice(-1), parseInt(r));
    if (from < firstDate) from = firstDate;
    chartList.forEach((c) => c.timeScale().setVisibleRange({ from, to: lastDate }));
  };
  for (const r of ranges) {
    const b = h(`<button>${r}</button>`);
    b.onclick = () => { el.querySelectorAll("button.rg").forEach((x) => x.classList.remove("on")); b.classList.add("on"); apply(r); };
    b.classList.add("rg");
    if (r === initial) b.classList.add("on");
    el.appendChild(b);
  }
  if (withLog) {
    const lb = h(`<button title="對數刻度：長期走勢看「百分比」變化更公平">對數</button>`);
    lb.onclick = () => {
      lb.classList.toggle("on");
      chartList[0].priceScale("right").applyOptions({ mode: lb.classList.contains("on") ? LC.PriceScaleMode.Logarithmic : LC.PriceScaleMode.Normal });
    };
    el.appendChild(h(`<span class="sep"></span>`));
    el.appendChild(lb);
  }
  requestAnimationFrame(() => apply(initial));
}

/** Keep the time axes of several charts in sync (e.g. price + sub-indicators). */
function syncCharts(list) {
  let busy = false;
  list.forEach((c) => c.timeScale().subscribeVisibleLogicalRangeChange((r) => {
    if (busy || !r) return;
    busy = true;
    list.forEach((o) => { if (o !== c) o.timeScale().setVisibleLogicalRange(r); });
    busy = false;
  }));
}

function sparkline(values, w = 90, hgt = 22) {
  if (!values || values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${hgt - ((v - min) / span) * hgt}`).join(" ");
  const col = values[values.length - 1] >= values[0] ? C.up : C.down;
  return `<svg width="${w}" height="${hgt}"><polyline fill="none" stroke="${col}" stroke-width="1.2" points="${pts}"/></svg>`;
}

// ------------------------------------------------------------------ status bar
async function refreshStatus() {
  try {
    const s = await api("/api/status");
    const zh = { OPEN: "美股交易中", CLOSED: "美股已收盤", "PRE-MARKET": "美股盤前", "AFTER HOURS": "美股盤後" };
    $("#status-text").textContent = zh[s.state] || s.state;
    $("#status-dot").className = "dot " + (s.state === "OPEN" ? "open" : s.state === "CLOSED" ? "" : "ext");
    $("#status-text").parentElement.title = "紐約時間 " + s.ny_time;
    if (s.built_at) {
      const t = new Date(s.built_at);
      const ago = Math.round((Date.now() - t) / 60000);
      $("#status-text").textContent += ` · 資料更新 ${ago < 60 ? ago + " 分鐘前" : Math.round(ago / 60) + " 小時前"}`;
      $("#status-text").parentElement.title += `\n資料更新時間：${t.toLocaleString("zh-TW", { hour12: false })}（網站每小時自動更新，非即時報價）`;
    }
  } catch (_) {}
}

// ================================================================== router
// [group, [[id, code, 中文名稱, English]]]
const NAV = [
  ["市場", [["markets", "MKT", "大盤總覽", "Markets"], ["technicals", "GP", "技術分析", "Technicals"], ["heatmap", "IMAP", "漲跌熱力圖", "Heat Map"],
            ["rrg", "RRG", "類股輪動", "Sector Rotation"], ["rebal", "REBAL", "投資組合再平衡", "Rebalancing"]]],
  ["總經與利率", [["fixed-income", "YCRV", "債券與利率", "Fixed Income"], ["macro", "MACRO", "總體經濟", "Macro"]]],
  ["個股研究", [["val", "VAL", "估值與體質", "Valuation & Quality"], ["rv", "RV", "同業比較", "Relative Value"], ["fa", "FA", "財務報表", "Financials"],
               ["dvd", "DVD", "股利", "Dividends"], ["cf", "CF", "公告與申報", "SEC Filings"], ["dcf", "DCF", "現金流折現估值", "DCF"], ["sotp", "SOTP", "分部加總估值", "Sum of the Parts"]]],
];
const COMPANY_PAGES = new Set(NAV[2][1].map((x) => x[0]));

/** Ticker shared by all company pages (remembered between visits). */
const Company = {
  get() { return (localStorage.getItem("mm.ticker") || "AAPL").toUpperCase(); },
  set(t) { localStorage.setItem("mm.ticker", t.toUpperCase()); updateNavLabel(); },
};

function buildNav() {
  $("#nav-menu").innerHTML = NAV.map(([grp, items]) => `<div class="nav-grp">${grp}</div>` +
    items.map(([id, code, zh, en]) => `<a href="#${id}" data-page="${id}"><span class="code">${code}</span><span>${zh}<span class="en">${en}</span></span></a>`).join("")).join("") +
    `<div class="side-foot">資料：Yahoo、SEC EDGAR、FRED、美國財政部。<br>僅供學習研究，不構成投資建議。</div>`;
}
function currentPage() { return location.hash.slice(1).split("?")[0] || "markets"; }
function updateNavLabel() {
  const id = currentPage();
  const item = NAV.flatMap((g) => g[1]).find((x) => x[0] === id);
  $("#nav-label").innerHTML = (item ? `${item[2]}<small>${item[3]}</small>` : esc(id)) + (COMPANY_PAGES.has(id) ? ` <small>· ${esc(Company.get())}</small>` : "");
}

// GICS sector names → Chinese (Taiwan usage)
const SECTOR_ZH = {
  "Information Technology": "資訊科技", "Technology": "資訊科技", "Health Care": "醫療保健", "Healthcare": "醫療保健", "Financials": "金融", "Financial Services": "金融",
  "Consumer Discretionary": "非必需消費", "Consumer Cyclical": "非必需消費", "Communication Services": "通訊服務", "Industrials": "工業",
  "Consumer Staples": "必需消費", "Consumer Defensive": "必需消費", "Energy": "能源", "Utilities": "公用事業", "Real Estate": "房地產",
  "Materials": "原物料", "Basic Materials": "原物料",
};
const sectorZh = (name) => SECTOR_ZH[name] || name;

// ------------------------------------------------------------------ explanation helpers (shared by all pages)
/** Panel title: Chinese first, English term small. */
const T = (zh, en) => `${zh}${en ? ` <span class="en">${en}</span>` : ""}`;
/** Page header: title + one-line plain-language intro + optional collapsible "how to read" (array of strings). */
function pageHead(zh, en, lede, howto) {
  return `<div class="phead"><h1 class="page">${zh}<small>${en}</small></h1>${lede ? `<p class="lede">${lede}</p>` : ""}</div>` +
    (howto && howto.length ? `<details class="howto"><summary>新手看這裡：這頁怎麼看？</summary><ul>${howto.map((x) => `<li>${x}</li>`).join("")}</ul></details>` : "");
}
/** "重點解讀" box. items: [{tone: "up"|"down"|"warn"|"", text}] — text may contain HTML. Plain strings are neutral. */
function insight(items, title = "重點解讀", disc = "依目前數據自動產生的白話說明，僅供參考，不是投資建議。") {
  const li = items.filter(Boolean).map((x) => (typeof x === "string" ? { text: x } : x));
  if (!li.length) return "";
  return `<div class="insight"><div class="ih">💡 ${title}</div><ul>${li.map((x) => `<li class="${x.tone || ""}">${x.text}</li>`).join("")}</ul>${disc ? `<div class="disc">${disc}</div>` : ""}</div>`;
}
/** Tone for a value where higher is good (or bad when inverse). */
const toneOf = (v, inverse = false) => (v == null || v === 0 ? "" : (v > 0) !== inverse ? "up" : "down");
/** Word for direction: 上漲 / 下跌 */
const updown = (v, up = "上漲", down = "下跌") => (v >= 0 ? up : down);

/** Standard ticker bar used at the top of each company page.  title / subtitle = Chinese title, English name; lede = intro. */
function companyBar(title, subtitle, onLoad, lede, howto) {
  app.innerHTML = pageHead(title, subtitle || "", lede, howto) + `
    <div class="panel"><div class="controls"><div class="field"><label>股票代號（美股）${info("輸入美股代號，例如 AAPL（蘋果）、NVDA（輝達）、KO（可口可樂）。\n七個個股頁面共用同一個代號。")}</label><input id="co-sym" class="sym" value="${esc(Company.get())}"></div>
      <button class="btn" id="co-load">查詢</button><div class="msg" id="co-msg"></div></div></div>
    <div id="co-body"></div>`;
  const go = async () => {
    const t = $("#co-sym").value.trim().toUpperCase();
    if (!t) return;
    const msg = $("#co-msg");
    msg.className = "msg"; msg.textContent = "載入中…";
    try { await onLoad(t, $("#co-body"), msg); Company.set(t); updateNavLabel(); }
    catch (e) { msg.className = "msg err"; msg.textContent = e.message; }
  };
  $("#co-load").onclick = go;
  $("#co-sym").addEventListener("keydown", (e) => e.key === "Enter" && go());
  go();
}

// A slow page that finishes after the user has moved on would overwrite the new page,
// so when a stale load completes (and nothing else is loading) the current page is drawn again.
let routeSeq = 0, routePending = 0;
async function route() {
  const seq = ++routeSeq;
  routePending++;
  const name = currentPage();
  const page = PAGES[name] || PAGES.markets;
  disposeCharts();
  updateNavLabel();
  document.querySelectorAll("#nav-menu a").forEach((a) => a.classList.toggle("active", a.dataset.page === name));
  document.body.classList.remove("nav-open");
  window.scrollTo(0, 0);
  try { await page(); }
  catch (e) { if (seq === routeSeq) app.innerHTML = `<div class="err-box">載入失敗：${esc(e.message)}</div>`; }
  finally {
    routePending--;
    if (seq !== routeSeq && routePending === 0) route();
  }
}

function boot() {
  buildNav();
  applyTheme();
  $("#menu-btn").onclick = (e) => { e.stopPropagation(); document.body.classList.toggle("nav-open"); };
  document.addEventListener("click", (e) => { if (!e.target.closest("#nav-menu")) document.body.classList.remove("nav-open"); });
  $("#theme-btn").onclick = () => { localStorage.setItem("mm.theme", Prefs.theme() === "light" ? "dark" : "light"); applyTheme(); route(); };
  $("#color-btn").onclick = () => { localStorage.setItem("mm.colors", Prefs.colors() === "tw" ? "us" : "tw"); applyTheme(); route(); };
  window.addEventListener("hashchange", route);
  refreshStatus();
  setInterval(refreshStatus, 60000);
  route();
}
