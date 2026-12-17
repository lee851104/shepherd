"use strict";
// ================================================================== HEAT MAPS
/** Squarified treemap (Bruls et al.). items: [{value, ...}] -> same items with x,y,w,h. */
function squarify(items, x, y, w, h) {
  const out = [];
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!total || w <= 0 || h <= 0) return out;
  const scale = (w * h) / total;
  let rest = items.map((it) => ({ ...it, area: it.value * scale })).sort((a, b) => b.area - a.area);
  const worst = (row, side) => {
    const s = row.reduce((a, b) => a + b.area, 0);
    const mx = Math.max(...row.map((r) => r.area)), mn = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) { row.push(rest[i]); i++; }
    rest = rest.slice(i);
    const s = row.reduce((a, b) => a + b.area, 0);
    if (w >= h) {               // lay the row out as a column on the left
      const cw = s / h;
      let cy = y;
      row.forEach((r) => { const rh = r.area / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh; });
      x += cw; w -= cw;
    } else {                    // lay the row out along the top
      const rh = s / w;
      let cx = x;
      row.forEach((r) => { const rw = r.area / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; });
      y += rh; h -= rh;
    }
  }
  return out;
}

const HM_SCALE = { "1D": 3, "1W": 6, "1M": 10, "3M": 20, "YTD": 30, "1Y": 40 };
const HM_ZH = { "1D": "今日", "1W": "1 週", "1M": "1 個月", "3M": "3 個月", "YTD": "今年以來", "1Y": "1 年" };
/** Colour scale: down colour ← neutral grey → up colour (follows theme + 漲跌色 setting). */
function hmColor(v, period) {
  if (v == null) return C.line;
  const t = Math.max(-1, Math.min(1, v / HM_SCALE[period]));
  return mixHex(C.grey, t >= 0 ? C.up : C.down, Math.pow(Math.abs(t), 0.8));
}

let hmState = { period: "1D", index: "spx", data: {} };

async function pageHeatmap() {
  app.innerHTML = pageHead("漲跌熱力圖", "Heat Map", "一眼看出今天（或一段期間）哪些股票、哪些產業在漲、哪些在跌。", [
    "每一個方塊是一家公司，<b>方塊越大代表市值越大</b>（對指數影響越大）。",
    "顏色代表漲跌幅：顏色越深漲（跌）越多，灰色代表接近平盤。顏色可在右上角「漲跌色」切換紅漲綠跌或綠漲紅跌。",
    "方塊依產業分區，可以看出是整個產業一起動，還是只有個別公司。",
    "滑鼠移到方塊上看各期間漲跌；點方塊可進入該股的技術分析。",
  ]) + `
    <div id="hm-insight"></div>
    <div class="panel">
      <div class="row-head">
        <div class="ptitle"><span id="hm-title">S&P 500 成分股</span> ${info("方塊大小 = 公司市值（Nasdaq 資料）。\n顏色 = 所選期間的漲跌幅。\n依 GICS 產業分組。")} <span class="asof" id="hm-asof"></span></div>
        <div class="chips"><div class="ranges" id="hm-index"><button data-i="spx">S&P 500</button><button data-i="ndx">那斯達克 100</button></div>
          <div class="ranges" id="hm-period">${Object.keys(HM_SCALE).map((p) => `<button data-p="${p}">${HM_ZH[p]}</button>`).join("")}</div></div>
      </div>
      <div id="hm" style="position:relative;height:calc(100vh - 260px);min-height:560px"><div class="loading">載入中</div></div>
      <div class="legend-row" id="hm-legend"></div>
    </div>`;
  $("#hm-index").querySelectorAll("button").forEach((b) => (b.onclick = () => { hmState.index = b.dataset.i; loadHeatmap(); }));
  $("#hm-period").querySelectorAll("button").forEach((b) => (b.onclick = () => { hmState.period = b.dataset.p; drawHeatmap(); }));
  await loadHeatmap();
}

function hmInsight(d, p) {
  const name = hmState.index === "ndx" ? "那斯達克 100" : "S&P 500";
  const list = d.stocks.filter((s) => s.r[p] != null);
  const up = list.filter((s) => s.r[p] > 0).length, dn = list.filter((s) => s.r[p] < 0).length;
  const items = [];
  const share = list.length ? (up / list.length) * 100 : 0;
  items.push({ tone: up >= dn ? "up" : "down", text: `${HM_ZH[p]}，${name} 有 <b>${up}</b> 檔上漲、<b>${dn}</b> 檔下跌（上漲占 ${fmt(share, 0)}%）：` +
    (share >= 65 ? "多數股票一起上漲，漲勢普及。" : share <= 35 ? "多數股票下跌，賣壓普及。" : "漲跌互見，沒有一面倒。") });
  const sec = {};
  list.forEach((s) => { const k = s.sector; (sec[k] ||= { cap: 0, w: 0 }); sec[k].cap += s.cap || 0; sec[k].w += (s.cap || 0) * s.r[p]; });
  const secs = Object.entries(sec).filter(([, v]) => v.cap > 0).map(([k, v]) => ({ k, r: v.w / v.cap })).sort((a, b) => b.r - a.r);
  if (secs.length > 1) items.push({ tone: "", text: `依市值加權，表現最好的產業是 <b>${sectorZh(secs[0].k)}</b>（${sgn(secs[0].r)}），最差的是 <b>${sectorZh(secs.at(-1).k)}</b>（${sgn(secs.at(-1).r)}）。` });
  const totCap = list.reduce((a, s) => a + (s.cap || 0), 0);
  if (totCap) {
    const idx = list.reduce((a, s) => a + (s.cap || 0) * s.r[p], 0) / totCap;
    const eq = list.reduce((a, s) => a + s.r[p], 0) / list.length;
    items.push({ tone: Math.abs(idx - eq) > 1 ? "warn" : "", text: `市值加權平均 ${sgn(idx)}、每檔一樣重的平均 ${sgn(eq)}：` +
      (idx - eq > 1 ? "大型股明顯比一般股票強，指數表現主要靠巨頭撐起。" : eq - idx > 1 ? "一般股票比大型股強，漲勢不只集中在巨頭。" : "大型股與一般股票表現接近。") });
  }
  const big = [...list].sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, 5);
  items.push({ tone: "", text: `市值前五大：${big.map((s) => `${esc(s.symbol)} <span class="${cls(s.r[p])}">${sgn(s.r[p], 1)}</span>`).join("、")}。這幾家占指數比重最高，走勢對大盤影響最大。` });
  return insight(items);
}

async function loadHeatmap() {
  const i = hmState.index;
  if (!hmState.data[i]) {
    $("#hm").innerHTML = `<div class="loading">載入中</div>`;
    hmState.data[i] = await api(`/api/heatmap?index=${i}`);
  }
  drawHeatmap();
}

function drawHeatmap() {
  const d = hmState.data[hmState.index], p = hmState.period, el = $("#hm");
  if (!d || !el) return;
  $("#hm-index").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.i === hmState.index));
  $("#hm-period").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.p === p));
  $("#hm-title").textContent = (hmState.index === "ndx" ? "那斯達克 100" : "S&P 500") + " 成分股 · " + HM_ZH[p] + "漲跌";
  $("#hm-asof").textContent = "資料日期 " + d.as_of;
  $("#hm-insight").innerHTML = hmInsight(d, p);
  const sc = HM_SCALE[p];
  $("#hm-legend").innerHTML = [-sc, -sc / 2, 0, sc / 2, sc].map((v) => `<span><i style="background:${hmColor(v, p)};border-color:${hmColor(v, p)}"></i>${sgn(v, 1)}</span>`).join("");

  const W = el.clientWidth, H = el.clientHeight;
  const bySector = {};
  d.stocks.forEach((s) => (bySector[s.sector] ||= []).push(s));
  const sectors = Object.entries(bySector).map(([name, list]) => ({ name, list, value: list.reduce((a, s) => a + (s.cap || 0), 0) }));
  const secRects = squarify(sectors, 0, 0, W, H);
  let html = "";
  for (const sr of secRects) {
    const head = sr.h > 40 && sr.w > 60 ? 17 : 0;
    html += `<div class="hm-sec" style="left:${sr.x}px;top:${sr.y}px;width:${sr.w}px;height:${sr.h}px">${head ? `<div class="hm-sec-name">${esc(sectorZh(sr.name))}</div>` : ""}</div>`;
    const boxes = squarify(sr.list.map((s) => ({ ...s, value: s.cap || 1 })), sr.x + 1, sr.y + head + 1, sr.w - 2, sr.h - head - 2);
    for (const b of boxes) {
      const v = b.r[p];
      const big = b.w > 46 && b.h > 28, huge = b.w > 90 && b.h > 60;
      const fs = huge ? Math.min(22, Math.max(12, Math.sqrt(b.w * b.h) / 9)) : 10;
      html += `<div class="hm-box" data-s="${esc(b.symbol)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;background:${hmColor(v, p)}">
        ${big ? `<div style="font-size:${fs}px;font-weight:700">${esc(b.symbol)}</div><div style="font-size:${Math.max(9, fs * 0.7)}px">${sgn(v)}</div>` : ""}</div>`;
    }
  }
  el.innerHTML = html;
  const bySym = Object.fromEntries(d.stocks.map((s) => [s.symbol, s]));
  const tip = $("#tip");
  el.onmousemove = (e) => {
    const box = e.target.closest(".hm-box");
    if (!box) { tip.hidden = true; return; }
    const s = bySym[box.dataset.s];
    tip.innerHTML = `<b>${esc(s.symbol)}</b>　${sgn(s.r[p])}<br>${esc(s.name)}<br><span style="opacity:.75">${esc(sectorZh(s.sector))} · 指數權重 ${fmt(s.weight)}% · ${money(s.price)}</span>
      <table style="margin-top:6px;font-size:12px">${Object.keys(HM_SCALE).map((k) => `<tr><td style="border:0;padding:2px 8px 2px 0">${HM_ZH[k]}</td><td class="n" style="border:0;padding:2px 0;font-weight:600">${sgn(s.r[k])}</td></tr>`).join("")}</table>
      <div style="opacity:.7;margin-top:4px">點一下看技術分析</div>`;
    tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - 260) + "px";
    tip.style.top = Math.min(e.clientY + 14, innerHeight - 220) + "px";
  };
  el.onmouseleave = () => (tip.hidden = true);
  el.onclick = (e) => {
    const box = e.target.closest(".hm-box");
    if (box) location.hash = "#technicals?t=" + box.dataset.s;
  };
}
window.addEventListener("resize", () => { if (currentPage() === "heatmap") drawHeatmap(); });

PAGES.heatmap = pageHeatmap;
