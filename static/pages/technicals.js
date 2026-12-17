"use strict";
// TECHNICALS
const RS_PRESETS = [
  ["QQQ", "SPY", "那斯達克 100 vs S&P 500（科技股是否領先大盤）"],
  ["RSP", "SPY", "等權重 vs 市值加權 S&P（一般股票 vs 巨頭）"],
  ["IWM", "SPY", "小型股 vs 大型股"],
  ["SMH", "QQQ", "半導體 vs 那斯達克 100"],
  ["XSD", "SMH", "等權重半導體 vs 市值加權半導體（中小型晶片股 vs 龍頭）"],
  ["SMH", "SPY", "半導體 vs S&P 500"],
  ["XLY", "XLP", "非必需消費 vs 必需消費（市場風險偏好）"],
  ["SPHB", "SPLV", "高波動股 vs 低波動股（市場風險偏好）"],
  ["HYG", "IEF", "高收益債 vs 美國公債（信用風險偏好）"],
  ["XLK", "SPY", "科技類股 vs S&P 500"],
  ["GLD", "SPY", "黃金 vs S&P 500"],
  ["EEM", "SPY", "新興市場 vs 美股"],
];

function pageTechnicals() {
  const p = new URLSearchParams(location.hash.split("?")[1] || "");
  app.innerHTML = pageHead("技術分析", "Technicals", "用價格走勢判斷趨勢：A 是否比 B 強？某檔股票的長期趨勢向上還是向下、現在漲得太多還是跌得太深？", [
    "<b>相對強弱比值</b>：把 A 的價格除以 B 的價格。線往上代表 A 漲得比 B 多（或跌得比 B 少），也就是 A 相對走強。",
    "<b>均線（移動平均線）</b>：過去 N 天的平均價格。<b>200 日均線</b>約等於 10 個月，常被當作長期趨勢的分水嶺；價格在它之上通常代表長期向上。",
    "<b>MACD</b>：比較短期與較長期平均的差距，用來看動能。柱狀圖在 0 以上代表動能偏多、以下代表偏空。",
    "<b>Z 分數（Z-score）</b>：價格離 200 日均線有多遠，用歷史波動來衡量。超過 +2 代表漲得特別多（偏熱），低於 −2 代表跌得特別深（超跌）。",
    "技術分析描述的是過去的價格行為，不保證未來走勢。",
  ]) + `
    <div class="panel" id="rs">
      <div class="ptitle">${T("相對強弱比值", "Relative Strength Ratio")} ${info("A ÷ B 的價格比值。\n線往上 = A 表現比 B 好；線往下 = A 表現比 B 差。\n搭配 60 日與 200 日均線看趨勢，並對比值本身計算 MACD(8/17/9) 看動能。")}</div>
      <div class="pdesc">比較兩檔 ETF 或股票誰比較強。可從「常用組合」直接挑選。</div>
      <div class="controls">
        <div class="field"><label>常用組合</label><select id="rs-preset"><option value="">自訂…</option>
          ${RS_PRESETS.map(([a, b, t], i) => `<option value="${i}">${a}/${b} — ${t}</option>`).join("")}</select></div>
        <div class="field"><label>A（分子）</label><input id="rs-num" class="sym" value="${esc(p.get("num") || "XSD")}"></div>
        <div class="slash">÷</div>
        <div class="field"><label>B（分母）</label><input id="rs-den" class="sym" value="${esc(p.get("den") || "SMH")}"></div>
        <div class="field"><label>期間</label><select id="rs-period">${["6M", "1Y", "2Y", "3Y", "5Y", "10Y"].map((x) => `<option value="${x}" ${x === "1Y" ? "selected" : ""}>${x.replace("M", " 個月").replace("Y", " 年")}</option>`).join("")}</select></div>
        <button class="btn" id="rs-load">查詢</button>
        <div class="msg" id="rs-msg"></div>
      </div>
      <div id="rs-insight"></div>
      <div class="subtitle" id="rs-title"></div>
      <div class="chart" id="rs-c1"></div>
      <div class="legend-row"><span><i style="border-color:${C.blue};background:${C.blue}"></i>比值</span><span><i style="border-color:${C.amber};background:${C.amber}"></i>60 日均線</span><span><i style="border-color:${C.grey};background:${C.grey}"></i>200 日均線</span></div>
      <div class="subtitle">${T("MACD 動能", "8/17/9")} ${info("MACD 線 = 8 日與 17 日指數平均的差；訊號線 = MACD 的 9 日平均。\n柱狀圖 = MACD − 訊號線：在 0 以上且變長代表動能增強。")}</div>
      <div class="chart" id="rs-c2"></div>
      <div class="legend-row"><span><i style="border-color:${C.blue};background:${C.blue}"></i>MACD</span><span><i style="border-color:${C.amber};background:${C.amber}"></i>訊號線</span><span><i style="border-color:${C.up};background:${C.up}"></i>柱狀圖（動能）</span></div>
    </div>

    <div class="panel" id="tk">
      <div class="ptitle">${T("個股技術分析", "Single-Ticker Technicals")} ${info("K 線或收盤價折線，加上移動平均線。\n斜率 = 均線每天平均變化 %；Z 分數 = (價格 − 200 日均線) ÷ 200 日價格標準差；200 日均線斜率已換算成年化 %。")}</div>
      <div class="controls">
        <div class="field"><label>股票／ETF 代號</label><input id="tk-sym" class="sym" value="${esc(p.get("t") || "QQQ")}"></div>
        <div class="field"><label>均線天數 ${info("用逗號分隔，例如 20,50,200。\n20 日約一個月、50 日約一季、200 日約十個月。")}</label><input id="tk-mas" value="20,50,200" style="width:120px"></div>
        <div class="field"><label>斜率計算天數</label><input id="tk-slope" value="5" style="width:70px"></div>
        <div class="field"><label>期間</label><select id="tk-period">${["1Y", "2Y", "3Y", "5Y", "10Y"].map((x) => `<option value="${x}" ${x === "5Y" ? "selected" : ""}>${x.replace("Y", " 年")}</option>`).join("")}</select></div>
        <button class="btn" id="tk-load">查詢</button>
        <div class="msg" id="tk-msg"></div>
      </div>
      <div id="tk-body"></div>
    </div>`;

  $("#rs-preset").onchange = (e) => {
    if (e.target.value === "") return;
    const [a, b] = RS_PRESETS[+e.target.value];
    $("#rs-num").value = a; $("#rs-den").value = b; loadRS();
  };
  $("#rs-load").onclick = loadRS;
  $("#tk-load").onclick = loadTicker;
  ["#rs-num", "#rs-den"].forEach((s) => $(s).addEventListener("keydown", (e) => e.key === "Enter" && loadRS()));
  ["#tk-sym", "#tk-mas", "#tk-slope"].forEach((s) => $(s).addEventListener("keydown", (e) => e.key === "Enter" && loadTicker()));
  loadRS();
  loadTicker();
}

let rsCharts = [];
async function loadRS() {
  const num = $("#rs-num").value.trim().toUpperCase(), den = $("#rs-den").value.trim().toUpperCase(), period = $("#rs-period").value;
  const msg = $("#rs-msg");
  msg.className = "msg"; msg.textContent = "載入中…";
  let d;
  try { d = await api(`/api/rs?num=${encodeURIComponent(num)}&den=${encodeURIComponent(den)}&period=${period}`); }
  catch (e) { msg.className = "msg err"; msg.textContent = e.message; return; }
  msg.textContent = `資料日期 ${d.as_of}`;
  $("#rs-title").innerHTML = T(`${d.num} ÷ ${d.den} 比值`, "與 60／200 日均線");
  $("#rs-insight").innerHTML = rsInsight(d);

  rsCharts.forEach((c) => { c.remove(); charts = charts.filter((x) => x !== c); });
  const el1 = $("#rs-c1"), el2 = $("#rs-c2");
  el1.innerHTML = el2.innerHTML = "";
  const c1 = makeChart(el1, 330), c2 = makeChart(el2, 170);
  rsCharts = [c1, c2];
  const lo = { priceLineVisible: false, lastValueVisible: true };
  const ratio = c1.addLineSeries({ color: C.blue, lineWidth: 1.5, ...lo });
  const m60 = c1.addLineSeries({ color: C.amber, lineWidth: 1.5, ...lo });
  const m200 = c1.addLineSeries({ color: C.grey, lineWidth: 1.5, ...lo });
  ratio.setData(d.ratio); m60.setData(d.ma60); m200.setData(d.ma200);
  attachLegend(c1, el1, [{ s: ratio, name: "比值", color: C.blue }, { s: m60, name: "60 日均線", color: C.amber }, { s: m200, name: "200 日均線", color: C.grey }]);

  const hist = c2.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
  hist.setData(d.hist.map((p) => ({ ...p, color: alpha(p.value >= 0 ? C.up : C.down, 0.75) })));
  const macd = c2.addLineSeries({ color: C.blue, lineWidth: 1.5, ...lo });
  const sig = c2.addLineSeries({ color: C.amber, lineWidth: 1.5, ...lo });
  macd.setData(d.macd); sig.setData(d.signal);
  attachLegend(c2, el2, [{ s: macd, name: "MACD", color: C.blue, fmt: (v) => fmt(v, 4) }, { s: sig, name: "訊號線", color: C.amber, fmt: (v) => fmt(v, 4) }, { s: hist, name: "柱狀圖", color: C.up, fmt: (v) => fmt(v, 4) }]);
  c1.timeScale().fitContent(); c2.timeScale().fitContent();
  syncCharts([c1, c2]);
}

const lastVal = (arr) => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i] && arr[i].value != null) return arr[i].value; return null; };

function rsInsight(d) {
  const r = lastVal(d.ratio), m60 = lastVal(d.ma60), m200 = lastVal(d.ma200), mac = lastVal(d.macd), sig = lastVal(d.signal);
  const first = d.ratio.find((p) => p.value != null)?.value;
  const A = `<b>${esc(d.num)}</b>`, B = `<b>${esc(d.den)}</b>`;
  const items = [];
  if (r != null && first) {
    const ch = (r / first - 1) * 100;
    items.push({ tone: toneOf(ch), text: `這段期間比值${ch >= 0 ? "上升" : "下降"} ${sgn(ch, 1)}：${A} 整體${ch >= 0 ? "跑贏" : "落後"} ${B}。` });
  }
  if (r != null && m200 != null) {
    const above = r > m200;
    items.push({ tone: above ? "up" : "down", text: `比值目前在 200 日均線${above ? "之上" : "之下"}（差距 ${sgn((r / m200 - 1) * 100, 1)}）：長期來看 ${A} 相對 ${B} ${above ? "處於強勢" : "處於弱勢"}。` });
  }
  if (r != null && m60 != null) items.push({ tone: r > m60 ? "up" : "down", text: `比值${r > m60 ? "高於" : "低於"} 60 日均線：近一季 ${A} 相對 ${B} ${r > m60 ? "仍在走強" : "轉弱中"}。` });
  if (mac != null && sig != null) items.push({ tone: mac > sig ? "up" : "down", text: `MACD ${mac > sig ? "在訊號線之上（動能偏多）" : "在訊號線之下（動能偏空）"}：短期相對強弱${mac > sig ? "正在改善" : "正在轉弱"}。` });
  return insight(items, "重點解讀", "比值描述兩者的相對表現，不代表兩者本身會漲或跌。僅供參考。");
}

function tkInsight(d) {
  const s = d.stats, items = [];
  const sym = `<b>${esc(d.symbol)}</b>`;
  if (s.dist200 != null) items.push({ tone: toneOf(s.dist200), text: `${sym} 目前${s.dist200 >= 0 ? "高於" : "低於"} 200 日均線 ${sgn(Math.abs(s.dist200), 1).replace(/^[+−]/, "")}：${s.dist200 >= 0 ? "長期趨勢偏多" : "長期趨勢偏空"}。` });
  if (s.slope200 != null) items.push({ tone: toneOf(s.slope200), text: `200 日均線本身${s.slope200 > 1 ? "持續上升" : s.slope200 < -1 ? "持續下降" : "接近走平"}（年化 ${sgn(s.slope200, 1)}），代表長期趨勢${s.slope200 > 1 ? "向上" : s.slope200 < -1 ? "向下" : "沒有明顯方向"}。` });
  if (s.z != null) {
    const z = s.z;
    const t = z > 2 ? ["warn", "漲幅相對歷史波動偏大，屬於「偏熱」區，短線較容易拉回"] : z < -2 ? ["warn", "跌幅相對歷史波動偏大，屬於「超跌」區，常出現反彈但也可能續跌"] : z > 1 ? ["up", "略偏高，但仍在正常範圍"] : z < -1 ? ["down", "略偏低，但仍在正常範圍"] : ["", "在正常範圍內"];
    items.push({ tone: t[0], text: `Z 分數 ${fmt(z, 2)}：${t[1]}（超過 +2 偏熱、低於 −2 超跌）。` });
  }
  if (s.hi52 && s.lo52 && s.price) {
    const pos = ((s.price - s.lo52) / (s.hi52 - s.lo52)) * 100;
    items.push({ tone: "", text: `現價位在近 52 週區間的 <b>${fmt(pos, 0)}%</b> 位置（0% = 一年最低、100% = 一年最高），距一年高點 ${sgn((s.price / s.hi52 - 1) * 100, 1)}。` });
  }
  if (s.relvol != null) items.push({ tone: s.relvol >= 1.5 ? "warn" : "", text: `今日成交量是平常的 ${fmt(s.relvol, 1)} 倍${s.relvol >= 1.5 ? "，交投明顯熱絡，值得留意是否有消息" : s.relvol < 0.7 ? "，交投清淡" : ""}。` });
  return insight(items);
}

/** Moving-average line colours (theme-aware). */
const maColors = () => [C.amber, C.blue, C.purple, C.teal, C.accent, C.grey];
let tkCharts = [];
async function loadTicker() {
  const sym = $("#tk-sym").value.trim().toUpperCase(), mas = $("#tk-mas").value.replace(/\s/g, ""), slope = $("#tk-slope").value.trim(), period = $("#tk-period").value;
  const msg = $("#tk-msg");
  msg.className = "msg"; msg.textContent = "載入中…";
  let d;
  try { d = await api(`/api/ticker?symbol=${encodeURIComponent(sym)}&mas=${encodeURIComponent(mas)}&slope=${encodeURIComponent(slope)}&period=${period}`); }
  catch (e) { msg.className = "msg err"; msg.textContent = e.message; return; }
  msg.textContent = `資料日期 ${d.as_of}`;
  const s = d.stats, maKeys = Object.keys(d.smas), MA_COLORS = maColors();

  const stat = (k, v, c = "", tip = "") => `<div class="kpi"><div class="k">${k}${tip ? " " + info(tip) : ""}</div><div class="v ${c}" style="font-size:17px">${v}</div></div>`;
  $("#tk-body").innerHTML = tkInsight(d) + `
    <div class="kpis" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
      ${stat("現價", money(s.price))}${stat("今日", sgn(s.day), cls(s.day))}${stat("52 週高", money(s.hi52))}${stat("52 週低", money(s.lo52))}
      ${stat("相對成交量", fmt(s.relvol) + "×", "", "今日成交量 ÷ 近期平均成交量。\n大於 1.5 倍代表交易特別熱絡。")}
      ${maKeys.map((m) => stat(`${m} 日均線`, money(s.smas[m]))).join("")}
      ${stat("距 200 日均線", sgn(s.dist200), cls(s.dist200), "現價比 200 日均線高（+）或低（−）多少 %。")}
      ${stat("Z 分數", fmt(s.z), cls(s.z), "(價格 − 200 日均線) ÷ 200 日價格標準差。\n超過 +2 偏熱、低於 −2 超跌。")}
      ${stat("200 日線斜率", sgn(s.slope200), cls(s.slope200), "200 日均線的變化速度，換算成一年 %。\n正數 = 長期趨勢向上。")}
    </div>
    <div class="row-head" style="margin-bottom:8px">
      <div class="chips"><div class="ranges" id="tk-mode"><button data-m="line">折線</button><button data-m="candle" class="on">K 線</button></div>
        <div class="ranges" id="tk-ranges"></div>
        <span class="chips" id="tk-chips">${maKeys.map((m, i) => `<span class="chip" data-ma="${m}" title="點一下可隱藏／顯示" style="cursor:pointer;border-color:${MA_COLORS[i % 6]}"><b style="color:${MA_COLORS[i % 6]}">${m} 日線</b> ×</span>`).join("")}</span>
      </div>
    </div>
    <div class="chart" id="tk-c1"></div>
    <div class="grid2" style="margin-top:12px">
      <div><div class="subtitle">${T("均線斜率", "% / 日")} ${info("每條均線在「斜率計算天數」內，平均每天變化多少 %。\n在 0 以上 = 該均線往上走。")}</div><div class="chart" id="tk-c2"></div></div>
      <div><div class="subtitle">${T("Z 分數", "相對 200 日均線")} ${info("(收盤價 − 200 日均線) ÷ 200 日價格標準差。\n虛線是 ±2：超出代表漲／跌得特別多。")}</div><div class="chart" id="tk-c3"></div></div>
    </div>`;

  tkCharts.forEach((c) => { try { c.remove(); } catch (_) {} charts = charts.filter((x) => x !== c); });
  const el1 = $("#tk-c1"), el2 = $("#tk-c2"), el3 = $("#tk-c3");
  const c1 = makeChart(el1, 420), c2 = makeChart(el2, 180), c3 = makeChart(el3, 180);
  tkCharts = [c1, c2, c3];

  const candles = c1.addCandlestickSeries({ upColor: C.up, downColor: C.down, borderUpColor: C.up, borderDownColor: C.down, wickUpColor: C.up, wickDownColor: C.down, priceLineVisible: false });
  candles.setData(d.ohlc);
  const line = c1.addLineSeries({ color: C.strong, lineWidth: 1.5, priceLineVisible: false, visible: false });
  line.setData(d.ohlc.map((b) => ({ time: b.time, value: b.close })));
  const maSeries = {};
  const legend = [{ s: candles, name: d.symbol, color: C.strong, fmt: (v, b) => fmt(b.close ?? v, 2) }, { s: line, name: d.symbol, color: C.strong, fmt: (v) => fmt(v, 2) }];
  maKeys.forEach((m, i) => {
    const sr = c1.addLineSeries({ color: MA_COLORS[i % 6], lineWidth: 1.3, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    sr.setData(d.smas[m]);
    maSeries[m] = sr;
    legend.push({ s: sr, name: `${m} 日線`, color: MA_COLORS[i % 6], fmt: (v) => fmt(v, 2) });
  });
  attachLegend(c1, el1, legend);

  $("#tk-mode").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    $("#tk-mode").querySelectorAll("button").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    const isLine = b.dataset.m === "line";
    line.applyOptions({ visible: isLine }); candles.applyOptions({ visible: !isLine });
  }));
  $("#tk-chips").querySelectorAll(".chip").forEach((ch) => (ch.onclick = () => {
    const sr = maSeries[ch.dataset.ma];
    const vis = !sr.options().visible;
    sr.applyOptions({ visible: vis });
    ch.style.opacity = vis ? 1 : 0.35;
  }));

  maKeys.forEach((m, i) => {
    const sr = c2.addLineSeries({ color: MA_COLORS[i % 6], lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false });
    sr.setData(d.slopes[m]);
  });
  c2.addLineSeries({ color: C.faint, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
    .setData(d.ohlc.map((b) => ({ time: b.time, value: 0 })));
  // whitespace series so every pane shares the same bar index -> logical-range sync lines up
  [c2, c3].forEach((c) => c.addLineSeries({ visible: false }).setData(d.ohlc.map((b) => ({ time: b.time }))));
  const zs = c3.addHistogramSeries({ priceLineVisible: false });
  zs.setData(d.z.map((p) => ({ ...p, color: alpha(p.value >= 0 ? C.up : C.down, 0.75) })));
  [2, -2].forEach((v) => zs.createPriceLine({ price: v, color: C.faint, lineStyle: LC.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true }));

  syncCharts([c1, c2, c3]);
  const first = d.ohlc[0].time, last = d.ohlc.at(-1).time;
  rangeBar($("#tk-ranges"), [c1], first, last, ["1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y", "10Y", "MAX"], "1Y");
}
PAGES.technicals = pageTechnicals;
