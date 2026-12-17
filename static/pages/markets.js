"use strict";
// ================================================================== 大盤總覽 MARKETS
const CARD_ZH = { SPY: "S&P 500 ETF", QQQ: "那斯達克 100 ETF", IWM: "羅素 2000 小型股 ETF" };

/** Distinct line colours built from the theme palette (read at draw time). */
const lineColors = () => [C.blue, C.amber, C.purple, C.teal, C.up, C.down, C.accent, C.grey,
  mixHex(C.blue, C.up, 0.5), mixHex(C.amber, C.down, 0.5), mixHex(C.purple, C.teal, 0.5), mixHex(C.grey, C.amber, 0.5)];

/** Plain-language label for a drawdown (negative %). */
function ddStage(dd) {
  const x = Math.abs(dd ?? 0);
  if (x < 1) return { word: "幾乎在歷史高點", tone: "up" };
  if (x < 5) return { word: "屬於正常波動", tone: "up" };
  if (x < 10) return { word: "屬於「回檔」", tone: "warn" };
  if (x < 20) return { word: "屬於「修正」", tone: "down" };
  return { word: "已達「熊市」標準", tone: "down" };
}

function marketsInsight(d) {
  const spy = d.cards.find((c) => c.symbol === "SPY"), qqq = d.cards.find((c) => c.symbol === "QQQ");
  const items = [];
  const st = ddStage(d.spx_dd.dd);
  items.push({ tone: st.tone, text: `S&P 500 目前距離高點 <b>${sgn(d.spx_dd.dd, 1)}</b>，${st.word}（一般說法：跌不到 5% 是正常波動、5–10% 叫回檔、10–20% 叫修正、超過 20% 叫熊市）。` });
  const p200 = d.spx.pct_above_200.at(-1)?.value;
  if (p200 != null) {
    const t = p200 >= 70 ? ["up", "多數股票的長期趨勢向上，漲勢普及"] : p200 >= 50 ? ["up", "過半股票長期趨勢向上，體質尚可"] : p200 >= 30 ? ["warn", "不到一半股票長期趨勢向上，漲勢集中在少數股票"] : ["down", "多數股票處於長期下跌趨勢，市場普遍偏弱"];
    items.push({ tone: t[0], text: `S&P 500 成分股中有 <b>${fmt(p200, 0)}%</b> 站在 200 日均線之上：${t[1]}（高於 70% 算強、低於 30% 算弱）。` });
  }
  const a = d.spx;
  items.push({ tone: a.adv >= a.dec ? "up" : "down", text: `最近一個交易日 S&P 500 有 <b>${a.adv}</b> 檔上漲、<b>${a.dec}</b> 檔下跌，${a.adv >= a.dec * 1.5 ? "上漲股票明顯較多，買盤普及" : a.dec >= a.adv * 1.5 ? "下跌股票明顯較多，賣壓普及" : "漲跌家數接近，多空拉鋸"}。` });
  const secs = d.sectors.filter((s) => s.d1 != null);
  if (secs.length) {
    const by1 = [...secs].sort((x, y) => y.d1 - x.d1), byY = [...secs].filter((s) => s.ytd != null).sort((x, y) => y.ytd - x.ytd);
    items.push({ tone: "", text: `今天最強的類股是 <b>${sectorZh(by1[0].sector)}</b>（${sgn(by1[0].d1)}），最弱是 <b>${sectorZh(by1.at(-1).sector)}</b>（${sgn(by1.at(-1).d1)}）。` +
      (byY.length ? `今年以來領先的是 <b>${sectorZh(byY[0].sector)}</b>（${sgn(byY[0].ytd, 1)}），落後的是 <b>${sectorZh(byY.at(-1).sector)}</b>（${sgn(byY.at(-1).ytd, 1)}）。` : "") });
  }
  if (spy && qqq && spy.pct != null && qqq.pct != null) {
    const diff = qqq.pct - spy.pct;
    items.push({ tone: "", text: `那斯達克 100（QQQ，科技股比重高）今天 ${sgn(qqq.pct)}，S&P 500（SPY）${sgn(spy.pct)}：` +
      (Math.abs(diff) < 0.2 ? "兩者表現差不多。" : diff > 0 ? "科技、成長股相對強勢。" : "科技、成長股相對弱勢。") });
  }
  return insight(items);
}

async function pageMarkets() {
  app.innerHTML = pageHead("大盤總覽", "Markets", "一頁看懂美股大盤今天怎麼了：主要指數漲跌、離高點多遠、哪些類股強、上漲的股票是否普及。") +
    `<div class="loading">正在載入市場資料（第一次啟動要下載約 520 檔股票，可能需要一分鐘）</div>`;
  const d = await api("/api/markets");
  const card = (c) => `
    <div class="kpi"><div class="k">${c.symbol} <span class="muted">${CARD_ZH[c.symbol] || ""}</span></div>
      <div class="v">${money(c.price)}</div>
      <div class="s ${cls(c.chg)}">${sgn(c.chg, 2, "")}（${sgn(c.pct)}）</div>
      <div class="s">${c.ah != null ? `盤後 ${money(c.ah)} <span class="${cls(c.ah_pct)}">(${sgn(c.ah_pct)})</span>` : "&nbsp;"}</div></div>`;
  const dd = (name, x) => {
    const st = ddStage(x.dd);
    return `<div class="kpi"><div class="k">${name} 距高點 ${info("回撤（Drawdown）：最新收盤價比過去 10 年最高收盤價低了多少。\n數字越接近 0，代表越接近歷史高點。\n一般說法：<5% 正常波動、5–10% 回檔、10–20% 修正、>20% 熊市。")}</div>
      <div class="v ${cls(x.dd)}">${sgn(x.dd)}</div>
      <div class="s"><span class="pill ${st.tone}">${st.word.replace(/[「」]/g, "")}</span></div>
      <div class="why">高點在 ${x.high_date}，已過 ${x.days} 個交易日</div></div>`;
  };
  const ad = (name, x) => `
    <div class="kpi"><div class="k">${name} 漲跌家數 ${info("最近一個交易日，指數成分股中上漲／下跌／平盤的檔數。\n可以看出漲跌是「少數大型股帶動」還是「大多數股票一起動」。")}</div>
      <div class="v"><span class="up">${x.adv}</span> / <span class="down">${x.dec}</span></div>
      <div class="s">平盤 ${x.unch}　漲跌比 ${fmt(x.ratio)}</div></div>`;

  app.innerHTML = pageHead("大盤總覽", "Markets", "一頁看懂美股大盤今天怎麼了：主要指數漲跌、離高點多遠、哪些類股強、上漲的股票是否普及。", [
    "<b>S&P 500</b> 是美國 500 家大型公司的指數，最常被當作「美股大盤」；<b>那斯達克 100</b> 以科技股為主；<b>羅素 2000</b> 代表小型股。",
    "<b>距高點（回撤）</b>：現在比過去最高點低了多少 %，用來判斷是正常波動還是較大的下跌。",
    "<b>200 日均線</b>：過去約 10 個月的平均價格，常被當作長期趨勢線。股價在它之上，通常代表長期趨勢向上。",
    "<b>市場寬度</b>：有多少比例的股票站在均線之上。指數上漲但寬度下降，代表只有少數股票在撐盤。",
    "<b>類股</b>：把股票按產業分成 11 大類（科技、金融、能源…），看資金流向哪些產業。",
  ]) + marketsInsight(d) + `
    <div class="kpis">${d.cards.map(card).join("")}${dd("S&P 500", d.spx_dd)}${dd("那斯達克 100", d.ndx_dd)}${ad("S&P 500", d.spx)}</div>
    <div class="panel">
      <div class="ptitle">${T("類股表現", "Sector Performance")} ${info("用 11 檔類股 ETF 代表各產業的表現，依今日漲跌排序。\n「S&P 權重」是該產業占 S&P 500 總市值的比例，權重越大對大盤影響越大。\n最右邊的小圖是近 3 個月走勢。")} <span class="asof">資料日期 ${d.as_of}</span></div>
      <div class="pdesc">各產業在不同期間的漲跌幅。權重大的類股（例如資訊科技）漲跌，對大盤影響最大。</div>
      <div class="grid2" style="grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)"><div class="scroll"><table>
        <tr><th>類股</th><th>ETF</th><th class="n">S&P 權重</th><th class="n">價格</th><th class="n">今日</th><th class="n">1 週</th><th class="n">1 個月</th><th class="n">3 個月</th><th class="n">今年以來</th><th class="n">1 年</th><th class="n">近 3 月走勢</th></tr>
        ${d.sectors.map((s) => `<tr><td>${sectorZh(s.sector)}<div class="sub">${esc(s.sector)}</div></td><td class="muted">${s.etf}</td><td class="n muted">${s.weight != null ? fmt(s.weight, 1) + "%" : "—"}</td><td class="n">${money(s.price)}</td>
          ${pctCell(s.d1)}${pctCell(s.w1)}${pctCell(s.m1)}${pctCell(s.m3)}${pctCell(s.ytd)}${pctCell(s.y1)}<td class="n">${sparkline(s.spark)}</td></tr>`).join("")}
      </table></div>
      <div><div class="subtitle">${T("近一年累積報酬", "1-Year Cumulative Return")} ${info("把一年前的價格都設為 100，方便比較各類股這一年的漲跌。\n例如 120 代表一年漲了 20%。虛線是 S&P 500 大盤，在虛線上方的類股就是跑贏大盤。")}</div>
        <div class="chart" id="sec-lines"></div><div class="legend-row" id="sec-leg"></div></div></div>
    </div>
    <div id="ix-spx"></div>
    <div id="ix-ndx"></div>`;

  if (d.sector_lines) {
    const el = $("#sec-lines"), c = makeChart(el, 300);
    const etfName = Object.fromEntries(d.sectors.map((s) => [s.etf, sectorZh(s.sector)]));
    const cols = lineColors(), leg = [];
    Object.entries(d.sector_lines).forEach(([k, pts], i) => {
      const isMkt = k === "S&P 500";
      const col = isMkt ? C.strong : cols[i % cols.length];
      const s = c.addLineSeries({ color: col, lineWidth: isMkt ? 2 : 1.3, priceLineVisible: false, lastValueVisible: false, lineStyle: isMkt ? LC.LineStyle.Dashed : LC.LineStyle.Solid });
      s.setData(pts);
      leg.push({ s, name: isMkt ? "S&P 500 大盤" : etfName[k] ? `${etfName[k]} ${k}` : k, color: col, fmt: (v) => fmt(v, 1) });
    });
    attachLegend(c, el, leg);
    c.timeScale().fitContent();
    $("#sec-leg").innerHTML = leg.map((l) => `<span><i style="border-color:${l.color};background:${l.color}"></i>${l.name}</span>`).join("");
  }
  indexBlock($("#ix-spx"), "S&P 500", "SPX", "SPY", d.spx);
  indexBlock($("#ix-ndx"), "那斯達克 100", "NDX", "QQQ", d.ndx);
}

function indexBlock(root, title, code, etf, b) {
  const moverRows = (list) => list.map((r) => `
    <tr class="clickable" onclick="location.hash='#technicals?t=${esc(r.symbol)}'"><td><b>${esc(r.symbol)}</b><div class="sub">${esc(r.name)}</div></td><td>${esc(sectorZh(r.sector))}<div class="sub">${esc(r.sub)}</div></td>
    <td class="n">${money(r.price)}</td>${pctCell(r.chg)}</tr>`).join("");
  const moverTable = (list) => `<div class="scroll"><table><tr><th>股票</th><th>類股／子產業</th><th class="n">價格</th><th class="n">今日漲跌</th></tr>${moverRows(list)}</table></div>`;
  const p200 = b.pct_above_200.at(-1)?.value;
  const p200word = p200 == null ? "" : p200 >= 70 ? "強：多數股票長期向上" : p200 >= 50 ? "中性偏強" : p200 >= 30 ? "中性偏弱" : "弱：多數股票長期向下";
  const total = b.sector_breadth.reduce((a, x) => a + x.n, 0);

  root.innerHTML = `
    <h2 class="section">${title} <small>${code} · 以 ${etf} 追蹤</small></h2>
    <div class="kpis" style="max-width:780px">
      <div class="kpi"><div class="k">漲跌家數 ${info("最近一個交易日上漲／下跌／平盤的成分股檔數。")}</div><div class="v"><span class="up">${b.adv}</span> / <span class="down">${b.dec}</span></div><div class="s">平盤 ${b.unch}　漲跌比 ${fmt(b.ratio)}</div></div>
      <div class="kpi"><div class="k">站上 200 日均線比例 ${info("成分股中，收盤價高於自己 200 日均線的比例。\n>70% 代表漲勢普及；<30% 代表多數股票處於長期弱勢。")}</div><div class="v" style="${heat(p200)}">${fmt(p200, 1)}%</div><div class="s">${p200word}</div></div>
      <div class="kpi"><div class="k">成分股數</div><div class="v">${total}</div><div class="s">檔</div></div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="row-head"><div class="ptitle">${T(`${etf} 價格走勢`, "Price")} ${info(`${etf} 是追蹤 ${title} 的 ETF，每日收盤價（已含股利調整）。`)}</div><div class="ranges r1"></div></div><div class="chart c1"></div></div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("站上 200 日均線的股票比例", "% Above 200-Day MA")} ${info("每天計算成分股中有多少 % 站在自己的 200 日均線之上。\n虛線是 50%。指數創新高但這條線往下，代表上漲只靠少數股票，要留意。")}</div><div class="ranges r2"></div></div>
        <div class="pdesc">市場寬度：數字越高，上漲越普及。</div><div class="chart c2"></div></div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="ptitle">${T("今日漲幅前 10 名", "Top Gainers")}</div><div class="pdesc">點一下股票可看技術分析。</div>${moverTable(b.gainers)}</div>
      <div class="panel"><div class="ptitle">${T("今日跌幅前 10 名", "Top Losers")}</div><div class="pdesc">點一下股票可看技術分析。</div>${moverTable(b.losers)}</div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="ptitle">${T("各類股市場寬度", "Breadth by Sector")} ${info("每個類股中，收盤價高於 5／20／50／100／200 日均線的股票比例（%）。\n短天期（5、20 日）看短線氣氛，長天期（200 日）看長期趨勢。\n綠色偏高、紅色偏低（依你設定的漲跌顏色）。")}</div>
        <div class="pdesc">數字是「站上該均線的股票 %」：越高代表該產業越多股票走勢向上。</div>
        <div class="scroll"><table><tr><th>類股</th><th class="n">檔數</th><th class="n">5 日線</th><th class="n">20 日線</th><th class="n">50 日線</th><th class="n">100 日線</th><th class="n">200 日線</th></tr>
        ${b.sector_breadth.map((r) => `<tr><td>${esc(sectorZh(r.sector))}</td><td class="n muted">${r.n}</td>${[5, 20, 50, 100, 200].map((w) => `<td class="n" style="${heat(r["a" + w])}">${fmt(r["a" + w], 1)}</td>`).join("")}</tr>`).join("")}
        </table></div></div>
      <div class="panel"><div class="ptitle">${T("均線斜率", "Moving Average Slopes")} ${info("均線在最近 5 個交易日變化了多少 %（取該類股所有股票的中位數）。\n正數 = 均線往上走（趨勢向上），負數 = 均線往下走（趨勢向下）。\n短天期反應快、長天期代表大方向。")}</div>
        <div class="pdesc">正數代表該類股的趨勢在往上，負數代表往下。</div>
        <div class="scroll"><table><tr><th>類股</th><th class="n">5 日線</th><th class="n">20 日線</th><th class="n">50 日線</th><th class="n">100 日線</th><th class="n">200 日線</th></tr>
        ${b.ma_slopes.map((r) => `<tr><td>${esc(sectorZh(r.sector))}</td>${[5, 20, 50, 100, 200].map((w) => pctCell(r["s" + w])).join("")}</tr>`).join("")}
        </table></div></div>
    </div>`;

  const el1 = $(".c1", root), el2 = $(".c2", root);
  const c1 = makeChart(el1, 280);
  const s1 = c1.addAreaSeries({ lineColor: C.accent, topColor: alpha(C.accent, 0.25), bottomColor: alpha(C.accent, 0.02), lineWidth: 2, priceLineVisible: false });
  s1.setData(b.price);
  attachLegend(c1, el1, [{ s: s1, name: etf, color: C.accent, fmt: (v) => money(v) }]);
  rangeBar($(".r1", root), [c1], b.price[0].time, b.price.at(-1).time, ["1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y", "10Y"], "1Y");

  const c2 = makeChart(el2, 280);
  const s2 = c2.addAreaSeries({ lineColor: C.teal, topColor: alpha(C.teal, 0.22), bottomColor: alpha(C.teal, 0.02), lineWidth: 2, priceLineVisible: false });
  s2.setData(b.pct_above_200);
  s2.createPriceLine({ price: 50, color: C.faint, lineStyle: LC.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
  attachLegend(c2, el2, [{ s: s2, name: "站上 200 日線", color: C.teal, fmt: (v) => fmt(v, 1) + "%" }]);
  rangeBar($(".r2", root), [c2], b.pct_above_200[0].time, b.pct_above_200.at(-1).time, ["1M", "3M", "6M", "YTD", "1Y", "MAX"], "6M", false);
}
PAGES.markets = pageMarkets;
