"use strict";
// ================================================================== SECTOR ROTATION (RRG) — 類股輪動
// Mid-saturation palette that stays readable on both the light and the dark theme (also used by markets.js / company.js).
const RRG_COLORS = ["#e07b39", "#3b78d8", "#2a9d74", "#d1495b", "#8a5cd1", "#1a9bb5", "#b39b1b", "#d0619a", "#5f9e3f", "#a47551", "#5b6fd6", "#e0a030"];
const RRG_Q = {
  LEADING: ["領先", "相對大盤較強，而且還在變強"],
  WEAKENING: ["轉弱", "仍比大盤強，但優勢在縮小"],
  LAGGING: ["落後", "比大盤弱，而且還在變弱"],
  IMPROVING: ["改善", "仍比大盤弱，但正在追上來"],
};
const rrgQ = (q) => (RRG_Q[q] || [q])[0];
let rrgState = { level: "sector", weighting: "cap", lookback: "1M", min: 3, path: "arrows", selected: null, data: null };
const rrgName = (g) => (rrgState.data && rrgState.data.level === "sector" ? sectorZh(g) : g);
const RRG_LB_ZH = { "1M": "1 個月", "3M": "3 個月", "6M": "6 個月", "12M": "12 個月" };

async function pageRRG() {
  const seg = (id, opts, key) => `<div class="ranges" id="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${rrgState[key] === v ? "on" : ""}">${l}</button>`).join("")}</div>`;
  app.innerHTML = pageHead("類股輪動", "Sector Rotation (RRG)",
    "資金現在流向哪些類股、又從哪些類股撤出？這頁比較各類股相對 S&P 500 大盤的強弱，以及強弱正在變好還是變差。",
    [
      "<b>橫軸（相對強度）</b>：類股表現相對大盤的水準，100 以右代表比大盤強。",
      "<b>縱軸（相對動能）</b>：相對強度最近是在上升還是下降，100 以上代表正在變強。",
      "<b>四個象限</b>：右上「領先」、右下「轉弱」、左下「落後」、左上「改善」。類股通常會<b>順時針</b>輪動：改善 → 領先 → 轉弱 → 落後。",
      "箭頭（或尾巴）顯示類股在回顧期間內的移動路徑，可以看出它正往哪個象限走。",
      "注意：這是<b>相對大盤</b>的強弱，不是漲跌。大盤大跌時，「領先」的類股也可能是下跌的，只是跌得比較少。",
    ]) + `
    <div class="banner">類股分組使用 S&P 500 成分股的公開 GICS 產業分類整理而成，是近似值，並非官方 GICS 資料。僅供研究，不構成投資建議。</div>
    <div id="rrg-insight"></div>
    <div class="panel"><div class="controls" style="align-items:center">
      <div class="field"><label>分組層級</label>${seg("rrg-level", [["sector", "類股"], ["sub", "子產業"]], "level")}</div>
      <div class="field"><label>權重 ${info("市值加權：大公司影響較大，和大盤指數算法一致。\n等權重：每家公司影響一樣，較能看出「多數股票」的狀況。")}</label>${seg("rrg-w", [["cap", "市值加權"], ["equal", "等權重"]], "weighting")}</div>
      <div class="field"><label>回顧期間</label>${seg("rrg-lb", [["1M", "1 個月"], ["3M", "3 個月"], ["6M", "6 個月"], ["12M", "12 個月"]], "lookback")}</div>
      <div class="field"><label>最少成分股數 ${info("成分股少於這個數字的分組不顯示，避免一兩檔股票就左右結果。")}</label><input id="rrg-min" value="${rrgState.min}" style="width:60px"></div>
      <div class="field"><label>路徑顯示</label>${seg("rrg-path", [["arrows", "箭頭"], ["tails", "尾巴"]], "path")}</div>
      <span class="msg" id="rrg-asof"></span>
    </div></div>
    <div class="grid2">
      <div class="panel"><div class="row-head"><div class="ptitle">${T("相對輪動圖", "Relative Rotation Graph")} ${info("橫軸 RS-Ratio：類股相對 SPY 的強度 ÷ 自己 50 日平均 × 100，大於 100 = 比平常更強於大盤。\n縱軸 RS-Momentum：RS-Ratio 最近 10 天的變化，大於 100 = 相對強度正在上升。\n尾巴每週一個點，顯示回顧期間的路徑。")}</div><div class="msg" id="rrg-sub"></div></div>
        <p class="pdesc">點越靠右越強於大盤，越靠上代表越有動能；觀察點往哪個方向移動最重要。</p>
        <div class="rrg-wrap" id="rrg-svg"><div class="loading">載入中</div></div></div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("相對大盤強弱走勢", "Relative Strength vs S&P 500")} ${info("類股指數 ÷ SPY，在回顧期間起點設為 100。\n線在 100 以上 = 這段期間表現贏過大盤。\n點選下方排行表的列，可以加入／移除要比較的類股。")}</div><div class="msg">預設顯示最強 3 個與最弱 3 個</div></div>
        <p class="pdesc">線往上 = 持續跑贏大盤；虛線是大盤本身（100）。</p>
        <div class="chart" id="rrg-lines"></div><div class="legend-row" id="rrg-leg"></div></div>
    </div>
    <div class="cards2" id="rrg-cards"></div>
    <div class="panel"><div class="ptitle">${T("排行", "Ranking")} ${info("依回顧期間內「相對大盤報酬」由高到低排序。\n上漲比例：分組內這段期間上漲的股票占幾成。\n最大權重：分組裡市值最大的公司與其占比。")}</div>
      <p class="pdesc">點選任一列，可在右上圖表加入或移除該類股。</p><div class="scroll" id="rrg-table"></div></div>`;

  const bind = (id, key) => $(`#${id}`).querySelectorAll("button").forEach((b) => (b.onclick = () => {
    rrgState[key] = b.dataset.v;
    $(`#${id}`).querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    if (key === "path") drawRRG(); else { rrgState.selected = null; loadRRG(); }
  }));
  bind("rrg-level", "level"); bind("rrg-w", "weighting"); bind("rrg-lb", "lookback"); bind("rrg-path", "path");
  $("#rrg-min").onchange = (e) => { rrgState.min = Math.max(1, parseInt(e.target.value) || 1); loadRRG(); };
  await loadRRG();
}

async function loadRRG() {
  const s = rrgState;
  $("#rrg-svg").innerHTML = `<div class="loading">載入中</div>`;
  s.data = await api(`/api/rrg?level=${s.level}&weighting=${s.weighting}&lookback=${s.lookback}&min_names=${s.min}`);
  if (!s.selected) {
    const g = s.data.groups;
    s.selected = new Set([...g.slice(0, 3), ...g.slice(-3)].map((x) => x.group));
  }
  drawRRG();
}

function rrgInsight(d) {
  const items = [];
  const lb = RRG_LB_ZH[d.lookback] || d.lookback;
  const byQ = (q) => d.groups.filter((g) => g.quadrant === q);
  const names = (arr, n = 5) => arr.slice(0, n).map((g) => rrgName(g.group)).join("、") + (arr.length > n ? ` 等 ${arr.length} 個` : "");
  const best = d.groups[0], worst = d.groups[d.groups.length - 1];
  items.push({ tone: "up", text: `過去 ${lb}最強的是<b>${esc(rrgName(best.group))}</b>：報酬 ${sgn(best.ret, 1)}，比大盤${best.rel >= 0 ? "多" : "少"} ${fmt(Math.abs(best.rel), 1)} 個百分點；最弱的是<b>${esc(rrgName(worst.group))}</b>：報酬 ${sgn(worst.ret, 1)}，比大盤${worst.rel >= 0 ? "多" : "少"} ${fmt(Math.abs(worst.rel), 1)} 個百分點。` });
  const lead = byQ("LEADING"), weak = byQ("WEAKENING"), lag = byQ("LAGGING"), imp = byQ("IMPROVING");
  if (lead.length) items.push({ tone: "up", text: `<b>領先象限</b>（比大盤強且仍在變強）：${esc(names(lead))}。` });
  if (imp.length) items.push({ tone: "", text: `<b>改善象限</b>（仍比大盤弱但正在追上，可能是下一批輪動對象）：${esc(names(imp))}。` });
  if (weak.length) items.push({ tone: "warn", text: `<b>轉弱象限</b>（仍比大盤強但優勢在縮小）：${esc(names(weak))}。` });
  if (lag.length) items.push({ tone: "down", text: `<b>落後象限</b>（比大盤弱且仍在變弱）：${esc(names(lag))}。` });
  const upCnt = d.groups.filter((g) => g.ret > 0).length;
  items.push({ tone: "", text: `提醒：以上是「相對大盤」的強弱。這段期間 ${d.groups.length} 個分組中有 ${upCnt} 個是實際上漲的，「領先」不等於上漲、「落後」也不等於下跌。` });
  return insight(items);
}

function drawRRG() {
  const d = rrgState.data;
  if (!d) return;
  $("#rrg-insight").innerHTML = rrgInsight(d);
  $("#rrg-asof").textContent = `資料日期 ${d.as_of} · 共 ${d.members} 檔股票`;
  $("#rrg-sub").textContent = `${d.level === "sector" ? "類股" : "子產業"} · ${d.groups.length} 組 · ${d.weighting === "cap" ? "市值加權" : "等權重"} · 路徑 ${RRG_LB_ZH[d.lookback] || d.lookback}`;
  const colorOf = {};
  d.groups.forEach((g, i) => (colorOf[g.group] = RRG_COLORS[i % RRG_COLORS.length]));

  // ---- scatter
  const el = $("#rrg-svg");
  const W = el.clientWidth || 600, H = 460, L = 50, R = 14, T = 12, B = 36;
  const pts = d.groups.flatMap((g) => g.tail).filter((p) => p.x != null && p.y != null);
  const ext = (k) => { const v = pts.map((p) => p[k]); const lo = Math.min(...v, 100), hi = Math.max(...v, 100); const pad = (hi - lo) * 0.08 || 1; return [lo - pad, hi + pad]; };
  let [x0, x1] = ext("x"), [y0, y1] = ext("y");
  const dx = Math.max(100 - x0, x1 - 100), dy = Math.max(100 - y0, y1 - 100);
  x0 = 100 - dx; x1 = 100 + dx; y0 = 100 - dy; y1 = 100 + dy;       // keep 100/100 centred
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const cx = X(100), cy = Y(100);
  const qc = { IMPROVING: C.blue, LEADING: C.up, LAGGING: C.down, WEAKENING: C.amber };
  let svg = `<svg viewBox="0 0 ${W} ${H}" height="${H}" style="background:${C.bg}">
    <defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="context-stroke"/></marker></defs>
    <rect x="${L}" y="${T}" width="${cx - L}" height="${cy - T}" fill="${alpha(qc.IMPROVING, 0.08)}"/>
    <rect x="${cx}" y="${T}" width="${W - R - cx}" height="${cy - T}" fill="${alpha(qc.LEADING, 0.08)}"/>
    <rect x="${L}" y="${cy}" width="${cx - L}" height="${H - B - cy}" fill="${alpha(qc.LAGGING, 0.08)}"/>
    <rect x="${cx}" y="${cy}" width="${W - R - cx}" height="${H - B - cy}" fill="${alpha(qc.WEAKENING, 0.08)}"/>
    <text x="${L + 8}" y="${T + 18}" fill="${qc.IMPROVING}" font-size="13" font-weight="700">改善 Improving</text>
    <text x="${W - R - 8}" y="${T + 18}" fill="${qc.LEADING}" font-size="13" font-weight="700" text-anchor="end">領先 Leading</text>
    <text x="${L + 8}" y="${H - B - 8}" fill="${qc.LAGGING}" font-size="13" font-weight="700">落後 Lagging</text>
    <text x="${W - R - 8}" y="${H - B - 8}" fill="${qc.WEAKENING}" font-size="13" font-weight="700" text-anchor="end">轉弱 Weakening</text>
    <line x1="${cx}" x2="${cx}" y1="${T}" y2="${H - B}" stroke="${C.faint}"/><line x1="${L}" x2="${W - R}" y1="${cy}" y2="${cy}" stroke="${C.faint}"/>
    <text x="${(L + W - R) / 2}" y="${H - 6}" fill="${C.text}" font-size="11" text-anchor="middle">相對強度 RS-Ratio →（越右越強於大盤）</text>
    <text x="13" y="${(T + H - B) / 2}" fill="${C.text}" font-size="11" text-anchor="middle" transform="rotate(-90 13 ${(T + H - B) / 2})">相對動能 RS-Momentum →</text>
    <text x="${L - 4}" y="${T + 10}" fill="${C.text}" font-size="10" text-anchor="end">${y1.toFixed(1)}</text>
    <text x="${L - 4}" y="${H - B}" fill="${C.text}" font-size="10" text-anchor="end">${y0.toFixed(1)}</text>
    <text x="${L}" y="${H - B + 13}" fill="${C.text}" font-size="10">${x0.toFixed(1)}</text>
    <text x="${W - R}" y="${H - B + 13}" fill="${C.text}" font-size="10" text-anchor="end">${x1.toFixed(1)}</text>`;
  for (const g of d.groups) {
    const col = colorOf[g.group], tail = g.tail.filter((p) => p.x != null && p.y != null);
    if (!tail.length) continue;
    const head = tail[tail.length - 1], start = tail[0];
    const dim = rrgState.selected.has(g.group) ? 1 : 0.4;
    if (rrgState.path === "tails") {
      svg += `<polyline fill="none" stroke="${col}" stroke-width="1.6" opacity="${dim}" points="${tail.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")}"/>`;
      tail.slice(0, -1).forEach((p) => (svg += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="2.2" fill="${col}" opacity="${dim * 0.7}"/>`));
    } else {
      svg += `<line x1="${X(start.x)}" y1="${Y(start.y)}" x2="${X(head.x)}" y2="${Y(head.y)}" stroke="${col}" stroke-width="1.5" opacity="${dim}" marker-end="url(#arr)"/>`;
    }
    const nm = rrgName(g.group);
    svg += `<circle cx="${X(head.x)}" cy="${Y(head.y)}" r="5" fill="${col}" stroke="${C.bg}" stroke-width="1" opacity="${dim}"><title>${esc(nm)}：相對強度 ${fmt(head.x)}、相對動能 ${fmt(head.y)}（${head.date}）· ${rrgQ(g.quadrant)}</title></circle>
      <text x="${X(head.x) + 8}" y="${Y(head.y) + 4}" fill="${C.strong}" font-size="11" opacity="${dim}">${esc(nm.length > 22 ? nm.slice(0, 21) + "…" : nm)}</text>`;
  }
  el.innerHTML = svg + "</svg>";

  // ---- RS lines
  charts = charts.filter((c) => { if (c._rrg) { c.remove(); return false; } return true; });
  const lineEl = $("#rrg-lines");
  lineEl.innerHTML = "";
  const ch = makeChart(lineEl, 430);
  ch._rrg = true;
  const leg = [];
  for (const g of d.groups) {
    if (!rrgState.selected.has(g.group)) continue;
    const sr = ch.addLineSeries({ color: colorOf[g.group], lineWidth: 1.8, priceLineVisible: false, lastValueVisible: false });
    sr.setData(d.rs_lines[g.group]);
    leg.push({ s: sr, name: rrgName(g.group), color: colorOf[g.group], fmt: (v) => fmt(v, 1) });
  }
  const base = d.rs_lines[d.groups[0].group];
  ch.addLineSeries({ color: C.faint, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
    .setData(base.map((p) => ({ time: p.time, value: 100 })));
  attachLegend(ch, lineEl, leg);
  ch.timeScale().fitContent();
  $("#rrg-leg").innerHTML = leg.map((l) => `<span><i style="border-color:${l.color}"></i>${esc(l.name)}</span>`).join("") + `<span><i style="border-color:${C.faint};border-style:dashed"></i>S&P 500 大盤</span>`;

  // ---- cards
  const lb = RRG_LB_ZH[d.lookback] || d.lookback;
  const card = (title, g) => `<div class="gcard"><div class="t">${title}</div>
    <div style="font-size:15px"><b>${esc(rrgName(g.group))}</b> <span class="pill ${g.quadrant === "LEADING" ? "up" : g.quadrant === "LAGGING" ? "down" : g.quadrant === "WEAKENING" ? "warn" : "neutral"} q-${g.quadrant}">${rrgQ(g.quadrant)}</span></div>
    <div style="margin-top:4px">${lb}報酬 <b class="${cls(g.ret)}">${sgn(g.ret, 1)}</b>，相對大盤 <b class="${cls(g.rel)}">${sgn(g.rel, 1)}</b></div>
    <div class="muted" style="font-size:12px;margin-top:3px">${g.n} 檔成分股 · ${fmt(g.up_pct, 0)}% 上漲 · 最大權重 ${esc(g.top)}（${fmt(g.top_w, 0)}%）</div></div>`;
  $("#rrg-cards").innerHTML = card(`最強（相對大盤，過去 ${lb}）`, d.groups[0]) + card(`最弱（相對大盤，過去 ${lb}）`, d.groups[d.groups.length - 1]);

  // ---- ranking
  $("#rrg-table").innerHTML = `<table><tr><th></th><th>${d.level === "sector" ? "類股" : "子產業"}</th><th class="n">檔數</th><th class="n">報酬</th><th class="n">相對大盤</th><th class="n">相對強度</th><th class="n">相對動能</th><th>象限</th><th class="n">上漲比例</th><th>最大權重</th></tr>
    ${d.groups.map((g) => `<tr class="clickable ${rrgState.selected.has(g.group) ? "sel" : ""}" data-g="${esc(g.group)}">
      <td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${rrgState.selected.has(g.group) ? colorOf[g.group] : "transparent"};border:1px solid ${colorOf[g.group]}"></i></td>
      <td>${esc(rrgName(g.group))}${d.level === "sector" && rrgName(g.group) !== g.group ? ` <span class="sub">${esc(g.group)}</span>` : ""}</td><td class="n muted">${g.n}</td>${pctCell(g.ret, 1)}${pctCell(g.rel, 1)}
      <td class="n">${fmt(g.x)}</td><td class="n">${fmt(g.y)}</td><td class="q-${g.quadrant}" title="${(RRG_Q[g.quadrant] || ["", ""])[1]}"><b>${rrgQ(g.quadrant)}</b></td><td class="n">${fmt(g.up_pct, 0)}%</td><td class="muted">${esc(g.top)} ${fmt(g.top_w, 0)}%</td></tr>`).join("")}</table>`;
  $("#rrg-table").querySelectorAll("tr[data-g]").forEach((tr) => (tr.onclick = () => {
    const g = tr.dataset.g;
    rrgState.selected.has(g) ? rrgState.selected.delete(g) : rrgState.selected.add(g);
    drawRRG();
  }));
}

PAGES.rrg = pageRRG;
