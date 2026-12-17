"use strict";
// ================================================================== FIXED INCOME — 債券與利率
const FI_TENOR_ZH = (t) => t.replace(/^(\d+) Mo$/, "$1 個月").replace(/^(\d+) Yr$/, "$1 年期");
const FI_CURVE_ZH = { "Latest": "最新", "1 Week Ago": "一週前", "1 Month Ago": "一個月前", "Start of Year": "年初" };
const FI_SPREAD_ZH = { "BB": "BB 級", "B": "B 級", "CCC & lower": "CCC 級以下", "BBB (IG)": "BBB 級（投資級）", "HY aggregate": "高收益債整體" };
const FI_SPREAD_ROW_ZH = { "10Y − 2Y": "10年 − 2年 利差 (2s10s)", "10Y − 3M": "10年 − 3個月 利差 (3m10s)" };

/** Percentile of the last value within a series (0–100). */
function fiPercentile(points) {
  const v = points.map((p) => p.value).filter((x) => x != null);
  if (v.length < 20) return null;
  const last = v.at(-1);
  return Math.round((v.filter((x) => x < last).length / (v.length - 1)) * 100);
}
/** Mean of the last N years of a [{time, value}] series. */
function fiMean(points, years) {
  if (!points.length) return null;
  const cut = addDate(points.at(-1).time, "Y", years);
  const v = points.filter((p) => p.time >= cut && p.value != null).map((p) => p.value);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function fiInsight(d) {
  const items = [];
  const t10 = d.table.find((r) => r.tenor === "10 Yr");
  if (t10) {
    const dir = (v) => (v == null ? "—" : `${v > 0 ? "上升" : v < 0 ? "下降" : "持平"} ${fmt(Math.abs(v), 0)} 個基點`);
    items.push({
      tone: t10.m1 > 15 ? "warn" : t10.m1 < -15 ? "up" : "",
      text: `10 年期美債殖利率 <b>${fmt(t10.yield)}%</b>，一週${dir(t10.w1)}、一個月${dir(t10.m1)}。殖利率上升代表債券價格下跌，也會推高房貸、企業借款等長期資金成本；一個月變動超過 15 個基點（0.15 個百分點）算是明顯波動。`,
    });
  }
  const sp = d.table.find((r) => r.tenor === "10Y − 2Y");
  const ser = d.slopes["2s10s"] || [];
  if (sp && ser.length) {
    const neg = sp.yield < 0;
    let i = ser.length - 1;
    while (i > 0 && (ser[i].value < 0) === neg) i--;
    const since = ser[Math.min(i + 1, ser.length - 1)].time;
    const lastInv = [...ser].reverse().find((p) => p.value < 0);
    if (neg) {
      items.push({ tone: "warn", text: `殖利率曲線<b>倒掛</b>：10 年期比 2 年期低 ${fmt(Math.abs(sp.yield), 0)} 個基點，自 ${since} 起持續。短天期利率高於長天期，通常反映市場預期未來景氣轉弱、聯準會將降息，歷史上常被視為衰退前兆（但時間落差可長達一兩年）。` });
    } else {
      const reNorm = lastInv && lastInv.time >= addDate(ser.at(-1).time, "Y", 3);
      items.push({
        tone: reNorm ? "warn" : "up",
        text: `殖利率曲線<b>正常</b>（10 年期比 2 年期高 ${fmt(sp.yield, 0)} 個基點），自 ${since} 起為正。` +
          (reNorm ? `不過曲線在 ${lastInv.time} 前仍處於倒掛，「倒掛後轉正」在過去幾次經驗中往往出現在景氣放緩前後，值得留意。` : "長天期利率高於短天期是正常狀態，代表市場沒有預期景氣急轉直下。"),
      });
    }
  }
  const hy = d.spreads["HY aggregate"] || [];
  if (hy.length) {
    const last = hy.at(-1).value, pct = fiPercentile(hy), avg5 = fiMean(hy, 5);
    const level = pct == null ? "" : pct < 25 ? "偏低" : pct > 75 ? "偏高" : "中等";
    items.push({
      tone: pct == null ? "" : pct > 75 ? "down" : pct < 25 ? "up" : "",
      text: `高收益債（垃圾債）信用利差 <b>${fmt(last)}%</b>，${avg5 != null ? `5 年平均 ${fmt(avg5)}%，` : ""}在過去約 ${Math.round(hy.length / 252)} 年中位於第 ${pct} 百分位（${level}）。利差是投資人借錢給體質較差公司要求的額外報酬：低於第 25 百分位代表市場對違約不太擔心，高於第 75 百分位代表信用壓力升高。`,
    });
  }
  return insight(items);
}

async function pageFixedIncome() {
  app.innerHTML = `<div class="loading">正在載入美債與信用市場資料</div>`;
  const d = await api("/api/fixed-income");
  const curveColors = [C.accent, C.blue, C.grey, C.amber];
  const bp = (v) => pctCell(v, 1, "");

  app.innerHTML = pageHead("債券與利率", "Fixed Income",
    "美國政府借錢要付多少利息？長短天期利率的關係、以及市場對企業違約的擔心程度，都在這一頁。",
    [
      "<b>殖利率</b>：買進債券持有到期的年化報酬率。殖利率和債券價格<b>反向</b>：殖利率上升 = 債券價格下跌。",
      "<b>基點 (bp)</b>：0.01 個百分點。殖利率從 4.00% 變 4.25% 就是上升 25 個基點。",
      "<b>殖利率曲線</b>：把 1 個月到 30 年期的利率連成線。正常是向右上傾斜（借越久利息越高）；若短天期反而比長天期高，叫做<b>倒掛</b>，常被視為衰退前兆。",
      "<b>信用利差</b>：公司債利率比同期美債多出的部分，反映違約風險。利差擴大 = 市場越擔心企業還不出錢。",
      "<b>高收益債 vs 投資級債</b>：信評 BB 以下的公司債叫高收益債（俗稱垃圾債），風險與利率都較高；BBB 以上為投資級。",
    ]) + fiInsight(d) + `
    <div class="panel">
      <div class="ptitle">${T("美債殖利率與變化", "Treasury Yields")} ${info("美國財政部每天公布的各天期公債殖利率（%）。\n右邊欄位是與 1 天前、1 週前、1 個月前、年初相比的變化，單位為基點（1 bp = 0.01 個百分點）。\n財政部通常在美東下午公布，收盤後短時間內可能仍顯示前一個營業日。")} <span class="asof">資料日期 ${d.as_of}</span></div>
      <p class="pdesc">綠色／紅色代表殖利率上升／下降（依你的漲跌色設定）；殖利率上升時，債券價格是下跌的。</p>
      <div class="grid2" style="grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr)">
        <div class="scroll"><table>
          <tr><th>天期</th><th class="n">殖利率</th><th class="n">1 天<span class="sub">bp</span></th><th class="n">1 週<span class="sub">bp</span></th><th class="n">1 個月<span class="sub">bp</span></th><th class="n">今年以來<span class="sub">bp</span></th></tr>
          ${d.table.map((r) => `<tr class="${r.spread && r.tenor.startsWith("10Y − 2Y") ? "total" : ""}"><td>${r.spread ? FI_SPREAD_ROW_ZH[r.tenor] || r.tenor : FI_TENOR_ZH(r.tenor)}</td>
            <td class="n">${r.spread ? sgn(r.yield, 1, " bp") : fmt(r.yield) + "%"}</td>${bp(r.d1)}${bp(r.w1)}${bp(r.m1)}${bp(r.ytd)}</tr>`).join("")}
        </table></div>
        <div><div class="subtitle">${T("殖利率曲線", "Yield Curve")} ${info("橫軸是借款期間（左短右長），縱軸是殖利率。\n實線＝最新，虛線＝過去的曲線，可以看出整條曲線是往上移（利率普遍上升）還是往下移。\n向右上傾斜是常態；左邊比右邊高就是倒掛。")}</div><div id="curve"></div>
          <div class="legend-row">${d.curves.map((c, i) => `<span><i style="border-color:${curveColors[i]};${i === 0 ? "background:" + curveColors[i] : ""}"></i>${FI_CURVE_ZH[c.label] || c.label}（${c.date}）</span>`).join("")}</div></div>
      </div>
    </div>
    <div class="panel">
      <div class="row-head"><div class="ptitle">${T("殖利率曲線斜率走勢", "2s10s / 3m10s")} ${info("10 年期減 2 年期（2s10s）、10 年期減 3 個月期（3m10s）的利差，單位為基點。\n低於 0（虛線下方）＝曲線倒掛：短期利率高於長期，通常代表市場預期未來會降息、景氣轉弱。")} <span class="asof">資料日期 ${d.slopes_as_of}</span></div><div class="ranges" id="sl-r"></div></div>
      <p class="pdesc">線在 0 以下的期間就是倒掛期；倒掛結束、重新轉正的前後，過去常伴隨景氣放緩。</p>
      <div class="chart" id="sl-c"></div>
      <div class="legend-row"><span><i style="border-color:${C.blue}"></i>2s10s（10年 − 2年）</span><span><i style="border-color:${C.accent}"></i>3m10s（10年 − 3個月）</span></div>
    </div>
    <div class="panel">
      <div class="row-head"><div class="ptitle">${T("各信評公司債信用利差", "Credit Spreads (OAS)")} ${info("ICE BofA 公司債指數相對美債多出的利率（選擇權調整後利差，%）。\n信評越低（CCC 最差）利差越高。\n利差擴大＝市場要求更多補償，代表擔心企業違約；縮小＝風險偏好高。")} <span class="asof">資料日期 ${d.spreads_as_of}</span></div><div class="ranges" id="sp-r"></div></div>
      <p class="pdesc">線條往上衝通常發生在市場恐慌時（例如 2020 年 3 月）；平穩低檔代表信用市場平靜。</p>
      <div class="chart" id="sp-c"></div>
      <div class="legend-row" id="sp-l"></div>
    </div>
    <div class="panel">
      <div class="row-head"><div class="ptitle">${T("高收益債與投資級債殖利率", "HY & IG Effective Yields")} ${info("ICE BofA 指數的實際殖利率＝美債利率＋信用利差，也就是買這類公司債現在大約能拿到的年化報酬。")} <span class="asof">資料日期 ${d.spreads_as_of}</span></div><div class="ranges" id="yl-r"></div></div>
      <div class="chart" id="yl-c"></div>
      <div class="legend-row"><span><i style="border-color:${C.down}"></i>高收益債殖利率</span><span><i style="border-color:${C.blue}"></i>投資級債殖利率</span></div>
    </div>`;

  drawCurve($("#curve"), d.tenors, d.curves, curveColors);

  const timeChart = (elId, rId, sets, initial, fmtv) => {
    const el = $(elId);
    const c = makeChart(el, 320);
    const leg = [];
    let first = null, last = null;
    for (const s of sets) {
      const sr = c.addLineSeries({ color: s.color, lineWidth: 1.5, priceLineVisible: false });
      sr.setData(s.data);
      leg.push({ s: sr, name: s.name, color: s.color, fmt: fmtv });
      if (s.data.length) {
        if (!first || s.data[0].time < first) first = s.data[0].time;
        if (!last || s.data.at(-1).time > last) last = s.data.at(-1).time;
      }
    }
    attachLegend(c, el, leg);
    rangeBar($(rId), [c], first, last, ["3M", "6M", "YTD", "1Y", "3Y", "5Y", "MAX"], initial, true);
    return c;
  };
  const sl = timeChart("#sl-c", "#sl-r", [
    { name: "2s10s", color: C.blue, data: d.slopes["2s10s"] },
    { name: "3m10s", color: C.accent, data: d.slopes["3m10s"] },
  ], "3Y", (v) => fmt(v, 0) + " bp");
  sl.addLineSeries({ color: C.faint, lineWidth: 1, lineStyle: LC.LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false })
    .setData(d.slopes["2s10s"].map((p) => ({ time: p.time, value: 0 })));

  const spColors = { "BB": C.teal, "B": C.amber, "CCC & lower": C.down, "BBB (IG)": C.blue, "HY aggregate": C.grey };
  timeChart("#sp-c", "#sp-r", Object.entries(d.spreads).map(([k, v]) => ({ name: FI_SPREAD_ZH[k] || k, color: spColors[k] || C.purple, data: v })), "1Y", (v) => fmt(v, 2) + "%");
  $("#sp-l").innerHTML = Object.keys(d.spreads).map((k) => `<span><i style="border-color:${spColors[k] || C.purple}"></i>${FI_SPREAD_ZH[k] || k}</span>`).join("");
  timeChart("#yl-c", "#yl-r", [
    { name: "高收益債", color: C.down, data: d.yields["HY effective yield"] },
    { name: "投資級債", color: C.blue, data: d.yields["IG effective yield"] },
  ], "1Y", (v) => fmt(v, 2) + "%");
}

/** Yield curve (x = maturity) as a small SVG — lightweight-charts is time-based only. */
function drawCurve(el, tenors, curves, colors) {
  const W = Math.max(el.clientWidth || 520, 320), H = 300, L = 48, R = 12, T = 12, B = 30;
  const all = curves.flatMap((c) => c.points).filter((v) => v != null);
  const lo = Math.floor((Math.min(...all) - 0.1) * 4) / 4, hi = Math.ceil((Math.max(...all) + 0.1) * 4) / 4;
  const x = (i) => L + (i / (tenors.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const step = hi - lo > 3 ? 0.5 : 0.25;
  const short = (t) => t.replace(/^(\d+) Mo$/, "$1月").replace(/^(\d+) Yr$/, "$1年");
  let svg = `<svg width="${W}" height="${H}" style="background:${C.bg}">`;
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${C.grid}"/><text x="${L - 6}" y="${y(v) + 4}" fill="${C.text}" font-size="11" text-anchor="end">${v.toFixed(2)}%</text>`;
  }
  tenors.forEach((t, i) => { svg += `<text x="${x(i)}" y="${H - 10}" fill="${C.text}" font-size="11" text-anchor="middle">${short(t)}</text>`; });
  curves.slice().reverse().forEach((c, ri) => {
    const ci = curves.length - 1 - ri;
    const pts = c.points.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ");
    svg += `<polyline fill="none" stroke="${colors[ci]}" stroke-width="${ci === 0 ? 2.4 : 1.4}" ${ci === 0 ? "" : 'stroke-dasharray="4 3"'} points="${pts}"/>`;
    if (ci === 0) c.points.forEach((v, i) => { if (v != null) svg += `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${colors[0]}"><title>${FI_TENOR_ZH(tenors[i])}：${v}%</title></circle>`; });
  });
  el.innerHTML = svg + "</svg>";
}
PAGES["fixed-income"] = pageFixedIncome;
