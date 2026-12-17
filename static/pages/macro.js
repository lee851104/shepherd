"use strict";
// ================================================================== MACRO — 總體經濟
const MACRO_ROW_ZH = {
  "Chicago Fed NAI (3-mo)": "芝加哥聯準銀行全國活動指數（3個月均）",
  "Atlanta Fed GDPNow": "亞特蘭大聯準銀行 GDPNow 即時預估",
  "Real GDP": "實質 GDP 成長率",
  "Industrial Production": "工業生產",
  "Real Retail Sales": "實質零售銷售",
  "Personal Income": "個人所得",
  "Personal Spending": "個人消費支出",
  "Empire State Mfg": "紐約州製造業指數",
  "Philly Fed Mfg": "費城聯準銀行製造業指數",
  "Unemployment Rate": "失業率",
  "Nonfarm Payrolls": "非農就業人數變化",
  "Avg Hourly Earnings": "平均時薪",
  "Job Openings (JOLTS)": "職缺數（JOLTS）",
  "Headline PCE": "PCE 物價指數（整體）",
  "Core PCE (ex food & energy)": "核心 PCE（不含食品與能源）",
  "Trimmed Mean PCE — 1M ann.": "截尾平均 PCE — 1個月年化",
  "Trimmed Mean PCE — 6M ann.": "截尾平均 PCE — 6個月年化",
  "Trimmed Mean PCE — 12M": "截尾平均 PCE — 12個月",
  "Headline CPI": "CPI 消費者物價（整體）",
  "Core CPI (ex food & energy)": "核心 CPI（不含食品與能源）",
};
const MACRO_UNIT_ZH = {
  "vs trend": "相對趨勢", "SAAR %": "年化 %", "QoQ SAAR %": "季增年化 %", "YoY %": "年增率 %", "MoM %": "月增率 %",
  "Index": "指數", "%": "%", "MoM (k)": "月增（千人）", "k": "千個", "Ann. %": "年化 %",
};
// +1 = higher is good for the economy, −1 = higher is bad, 0 = neither (coloured neutrally)
const MACRO_DIR = { UNRATE: -1, CES0500000003: 0, PCEPI: -1, PCEPILFE: -1, PCETRIM1M158SFRBDAL: -1, PCETRIM6M680SFRBDAL: -1, PCETRIM12M159SFRBDAL: -1, CPIAUCSL: -1, CPILFESL: -1 };
const MACRO_COM_ZH = {
  "Gold (USD/oz)": "黃金（美元/盎司）", "Silver (USD/oz)": "白銀（美元/盎司）", "Platinum (USD/oz)": "白金（美元/盎司）",
  "Palladium (USD/oz)": "鈀金（美元/盎司）", "WTI Crude Oil (USD/bbl)": "WTI 原油（美元/桶）", "Copper (USD/lb)": "銅（美元/磅）",
  "Natural Gas (USD/MMBtu)": "天然氣（美元/百萬英熱單位）", "Uranium (URA ETF)": "鈾（以 URA ETF 代替）", "US Dollar Index (DXY)": "美元指數（DXY）",
};
const MACRO_OFR_ZH = { Credit: "信用", "Equity valuation": "股市評價", "Safe assets": "避險資產", Funding: "資金市場", Volatility: "波動度" };
const MACRO_REGIME_ZH = {
  "Reflation": ["再通膨", "景氣高於趨勢、物價也在升溫：經濟熱，聯準會較難降息。"],
  "Goldilocks": ["金髮女孩", "景氣高於趨勢、通膨降溫：不冷不熱，對股市通常最友善。"],
  "Stagflation": ["停滯性通膨", "成長低於趨勢，但物價仍在升溫：景氣變慢卻不容易靠降息救經濟，是最棘手的組合。"],
  "Disinflationary slowdown": ["通膨降溫的放緩期", "成長低於趨勢、通膨也在降溫：景氣轉弱，但給了聯準會降息空間。"],
};
const macroMonth = (m) => {   // "Oct 2026" → "2026/10"
  const i = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(String(m).slice(0, 3));
  const y = String(m).match(/\d{4}/);
  return i < 0 || !y ? m : `${y[0]}/${String(i + 1).padStart(2, "0")}`;
};

/** Cell colour vs the series' own 5-year history: good direction → up colour, bad → down colour, neutral → blue. Intensity = |z|. */
function zColor(v, mean, std, dir = 1) {
  if (v == null || mean == null || !std) return "";
  const z = Math.max(-2.5, Math.min(2.5, (v - mean) / std)) / 2.5;
  const a = (Math.abs(z) * 0.45).toFixed(3);
  if (!dir) return `background:${alpha(C.blue, a)}`;
  return `background:${alpha(z * dir >= 0 ? C.up : C.down, a)}`;
}

function macroTable(title, en, tip, rows, months) {
  const f = (v, unit) => (v == null ? "—" : unit === "k" ? fmt(v, 0) : unit === "MoM (k)" ? sgn(v, 0, "") : fmt(v, 2));
  return `<div class="panel"><div class="row-head"><div class="ptitle">${T(title, en)} ${info(tip)}</div><div class="msg">最近 12 個月</div></div>
    <div class="scroll"><table>
      <tr><th>指標</th><th>單位</th>${months.map((m) => `<th class="n">${macroMonth(m)}</th>`).join("")}</tr>
      ${rows.map((r) => `<tr><td title="${esc(r.label)}（FRED 代碼 ${r.sid}）">${esc(MACRO_ROW_ZH[r.label] || r.label)}</td><td class="muted">${esc(MACRO_UNIT_ZH[r.unit] || r.unit)}</td>
        ${r.values.map((v) => `<td class="hc" style="${zColor(v, r.mean, r.std, MACRO_DIR[r.sid] ?? 1)}">${f(v, r.unit)}</td>`).join("")}</tr>`).join("")}
    </table></div></div>`;
}

/** last non-null value in a row, and the value n months before it */
function macroLast(row, back = 3) {
  if (!row) return {};
  const v = row.values;
  let i = v.length - 1;
  while (i >= 0 && v[i] == null) i--;
  if (i < 0) return {};
  let j = i - back;
  while (j >= 0 && v[j] == null) j--;
  return { now: v[i], prev: j >= 0 ? v[j] : null };
}

function macroInsight(d) {
  const items = [];
  const [rzh, rdesc] = MACRO_REGIME_ZH[d.regime] || [d.regime, ""];
  items.push({ tone: d.regime === "Goldilocks" ? "up" : d.regime === "Stagflation" ? "down" : "warn", text: `景氣象限目前落在<b>「${rzh}」</b>：${rdesc}` });

  const fed = d.fed || {};
  const h12 = (fed.horizons || []).find((h) => h.horizon === "12M") || (fed.horizons || []).at(-1);
  if (h12) {
    const n = Math.abs(h12.moves);
    const word = n < 0.5 ? "大致維持利率不變" : `${h12.moves < 0 ? "降息" : "升息"}約 ${fmt(n, 1)} 碼`;
    items.push({ tone: n < 0.5 ? "" : h12.moves < 0 ? "up" : "down", text: `利率期貨顯示，市場預期聯準會未來 ${h12.horizon.replace("M", "")} 個月<b>${word}</b>（1 碼 = 0.25 個百分點；目前有效利率 ${fmt(fed.effr)}%，屆時約 ${fmt(h12.rate)}%）。` });
  }

  const pce = macroLast(d.inflation.find((r) => r.sid === "PCEPILFE"));
  if (pce.now != null) {
    const trend = pce.prev == null ? "" : pce.now > pce.prev + 0.05 ? "比 3 個月前升溫" : pce.now < pce.prev - 0.05 ? "比 3 個月前降溫" : "與 3 個月前差不多";
    items.push({ tone: pce.now > 2.5 ? "warn" : "up", text: `聯準會最看重的通膨指標「核心 PCE」年增 <b>${fmt(pce.now)}%</b>，${trend}；官方目標是 2%，${pce.now > 2.5 ? "仍明顯高於目標（超過 2.5% 視為偏高）" : "已接近目標"}。` });
  }
  const un = macroLast(d.labor.find((r) => r.sid === "UNRATE"), 6);
  const nfp = d.labor.find((r) => r.sid === "PAYEMS");
  if (un.now != null) {
    const nv = nfp ? nfp.values.filter((v) => v != null).slice(-3) : [];
    const avg3 = nv.length ? nv.reduce((a, b) => a + b, 0) / nv.length : null;
    const rising = un.prev != null && un.now - un.prev >= 0.3;
    items.push({ tone: rising ? "down" : "up", text: `失業率 <b>${fmt(un.now, 1)}%</b>${un.prev != null ? `（半年前 ${fmt(un.prev, 1)}%）` : ""}${avg3 != null ? `，近 3 個月非農就業平均每月${avg3 >= 0 ? "增加" : "減少"} ${fmt(Math.abs(avg3), 0)} 千人` : ""}。${rising ? "半年內失業率上升 0.3 個百分點以上，就業市場在降溫。" : "半年內失業率變化不到 0.3 個百分點，就業市場大致穩定。"}` });
  }

  const nf = d.nfci.at(-1)?.value, of = d.ofr.total.at(-1)?.value;
  if (nf != null || of != null) {
    const parts = [];
    if (nf != null) parts.push(`金融情勢指數 ${fmt(nf, 2)}（${nf < 0 ? "低於 0，資金環境比平均寬鬆" : "高於 0，資金環境比平均緊縮"}）`);
    if (of != null) parts.push(`OFR 金融壓力指數 ${fmt(of, 2)}（${of < 0 ? "低於 0，壓力低於平均" : "高於 0，壓力高於平均"}）`);
    items.push({ tone: (nf ?? 0) > 0 || (of ?? 0) > 0 ? "warn" : "up", text: parts.join("；") + "。" });
  }
  return insight(items);
}

async function pageMacro() {
  app.innerHTML = `<div class="loading">正在載入總經資料（第一次約需 40 秒，之後會快取）</div>`;
  const d = await api("/api/macro");
  const fed = d.fed || {};
  const m = d.regime_text.match(/CFNAI 3-mo ([+\-−]?[\d.]+)\).*6M ([\d.]+)% vs 12M ([\d.]+)%/);
  const [rzh] = MACRO_REGIME_ZH[d.regime] || [d.regime];
  const legend = `<div class="legend-row" style="justify-content:flex-start;margin:-6px 0 14px">
    <span>表格顏色＝與該指標自己過去 5 年平均相比：</span>
    <span><i style="background:${alpha(C.up, 0.4)};border-color:${C.up}"></i>對經濟較好</span>
    <span><i style="background:${alpha(C.down, 0.4)};border-color:${C.down}"></i>對經濟較差</span>
    <span><i style="background:${alpha(C.blue, 0.4)};border-color:${C.blue}"></i>中性（只表示高於／低於平均）</span>
    <span>顏色越深＝偏離平均越多；失業率、通膨是越高越差</span></div>`;

  app.innerHTML = pageHead("總體經濟", "Macro",
    "美國經濟現在是熱還是冷？通膨有沒有降溫？市場預期聯準會接下來會降息還是升息？",
    [
      "<b>景氣象限</b>：用「成長高於或低於趨勢」×「通膨升溫或降溫」分成四種狀態，幫助判斷目前的經濟環境。",
      "<b>表格顏色</b>：每個數字都和它自己過去 5 年的平均比較（統計上叫 z 分數），顏色越深代表越不尋常。",
      "<b>PCE 與 CPI</b>：兩種物價指標。聯準會的 2% 通膨目標是用 PCE；「核心」是去掉波動大的食品和能源。",
      "<b>降息幾碼</b>：從聯邦基金利率期貨價格反推市場預期（隱含利率 = 100 − 期貨價格）。1 碼 = 0.25 個百分點。",
      "<b>金融情勢／壓力指數</b>：0 代表歷史平均；高於 0 代表借錢較難、市場較緊張。",
    ]) + macroInsight(d) + `
    <div class="regime">${macroMonth(d.regime_month)} 景氣象限：<b>${esc(rzh)}</b> <span class="muted">(${esc(d.regime)})</span> —
      成長${d.regime_text.includes("above trend") ? "高於" : "低於"}趨勢${m ? `（全國活動指數 3 個月均 ${m[1]}）` : ""}，
      通膨${d.regime_text.includes("accelerating") ? "升溫中" : "降溫中"}${m ? `（截尾平均 PCE 6 個月年化 ${m[2]}%，12 個月 ${m[3]}%）` : ""}
      ${info("簡單的 2×2 判斷：\n成長：芝加哥聯準銀行全國活動指數 3 個月平均 > 0 代表高於長期趨勢。\n通膨：達拉斯聯準銀行截尾平均 PCE 的 6 個月年化若高於 12 個月，代表近期在升溫。")}</div>
    ${legend}
    ${macroTable("經濟成長與活動", "Growth & Activity", "生產、零售、所得、消費等指標，判斷經濟動能。\n顏色是和各指標自己過去 5 年的平均相比。", d.growth, d.months)}
    ${macroTable("就業市場", "Labor Market", "失業率、每月新增非農就業（千人）、時薪年增率、職缺數（千個）。\n失業率越高顏色越偏「較差」；時薪成長對經濟好壞不一，以藍色中性表示。", d.labor, d.months)}
    ${macroTable("通膨（PCE 與 CPI）", "Inflation", "除特別註明外都是年增率 %。截尾平均 PCE 由達拉斯聯準銀行計算，去掉極端漲跌的品項，較能反映物價趨勢。\n通膨越高顏色越偏「較差」。", d.inflation, d.months)}
    <div class="grid2">
      <div class="panel"><div class="ptitle">${T("市場預期的聯準會利率路徑", "Fed Funds Futures")} ${info("用 CME 30 天期聯邦基金利率期貨（Yahoo 資料）推算：每個月份的隱含平均利率 = 100 − 期貨價格。\n虛線是目前的有效聯邦基金利率；線低於虛線代表市場預期降息。")} <span class="asof">${fed.effr != null ? `目前有效利率 ${fmt(fed.effr)}%（${fed.effr_date}）` : ""}</span></div>
        <p class="pdesc">線往下走＝市場預期降息；往上走＝預期升息。</p>
        ${fed.error ? `<div class="err-box">${esc(fed.error)}</div>` : `<div class="chart" id="fed-c"></div>`}</div>
      <div class="panel"><div class="ptitle">${T("各期間預期", "By Horizon")} ${info("比較 3、6、12 個月後的隱含利率與目前有效利率的差距；除以 25 個基點即為「幾碼」。\n負數＝預期降息，正數＝預期升息。")}</div>
        ${fed.horizons ? `<table><tr><th>期間</th><th class="n">隱含利率</th><th class="n">與目前差距<span class="sub">bp</span></th><th class="n">碼數</th><th>市場預期</th></tr>
          ${fed.horizons.map((h) => `<tr><td>${h.horizon.replace("M", " 個月後")}</td><td class="n">${fmt(h.rate, 3)}%</td>${pctCell(h.bps, 1, "")}<td class="n">${sgn(h.moves, 2, "")}</td><td><span class="pill ${Math.abs(h.moves) < 0.2 ? "neutral" : h.moves > 0 ? "down" : "up"}">${Math.abs(h.moves) < 0.2 ? "按兵不動" : h.moves > 0 ? "升息" : "降息"}</span></td></tr>`).join("")}</table>
          <div class="subtitle" style="margin-top:14px">各月份期貨隱含利率（%）</div>
          <div class="scroll"><table><tr>${fed.path.map((p) => `<th class="n">${p.month.replace("-", "/")}</th>`).join("")}</tr><tr>${fed.path.map((p) => `<td class="n">${fmt(p.rate, 3)}</td>`).join("")}</tr></table></div>` : ""}</div>
    </div>
    <div class="grid2">
      <div class="panel"><div class="row-head"><div class="ptitle">${T("芝加哥聯準銀行金融情勢指數", "NFCI")} ${info("綜合利率、信用、股市、槓桿等 100 多項指標。\n0 = 歷史平均；高於 0 = 資金環境比平均緊（借錢較難）；低於 0 = 比平均寬鬆。")}</div><div class="ranges" id="nfci-r"></div></div>
        <p class="pdesc">低於虛線（0）代表金融環境寬鬆。</p><div class="chart" id="nfci-c"></div></div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("OFR 金融壓力指數", "OFR Financial Stress Index")} ${info("美國財政部金融研究辦公室每日公布。\n0 = 平均壓力；高於 0 = 壓力高於平均。\n細線是各類別（信用、股市評價、避險資產、資金市場、波動度）對總分的貢獻。")} <span class="asof">資料日期 ${d.ofr_as_of}</span></div><div class="ranges" id="ofr-r"></div></div>
        <p class="pdesc">粗線是總分；看哪條細線往上推，就知道壓力來自哪裡。</p><div class="chart" id="ofr-c"></div><div class="legend-row" id="ofr-l"></div></div>
    </div>
    <div class="panel"><div class="ptitle">${T("原物料與美元", "Commodities & USD")} ${info("Yahoo 近月期貨價格。鈾沒有 Yahoo 期貨資料，以鈾礦 ETF（URA）代替。\n銅常被視為景氣溫度計；美元走強通常會壓抑原物料價格。")}</div>
      <div class="scroll"><table><tr><th>品項</th><th class="n">價格</th><th class="n">1 天</th><th class="n">1 週</th><th class="n">1 個月</th><th class="n">今年以來</th><th class="n">1 年</th><th class="n">近 3 個月走勢</th></tr>
      ${d.commodities.map((c) => `<tr><td>${esc(MACRO_COM_ZH[c.label] || c.label)} <span class="muted">${esc(c.symbol)}</span></td><td class="n">${fmt(c.price, c.price < 20 ? 3 : 2)}</td>${pctCell(c.d1)}${pctCell(c.w1)}${pctCell(c.m1)}${pctCell(c.ytd)}${pctCell(c.y1)}<td class="n">${sparkline(c.spark)}</td></tr>`).join("")}
      </table></div></div>`;

  if (!fed.error && fed.path) {
    const el = $("#fed-c"), c = makeChart(el, 260);
    const s = c.addLineSeries({ color: C.accent, lineWidth: 2, priceLineVisible: false, pointMarkersVisible: true });
    s.setData(fed.path.map((p) => ({ time: p.month + "-01", value: p.rate })));
    s.createPriceLine({ price: fed.effr, color: C.faint, lineStyle: LC.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: true, title: "目前" });
    attachLegend(c, el, [{ s, name: "隱含利率", color: C.accent, fmt: (v) => fmt(v, 3) + "%" }]);
    c.timeScale().fitContent();
  }

  const nEl = $("#nfci-c"), nc = makeChart(nEl, 260);
  const ns = nc.addAreaSeries({ lineColor: C.blue, topColor: alpha(C.blue, 0.25), bottomColor: alpha(C.blue, 0.02), lineWidth: 1.5, priceLineVisible: false });
  ns.setData(d.nfci);
  ns.createPriceLine({ price: 0, color: C.faint, lineStyle: LC.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
  attachLegend(nc, nEl, [{ s: ns, name: "NFCI", color: C.blue, fmt: (v) => fmt(v, 3) }]);
  rangeBar($("#nfci-r"), [nc], d.nfci[0].time, d.nfci.at(-1).time, ["6M", "1Y", "3Y", "MAX"], "3Y", false);

  const oEl = $("#ofr-c"), oc = makeChart(oEl, 260);
  const ofrCol = { Credit: C.blue, "Equity valuation": C.purple, "Safe assets": C.amber, Funding: C.teal, Volatility: C.down };
  const leg = [];
  for (const [k, col] of Object.entries(ofrCol)) {
    const s = oc.addLineSeries({ color: col, lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    s.setData(d.ofr[k]);
    leg.push({ s, name: MACRO_OFR_ZH[k] || k, color: col, fmt: (v) => fmt(v, 2) });
  }
  const tot = oc.addLineSeries({ color: C.strong, lineWidth: 2, priceLineVisible: false });
  tot.setData(d.ofr.total);
  tot.createPriceLine({ price: 0, color: C.faint, lineStyle: LC.LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false });
  leg.unshift({ s: tot, name: "總分", color: C.strong, fmt: (v) => fmt(v, 2) });
  attachLegend(oc, oEl, leg);
  $("#ofr-l").innerHTML = leg.map((l) => `<span><i style="border-color:${l.color}"></i>${l.name}</span>`).join("");
  rangeBar($("#ofr-r"), [oc], d.ofr.total[0].time, d.ofr.total.at(-1).time, ["3M", "6M", "1Y", "3Y", "MAX"], "1Y", false);
}

PAGES.macro = pageMacro;
