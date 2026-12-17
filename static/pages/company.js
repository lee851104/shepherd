"use strict";
// ================================================================== COMPANY PAGES (VAL, FA, DVD, CF, DCF, SOTP, RV)
// Plain-language Chinese presentation; colours come from the theme-aware C.* palette.

/** Big dollar amounts in Chinese units: 兆 / 億 美元. */
const bn = (v, d = 1) => (v == null ? "—" : Math.abs(v) >= 1e12 ? fmt(v / 1e12, 2) + " 兆美元" : Math.abs(v) >= 1e8 ? fmt(v / 1e8, d >= 1 ? 0 : d) + " 億美元" : fmt(v / 1e6, 0) + " 百萬美元");
/** Values already in $ millions (tables): negatives in parentheses, accounting style. */
const mm = (v, d = 0) => (v == null ? "—" : v < 0 ? `(${fmt(-v, d)})` : fmt(v, d));
/** $ millions → 億美元 text for sentences. */
const mToYi = (v) => (v == null ? "—" : Math.abs(v) >= 1e6 ? fmt(v / 1e6, 2) + " 兆美元" : fmt(v / 100, 0) + " 億美元");
const mult = (v) => (v == null ? "—" : fmt(v, 1) + " 倍");
const pct1 = (v) => (v == null ? "—" : fmt(v, 1) + "%");
const yr = (p) => p.slice(0, 4);
const qlabel = (p) => { const d = new Date(p + "T00:00:00Z"); return `${String(d.getUTCFullYear())} Q${Math.floor(d.getUTCMonth() / 3) + 1}`; };
const kpi = (label, value, opt = {}) => `<div class="kpi"><div class="k">${label}</div><div class="v ${opt.cls || ""}">${value}</div>${opt.s ? `<div class="s">${opt.s}</div>` : ""}${opt.why ? `<div class="why">${opt.why}</div>` : ""}</div>`;

/** Bars (right axis) + line (left axis) on a period axis. */
function barLineChart(el, periods, bars, line, opt) {
  const barCol = opt.barColor || alpha(C.blue, 0.7);
  const c = makeChart(el, 250, { leftPriceScale: { visible: !!line, borderColor: C.line } });
  const hb = c.addHistogramSeries({ color: barCol, priceLineVisible: false, lastValueVisible: false, priceScaleId: "right" });
  hb.setData(periods.map((p, i) => (bars[i] == null ? { time: p } : { time: p, value: bars[i], color: bars[i] < 0 ? alpha(C.down, 0.75) : barCol })));
  const leg = [{ s: hb, name: opt.barName, color: barCol, fmt: opt.barFmt }];
  if (line) {
    const ls = c.addLineSeries({ color: C.amber, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceScaleId: "left", pointMarkersVisible: true });
    ls.setData(periods.map((p, i) => (line[i] == null ? { time: p } : { time: p, value: line[i] })));
    leg.push({ s: ls, name: opt.lineName, color: C.amber, fmt: opt.lineFmt });
  }
  attachLegend(c, el, leg);
  c.timeScale().fitContent();
  return c;
}

function multiLineChart(el, periods, sets) {
  const c = makeChart(el, 250);
  const leg = sets.map((s) => {
    const ls = c.addLineSeries({ color: s.color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, pointMarkersVisible: true });
    ls.setData(periods.map((p, i) => (s.values[i] == null ? { time: p } : { time: p, value: s.values[i] })));
    return { s: ls, name: s.name, color: s.color, fmt: (v) => fmt(v, 1) + "%" };
  });
  attachLegend(c, el, leg);
  c.timeScale().fitContent();
  return c;
}
const legendRow = (items) => `<div class="legend-row">${items.map(([name, col]) => `<span><i style="background:${col};border-color:${col}"></i>${name}</span>`).join("")}</div>`;
const freqButtons = (id) => `<div class="ranges" id="${id}"><button data-f="annual">年度</button><button data-f="quarterly">季度</button></div>`;

// ------------------------------------------------------------------ VAL
let valFreq = "annual", valData = null;
function pageVal() {
  companyBar("估值與體質", "Valuation & Quality", async (t, body, msg) => {
    valData = await api(`/api/company/overview?t=${t}`);
    const d = valData;
    msg.textContent = `${d.name} · 最新財報期間 ${d.as_of}（資料來源：SEC 財報＋即時股價）`;
    const m = d.multiples, q = d.quality, qp = d.quality_prev;
    const arrow = (now, prev, higherBetter = true) => {
      if (now == null || prev == null) return "";
      const up = now > prev, good = up === higherBetter;
      return ` <span class="${good ? "up" : "down"}" style="font-size:12px" title="${good ? "比一年前好" : "比一年前差"}">${up ? "▲" : "▼"}</span>`;
    };
    const qc = (label, key, why, f = pct1, hb = true) => kpi(label, `${f(q[key])}${arrow(q[key], qp[key], hb)}`, { s: `一年前 ${f(qp[key])}`, why });

    // ---- 重點解讀
    const tracked = [["gross_m", 1], ["op_m", 1], ["net_m", 1], ["roe", 1], ["roic", 1], ["fcf_m", 1], ["growth", 1], ["nd_ebitda", 0]];
    let better = 0, worse = 0;
    tracked.forEach(([k, hb]) => { if (q[k] == null || qp[k] == null || q[k] === qp[k]) return; ((q[k] > qp[k]) === !!hb) ? better++ : worse++; });
    const ins = [];
    if (m.pe != null) ins.push({ tone: m.pe > 35 ? "warn" : "", text: `本益比約 <b>${fmt(m.pe, 1)} 倍</b>：公司每賺 1 美元，投資人願意付約 ${fmt(m.pe, 0)} 美元買它。${m.pe > 35 ? "明顯高於美股大盤長期常見的 15–25 倍，代表市場預期它未來會快速成長，若成長不如預期，股價容易修正。" : m.pe < 15 ? "低於大盤常見區間，市場對它的成長期待較保守，或產業本身估值偏低。" : "大致落在美股大盤常見的 15–25 倍附近。"}` });
    else ins.push({ tone: "warn", text: "最近四季每股盈餘為負（虧損），本益比無法計算，估值需改看營收或現金流相關指標。" });
    if (better + worse) ins.push({ tone: better > worse ? "up" : better < worse ? "down" : "", text: `和一年前相比，${better + worse} 項體質指標中有 <b>${better} 項變好、${worse} 項變差</b>${better > worse ? "，整體獲利體質在改善。" : better < worse ? "，整體獲利體質在轉弱，值得留意原因。" : "，大致持平。"}` });
    if (q.growth != null) ins.push({ tone: toneOf(q.growth), text: `最近四季營收比去年同期 <b>${updown(q.growth, "成長", "衰退")} ${fmt(Math.abs(q.growth), 1)}%</b>${q.growth > 20 ? "，屬於高成長。" : q.growth > 5 ? "，穩定成長。" : q.growth >= 0 ? "，成長偏慢。" : "，營收正在縮水。"}` });
    if (q.rule40 != null) ins.push({ tone: q.rule40 >= 40 ? "up" : "", text: `「40 法則」分數（營收成長率＋自由現金流率）為 <b>${fmt(q.rule40, 0)}%</b>：${q.rule40 >= 40 ? "超過 40%，成長與賺現金的能力兼顧得很好。" : "低於 40%，成長或現金獲利其中一項還不夠強（這個標準主要用在科技／軟體公司）。"}` });
    if (q.nd_ebitda != null) ins.push({ tone: q.nd_ebitda < 1 ? "up" : q.nd_ebitda > 3 ? "down" : "", text: q.nd_ebitda < 0 ? `手上現金比借款還多（淨現金），財務非常穩健。` : `淨負債約為一年 EBITDA 的 <b>${fmt(q.nd_ebitda, 1)} 倍</b>：${q.nd_ebitda < 1 ? "低於 1 倍，負債負擔輕。" : q.nd_ebitda > 3 ? "高於 3 倍，負債偏高，利率上升或獲利下滑時壓力較大。" : "介於 1–3 倍，屬一般水準。"}` });

    body.innerHTML = `
      <h2 class="section">${esc(d.ticker)} <small>${esc(d.name)} · 股價 ${money(d.price)}</small></h2>
      ${insight(ins)}
      <div class="grid2">
        <div class="panel"><div class="ptitle">${T("估值倍數", "Valuation Multiples")} ${info("用「股價」對照公司「最近四季（TTM）」的財報數字，看現在買貴不貴。\n倍數越高＝市場越看好（也越貴）。\n企業價值 EV＝市值＋借款−現金，可想成「把整間公司連債務一起買下」的價格。\nEBITDA＝營業利益＋折舊攤銷，大致代表本業賺現金的能力。")}</div>
          <p class="pdesc">同產業比較才有意義，可到「同業比較」頁對照。</p>
          <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:0">
            ${kpi(T("本益比", "P/E"), mult(m.pe), { why: "股價 ÷ 每股盈餘" })}${kpi(T("股價營收比", "P/S"), mult(m.ps), { why: "市值 ÷ 營收" })}${kpi(T("股價淨值比", "P/B"), mult(m.pb), { why: "市值 ÷ 帳上淨值" })}
            ${kpi(T("EV / EBITDA", ""), mult(m.ev_ebitda), { why: "併購估值最常用" })}${kpi(T("EV / 營收", ""), mult(m.ev_rev), { why: "適合尚未獲利的公司" })}${kpi(T("每股盈餘", "EPS"), money(m.eps), { why: "最近四季合計" })}
            ${kpi(T("市值", "Market Cap"), bn(m.mcap, 2))}${kpi(T("企業價值", "EV"), bn(m.ev, 2))}<div class="kpi" style="visibility:hidden"></div></div></div>
        <div class="panel"><div class="ptitle">${T("獲利能力與體質", "Profitability & Quality")} ${info("都以最近四季（TTM）計算。\n▲▼ 和「一年前的最近四季」比較，上漲色＝變好、下跌色＝變差（負債類指標下降才算變好）。\nROE 用平均股東權益；ROIC＝營業利益×(1−21%)÷(借款＋股東權益−現金)。\n現金轉換率＝自由現金流÷淨利，越接近或超過 100% 代表帳上獲利真的有收到現金。")}</div>
          <p class="pdesc">看公司「會不會賺錢、賺的是不是真金白銀、負債重不重」。</p>
          <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:0">
            ${qc(T("毛利率", "Gross"), "gross_m", "每 100 元營收扣掉成本剩多少")}${qc(T("營業利益率", "Operating"), "op_m", "再扣掉研發、管銷後的本業獲利")}${qc(T("淨利率", "Net"), "net_m", "最後真正落袋的比例")}
            ${qc(T("股東權益報酬率", "ROE"), "roe", "股東的錢一年賺回多少 %")}${qc(T("投入資本報酬率", "ROIC"), "roic", "所有投入事業的錢的回報")}${qc(T("自由現金流率", "FCF"), "fcf_m", "每 100 元營收產生的可自由運用現金")}
            ${qc(T("營收年成長", "YoY"), "growth", "和去年同期比", (v) => sgn(v, 1))}${qc(T("40 法則", "Rule of 40"), "rule40", "成長率＋自由現金流率，≥40% 為佳", (v) => (v == null ? "—" : fmt(v, 0) + "%"))}${qc(T("現金轉換率", "Cash Conversion"), "cash_conv", "獲利有多少變成現金", (v) => (v == null ? "—" : fmt(v, 0) + "%"))}
            ${qc(T("淨負債 / EBITDA", "Leverage"), "nd_ebitda", "幾年本業現金可還清借款；負值＝淨現金", (v) => (v == null ? "—" : fmt(v, 2) + " 倍"), false)}</div></div>
      </div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("基本面趨勢", "Fundamental Trends")} ${info("年度＝每個會計年度；季度＝每一季。\n季度成長率是和「去年同一季」比，避免季節性干擾。\n金額單位：十億美元（B）。")}</div>${freqButtons("val-freq")}</div>
        <p class="pdesc">長條是金額，折線是比率。看趨勢是「穩定向上」還是「忽高忽低」。</p>
        <div class="grid2"><div><div class="subtitle">營收與成長率</div><div class="chart" id="vt1"></div></div><div><div class="subtitle">三種利潤率</div><div class="chart" id="vt2"></div>${legendRow([["毛利率", C.purple], ["營業利益率", C.blue], ["淨利率", C.teal]])}</div></div>
        <div class="grid2"><div><div class="subtitle">淨利與每股盈餘 EPS</div><div class="chart" id="vt3"></div></div><div><div class="subtitle">自由現金流與自由現金流率</div><div class="chart" id="vt4"></div></div></div></div>`;
    $("#val-freq").querySelectorAll("button").forEach((b) => (b.onclick = () => { valFreq = b.dataset.f; drawValTrends(); }));
    drawValTrends();
  }, "這家公司現在買貴不貴？賺錢能力和一年前比是變好還是變差？", [
    "<b>本益比（P/E）</b>＝股價 ÷ 每股盈餘：每賺 1 元獲利，投資人願意付幾元。越高代表越貴，也代表市場期待越高。",
    "<b>TTM</b>＝最近四季合計，比只看一季更穩定。",
    "<b>毛利率 → 營業利益率 → 淨利率</b>：營收一路扣掉成本、費用、稅之後剩下的比例。",
    "<b>ROIC</b> 衡量公司把錢投入事業能賺回多少；長期高於 10–15% 通常代表有競爭優勢。",
    "<b>自由現金流</b>＝營業現金流 − 資本支出，是公司真正可拿來配息、買回股票或還債的錢。",
  ]);
}

function drawValTrends() {
  const tr = valData[valFreq];
  $("#val-freq").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.f === valFreq));
  ["vt1", "vt2", "vt3", "vt4"].forEach((id) => { $("#" + id).innerHTML = ""; });
  charts = charts.filter((c) => { if (c._val) { c.remove(); return false; } return true; });
  const P = tr.periods;
  const gl = valFreq === "annual" ? "年成長率" : "年成長率（對比去年同季）";
  const cashCol = alpha(C.teal, 0.7);
  [barLineChart($("#vt1"), P, tr.revenue, tr.growth, { barName: "營收（十億美元）", barFmt: (v) => "$" + fmt(v, 1) + "B", lineName: gl, lineFmt: (v) => fmt(v, 1) + "%" }),
   multiLineChart($("#vt2"), P, [{ name: "毛利率", color: C.purple, values: tr.gross_m }, { name: "營業利益率", color: C.blue, values: tr.op_m }, { name: "淨利率", color: C.teal, values: tr.net_m }]),
   barLineChart($("#vt3"), P, tr.netinc, tr.eps, { barName: "淨利（十億美元）", barColor: cashCol, barFmt: (v) => "$" + fmt(v, 2) + "B", lineName: "稀釋每股盈餘", lineFmt: (v) => money(v) }),
   barLineChart($("#vt4"), P, tr.fcf, tr.fcf_m, { barName: "自由現金流（十億美元）", barColor: cashCol, barFmt: (v) => "$" + fmt(v, 2) + "B", lineName: "自由現金流率", lineFmt: (v) => fmt(v, 1) + "%" }),
  ].forEach((c) => (c._val = true));
}

// ------------------------------------------------------------------ FA
const FA_ZH = {
  "Revenue": ["營收", "公司賣產品與服務的總收入"], "Cost of revenue": ["營業成本", "做出產品／提供服務的直接成本"], "Gross profit": ["毛利", "營收 − 營業成本"],
  "R&D": ["研發費用", "開發新產品與技術的支出"], "SG&A": ["銷售及管理費用", "行銷、業務、行政等營運開銷"], "Operating income": ["營業利益", "本業賺到的錢（毛利 − 營業費用）"],
  "Interest expense": ["利息費用", "借款要付的利息"], "Pre-tax income": ["稅前淨利", "繳稅前的獲利"], "Income tax": ["所得稅", ""], "Net income": ["淨利", "最後屬於股東的獲利"],
  "Diluted EPS": ["稀釋每股盈餘（美元）", "淨利 ÷ 稀釋後股數，每一股分到多少獲利"], "Diluted shares": ["稀釋後股數（百萬股）", "股數下降通常代表公司在買回股票"],
  "EBITDA": ["EBITDA", "營業利益＋折舊攤銷，近似本業現金獲利"],
  "Cash & equivalents": ["現金及約當現金", ""], "Short-term investments": ["短期投資", "一年內可變現的投資，如短期債券"], "Receivables": ["應收帳款", "客戶還沒付的貨款"],
  "Inventory": ["存貨", ""], "Current assets": ["流動資產", "一年內可變現的資產"], "Total assets": ["總資產", ""], "Current liabilities": ["流動負債", "一年內要償還的負債"],
  "Total debt": ["借款總額", "向銀行或債券市場借的錢（有息負債）"], "Total liabilities": ["負債總額", "所有要付給別人的錢，含應付帳款等"],
  "Shareholders' equity": ["股東權益", "資產 − 負債，屬於股東的淨值"], "Net debt": ["淨負債", "借款 − 現金與短期投資；負值代表淨現金"],
  "Operating cash flow": ["營業現金流", "本業實際收進來的現金"], "Capital expenditure": ["資本支出", "買廠房、設備、伺服器等長期投資"], "Free cash flow": ["自由現金流", "營業現金流 − 資本支出"],
  "D&A": ["折舊與攤銷", "長期資產逐年攤提的成本，不需付現"], "Stock-based comp": ["股票薪酬", "用股票支付的員工薪酬，會稀釋股東"],
  "Investing cash flow": ["投資現金流", "投資活動的現金進出（負值＝在投資）"], "Financing cash flow": ["籌資現金流", "借還款、配息、買回股票的現金進出"],
  "Dividends paid": ["發放股利", ""], "Buybacks": ["買回庫藏股", "公司用現金買回自家股票"],
};
let faFreq = "annual";
function pageFa() {
  companyBar("財務報表", "Financials", async (t, body, msg) => {
    const draw = async () => {
      const d = await api(`/api/company/financials?t=${t}&freq=${faFreq}`);
      msg.textContent = `${d.name} · 資料來源：SEC 年報（10-K）／季報（10-Q）`;
      const lag = faFreq === "annual" ? 1 : 4;
      const row = (tbl, key) => d.tables[tbl].find((r) => r.key === key)?.values || [];
      const last = (v) => v[v.length - 1], prevYr = (v) => v[v.length - 1 - lag];
      const yoy = (v) => (v.length > lag && last(v) != null && prevYr(v) ? ((last(v) / prevYr(v) - 1) * 100) * Math.sign(prevYr(v)) : null);
      const per = faFreq === "annual" ? "最近一個會計年度" : "最近一季";
      const vs = faFreq === "annual" ? "前一年" : "去年同季";

      // ---- 重點解讀
      const rev = row("income", "revenue"), ni = row("income", "netinc"), gp = row("income", "gross");
      const fcf = row("cashflow", "fcf"), cash = row("balance", "cash"), sti = row("balance", "stinv"), debt = row("balance", "debt");
      const ins = [];
      const ry = yoy(rev), ny = yoy(ni);
      if (ry != null) ins.push({ tone: toneOf(ry), text: `${per}營收 ${mToYi(last(rev))}，比${vs} <b>${updown(ry, "成長", "衰退")} ${fmt(Math.abs(ry), 1)}%</b>。` });
      if (ny != null) ins.push({ tone: toneOf(ny), text: `淨利 ${mToYi(last(ni))}，比${vs} <b>${updown(ny, "成長", "衰退")} ${fmt(Math.abs(ny), 1)}%</b>${ry != null && ny > ry + 5 ? "，獲利成長快於營收，代表賺錢效率在提升。" : ry != null && ny < ry - 5 ? "，獲利成長慢於營收，成本或費用增加較快。" : "。"}` });
      if (gp.length > lag && rev.length > lag && last(rev) && prevYr(rev)) {
        const gm = last(gp) / last(rev) * 100, gm0 = prevYr(gp) / prevYr(rev) * 100;
        ins.push({ tone: Math.abs(gm - gm0) < 0.5 ? "" : toneOf(gm - gm0), text: `毛利率 <b>${fmt(gm, 1)}%</b>（${vs} ${fmt(gm0, 1)}%），${Math.abs(gm - gm0) < 0.5 ? "大致持平。" : gm > gm0 ? "上升，產品定價能力或成本控制變好。" : "下降，可能是成本上升或降價競爭。"}` });
      }
      if (last(fcf) != null) ins.push({ tone: last(fcf) > 0 ? "up" : "down", text: last(fcf) > 0 ? `${per}自由現金流為正（${mToYi(last(fcf))}），本業賺的現金足以支應投資。` : `${per}自由現金流為負（${mToYi(last(fcf))}），投資支出超過本業收進的現金，需要靠存款或融資支應。` });
      if (last(debt) != null && last(cash) != null) {
        const liquid = last(cash) + (last(sti) || 0);
        ins.push({ tone: liquid >= last(debt) ? "up" : "", text: `帳上現金與短期投資約 ${mToYi(liquid)}，借款約 ${mToYi(last(debt))}：${liquid >= last(debt) ? "現金多於借款，財務彈性大。" : "借款多於現金，可搭配「估值與體質」頁的淨負債／EBITDA 判斷負擔輕重。"}` });
      }

      const head = d.periods.map((p) => `<th class="n">${faFreq === "annual" ? yr(p) + " 年度" : qlabel(p)}<span class="sub">${p}</span></th>`).join("");
      const tbl = (title, en, desc, rows) => `<div class="panel"><div class="ptitle">${T(title, en)}</div><p class="pdesc">${desc}</p><div class="scroll"><table>
        <tr><th>項目<span class="sub">單位：百萬美元</span></th>${head}<th class="n">${faFreq === "annual" ? "年增率" : "年增率"}<span class="sub">對比${vs}</span></th></tr>
        ${rows.map((r) => {
          const v = r.values, n = v.length;
          const g = n > lag && v[n - 1] != null && v[n - 1 - lag] ? ((v[n - 1] / v[n - 1 - lag] - 1) * 100) * Math.sign(v[n - 1 - lag]) : null;
          const bold = ["revenue", "gross", "opinc", "netinc", "assets", "equity", "fcf", "cfo"].includes(r.key);
          const [zh, tip] = FA_ZH[r.label] || [r.label, ""];
          return `<tr><td style="${bold ? "font-weight:700" : ""}">${zh}${tip ? " " + info(tip) : ""}</td>${v.map((x) => `<td class="n ${x < 0 ? "down" : ""}">${r.key === "eps" ? (x == null ? "—" : fmt(x, 2)) : mm(x)}</td>`).join("")}${pctCell(g, 1)}</tr>`;
        }).join("")}</table></div></div>`;
      $("#fa-body").innerHTML = insight(ins) +
        tbl("損益表", "Income Statement", "一段期間內「賺了多少」：從營收一路扣到淨利。", d.tables.income) +
        tbl("資產負債表", "Balance Sheet", "某一天的「家底」：有多少資產、欠多少錢、股東淨值多少。", d.tables.balance) +
        tbl("現金流量表", "Cash Flow", "現金實際的進出：本業收多少、投資花多少、還債配息花多少。括號表示負數（現金流出）。", d.tables.cashflow);
    };
    body.innerHTML = `<div class="row-head" style="margin-bottom:12px"><div class="msg">切換年度／季度資料</div>${freqButtons("fa-freq")}</div><div id="fa-body"><div class="loading">載入財報中</div></div>`;
    const sync = () => $("#fa-freq").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.f === faFreq));
    $("#fa-freq").querySelectorAll("button").forEach((b) => (b.onclick = () => { faFreq = b.dataset.f; sync(); draw().catch((e) => { msg.className = "msg err"; msg.textContent = e.message; }); }));
    sync();
    await draw();
  }, "公司的三大財務報表：賺了多少（損益表）、家底多厚（資產負債表）、現金怎麼流動（現金流量表）。", [
    "<b>損益表</b>看獲利：營收 − 成本 − 費用 − 稅 ＝ 淨利。",
    "<b>資產負債表</b>看體質：資產 ＝ 負債 ＋ 股東權益。借款多、現金少的公司在景氣差時壓力較大。",
    "<b>現金流量表</b>看真金白銀：帳上有獲利不代表有收到錢，營業現金流長期低於淨利要特別留意。",
    "<b>年增率</b>：和前一年（季度資料則和去年同一季）相比的變化。",
    "表格中括號 ( ) 代表負數；滑鼠移到 ⓘ 可看每個項目的白話解釋。",
  ]);
}

// ------------------------------------------------------------------ DVD
function pageDvd() {
  companyBar("股利", "Dividends", async (t, body, msg) => {
    const d = await api(`/api/company/dividends?t=${t}`);
    msg.textContent = "";
    if (!d.pays) { body.innerHTML = `<div class="panel">${esc(d.ticker)} 目前沒有發放現金股利。成長型公司常把獲利留下來再投資，或用買回股票回饋股東。</div>`; return; }
    const lastCov = d.coverage.length ? d.coverage[d.coverage.length - 1] : null;
    const ins = [];
    if (d.yield != null) ins.push({ tone: "", text: `以現價計算，殖利率約 <b>${fmt(d.yield, 2)}%</b>：投入 10,000 美元買這檔股票，一年約可領 ${fmt(d.yield * 100, 0)} 美元股利（稅前）。${d.yield > 5 ? "殖利率偏高，有時是股價大跌造成，要確認股利是否能維持。" : ""}` });
    if (d.payout_eps != null) ins.push({ tone: d.payout_eps > 80 ? "warn" : d.payout_eps < 60 ? "up" : "", text: `配息率約 <b>${fmt(d.payout_eps, 0)}%</b>（股利 ÷ 每股盈餘）：${d.payout_eps > 100 ? "發的股利比賺的還多，長期難以持續。" : d.payout_eps > 80 ? "超過 80%，偏高，獲利若下滑可能被迫減少股利。" : d.payout_eps < 60 ? "低於 60%，保留不少獲利，未來仍有調升空間。" : "屬於一般水準。"}` });
    if (d.streak != null) ins.push({ tone: d.streak >= 10 ? "up" : "", text: `已連續 <b>${d.streak} 年</b>提高股利${d.streak >= 25 ? "，屬於長期穩定調升的「股利貴族」等級。" : d.streak >= 10 ? "，股利成長紀錄穩定。" : "。"}${d.cagr["5Y"] != null ? `近 5 年股利平均每年成長 ${fmt(d.cagr["5Y"], 1)}%。` : ""}` });
    if (lastCov && lastCov.ratio != null) ins.push({ tone: lastCov.ratio >= 1.2 ? "up" : lastCov.ratio < 1 ? "down" : "warn", text: `${lastCov.year} 年度自由現金流是發放股利的 <b>${fmt(lastCov.ratio, 2)} 倍</b>：${lastCov.ratio >= 1.2 ? "賺的現金足夠支付股利且有餘裕。" : lastCov.ratio < 1 ? "自由現金流不夠付股利，差額要靠存款或借錢，需留意。" : "剛好足夠，餘裕不大。"}` });

    body.innerHTML = `
      ${insight(ins)}
      <div class="kpis">
        ${kpi("股價", money(d.price))}${kpi(T("近 12 個月股利", "TTM"), money(d.ttm_dps, 4), { why: "每股、美元" })}${kpi(T("殖利率", "Yield"), pct1(d.yield), { why: "股利 ÷ 股價" })}${kpi(T("配息率", "Payout"), d.payout_eps == null ? "—" : fmt(d.payout_eps, 0) + "%", { why: "股利 ÷ 每股盈餘" })}
        ${kpi("1 年成長", sgn(d.cagr["1Y"], 1), { cls: cls(d.cagr["1Y"]) })}${kpi("3 年年化成長", sgn(d.cagr["3Y"], 1), { cls: cls(d.cagr["3Y"]) })}${kpi("5 年年化成長", sgn(d.cagr["5Y"], 1), { cls: cls(d.cagr["5Y"]) })}
        ${kpi("連續調升年數 " + info("每年「典型單次配息金額」（中位數）比前一年高就算一次調升。\n資料來自 Yahoo；1990 年以前的紀錄有時不完整，非常長的紀錄可能被低估。"), d.streak)}
      </div>
      <div class="grid2">
        <div class="panel"><div class="ptitle">${T("歷年每股股利", "Dividends per Share")} ${info("每個日曆年除息金額加總（Yahoo，已依股票分割調整）。\n今年尚未結束，以淺色長條顯示。")}</div><p class="pdesc">長條穩定逐年變高，代表股利持續成長。</p><div class="chart" id="dv1"></div></div>
        <div class="panel"><div class="row-head"><div class="ptitle">${T("殖利率走勢", "Trailing Yield")} ${info("近 12 個月股利 ÷ 月底股價。\n殖利率上升可能是股利增加，也可能是股價下跌。")}</div><div class="ranges" id="dv2r"></div></div><p class="pdesc">和自己的歷史比：殖利率明顯高於過去平均，股價可能相對便宜（或市場擔心股利不保）。</p><div class="chart" id="dv2"></div></div>
      </div>
      <div class="grid2">
        <div class="panel"><div class="ptitle">${T("最近配息紀錄", "Recent Payments")}</div><table><tr><th>除息日 ${info("在除息日「之前」持有股票，才能領到這次股利。")}</th><th class="n">每股金額（美元）</th></tr>${d.payments.map((p) => `<tr><td>${p.date}</td><td class="n">${money(p.amount, 4)}</td></tr>`).join("")}</table></div>
        <div class="panel"><div class="ptitle">${T("股利是否付得起", "FCF Coverage")} ${info("覆蓋倍數＝自由現金流 ÷ 實際發放的現金股利（SEC 現金流量表）。\n低於 1 倍代表該年發的股利比賺到的自由現金還多。")}</div>
          <p class="pdesc">覆蓋倍數 1.2 倍以上較安心；連續多年低於 1 倍要警覺。</p>
          ${d.coverage.length ? `<table><tr><th>會計年度</th><th class="n">自由現金流<span class="sub">百萬美元</span></th><th class="n">發放股利<span class="sub">百萬美元</span></th><th class="n">覆蓋倍數</th></tr>${d.coverage.map((c) => `<tr><td>${c.year}</td><td class="n">${mm(c.fcf)}</td><td class="n">${mm(c.div)}</td><td class="n ${c.ratio >= 1 ? "up" : "down"}">${c.ratio == null ? "—" : fmt(c.ratio, 2) + " 倍"}</td></tr>`).join("")}</table>` : `<div class="msg">SEC 沒有可用的現金流資料。</div>`}</div>
      </div>`;
    const el1 = $("#dv1"), c1 = makeChart(el1, 260);
    const hs = c1.addHistogramSeries({ priceLineVisible: false });
    hs.setData(d.annual.map((a) => ({ time: `${a.year}-12-31`, value: a.dps, color: alpha(C.amber, a.partial ? 0.35 : 0.85) })));
    attachLegend(c1, el1, [{ s: hs, name: "每股股利", color: C.amber, fmt: (v) => money(v, 3) }]);
    c1.timeScale().fitContent();
    const el2 = $("#dv2"), c2 = makeChart(el2, 260);
    const ys = c2.addAreaSeries({ lineColor: C.teal, topColor: alpha(C.teal, 0.25), bottomColor: alpha(C.teal, 0.02), lineWidth: 2, priceLineVisible: false });
    ys.setData(d.yield_series);
    attachLegend(c2, el2, [{ s: ys, name: "殖利率", color: C.teal, fmt: (v) => fmt(v, 2) + "%" }]);
    if (d.yield_series.length) rangeBar($("#dv2r"), [c2], d.yield_series[0].time, d.yield_series.at(-1).time, ["1Y", "3Y", "5Y", "10Y", "MAX"], "10Y", false);
  }, "這家公司配不配息？殖利率多少？股利是否穩定成長、付不付得起？", [
    "<b>殖利率</b>＝一年股利 ÷ 股價，類似存款利率的概念，但股利不保證。",
    "<b>配息率</b>＝股利 ÷ 每股盈餘：賺的錢有多少拿來發股利。太高（> 80%）代表沒什麼保留空間。",
    "<b>除息日</b>：要在這天之前持有股票才領得到這次股利。",
    "<b>股利覆蓋倍數</b>：自由現金流夠不夠付股利，比只看獲利更實在。",
    "連續多年調升股利，通常代表公司獲利穩定、管理層有信心。",
  ]);
}

// ------------------------------------------------------------------ CF
const FORM_ZH = {
  "10-K": "年報", "10-K/A": "年報（更正）", "10-Q": "季報", "10-Q/A": "季報（更正）", "8-K": "重大事件公告", "8-K/A": "重大事件公告（更正）",
  "4": "內部人交易", "3": "內部人首次持股申報", "5": "內部人年度持股申報", "DEF 14A": "股東會委託書（薪酬、董事選舉）", "DEFA14A": "股東會補充資料",
  "144": "內部人擬出售股票", "S-1": "發行註冊", "S-3": "發行註冊", "S-3ASR": "發行註冊", "S-8": "員工認股計畫註冊", "SC 13D": "大股東持股（可能主動介入）",
  "SC 13G": "大股東持股（被動投資）", "SC 13G/A": "大股東持股變動", "SC 13D/A": "大股東持股變動", "11-K": "員工福利計畫年報", "ARS": "給股東的年度報告",
  "SD": "衝突礦產揭露", "FWP": "發行補充說明", "CORRESP": "與 SEC 往來信函", "UPLOAD": "SEC 意見信", "PX14A6G": "股東提案相關意見",
};
const formZh = (f) => FORM_ZH[f] || (f.startsWith("424B") ? "發行說明書" : f.startsWith("S-") ? "發行註冊" : f.startsWith("SC 13") ? "大股東持股" : "");
const ITEM_ZH = {
  "1.01": "簽訂重大合約", "1.02": "終止重大合約", "2.01": "收購／處分資產", "2.02": "公布財報", "2.03": "新增借款或債務", "2.05": "重組／裁員費用",
  "2.06": "資產減損", "3.02": "私募發行股票", "3.03": "股東權利變更", "5.02": "高層或董事異動", "5.03": "公司章程修改", "5.07": "股東會表決結果",
  "7.01": "公平揭露資訊（簡報等）", "8.01": "其他重要事件", "9.01": "財務報表與附件",
};
const itemsZh = (s) => (s || "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => ITEM_ZH[x] ? `${ITEM_ZH[x]}` : x).join("、");
function pageCf() {
  companyBar("公告與申報", "SEC Filings", async (t, body, msg) => {
    const d = await api(`/api/company/filings?t=${t}`);
    msg.textContent = "";
    const forms = [["ALL", "全部"], ["10-K", "年報"], ["10-Q", "季報"], ["8-K", "重大事件"], ["4", "內部人交易"], ["DEF 14A", "股東會"], ["S-", "發行"], ["SC 13", "大股東"], ["144", "擬出售"]];
    let sel = "ALL", q = "";
    // ---- 重點解讀
    const now = new Date(), ago = (days) => new Date(now - days * 864e5).toISOString().slice(0, 10);
    const latest = (f) => d.filings.find((r) => r.form === f);
    const k10 = latest("10-K"), q10 = latest("10-Q");
    const n8k = d.filings.filter((r) => r.form === "8-K" && r.filed >= ago(90)).length;
    const n4 = d.filings.filter((r) => r.form === "4" && r.filed >= ago(90)).length;
    const n144 = d.filings.filter((r) => r.form === "144" && r.filed >= ago(90)).length;
    const earn = d.filings.find((r) => r.form === "8-K" && (r.items || "").includes("2.02"));
    const ins = [
      k10 && `最近一份<b>年報（10-K）</b>在 ${k10.filed} 申報，涵蓋到 ${k10.period || "—"}；年報內容最完整，包含業務說明、風險因素與經會計師查核的財報。`,
      q10 && `最近一份<b>季報（10-Q）</b>在 ${q10.filed} 申報（期間截至 ${q10.period || "—"}）。`,
      earn && `最近一次透過 8-K <b>公布財報</b>是 ${earn.filed}。`,
      { tone: n8k > 6 ? "warn" : "", text: `近 90 天有 <b>${n8k} 份重大事件公告（8-K）</b>${n8k > 6 ? "，比一般公司多，建議逐一看看發生了什麼事。" : "。"}` },
      { tone: n144 > 3 ? "warn" : "", text: `近 90 天有 <b>${n4} 份內部人交易申報（Form 4）</b>與 ${n144} 份擬出售申報（Form 144）。高層賣股很常見（例如節稅、分散資產），但若集中且大量，值得留意。` },
    ];
    body.innerHTML = `
      ${insight(ins)}
      <div class="kpis">
        ${kpi("公司", esc(d.name), { s: `SEC 編號 CIK ${d.cik}` })}
        ${kpi("產業分類（SIC）", esc(d.sic || "—"))}
        ${kpi("會計年度結束", d.fiscal_year_end ? d.fiscal_year_end.slice(0, 2) + " 月 " + d.fiscal_year_end.slice(2) + " 日" : "—", { s: esc(d.exchange) })}
        ${kpi("SEC EDGAR", `<a href="${d.edgar}" target="_blank" rel="noopener" style="font-size:14px">完整申報清單 ↗</a>`)}
      </div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("最近申報文件", "Recent Filings")} ${info("來自美國證管會 SEC EDGAR 的最近約 1,000 份文件。\n點「開啟」會到 sec.gov 看原文（英文）。")}</div>
        <div class="chips"><div class="ranges" id="cf-forms">${forms.map(([f, l]) => `<button data-f="${f}">${l}</button>`).join("")}</div><input id="cf-q" placeholder="搜尋（英文描述或項目）" style="width:220px"></div></div>
        <p class="pdesc">美國上市公司依法必須向 SEC 申報；年報、季報、重大事件都會在這裡第一時間公開。</p>
        <div class="scroll" id="cf-table"></div></div>`;
    const draw = () => {
      $("#cf-forms").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.f === sel));
      const rows = d.filings.filter((r) => (sel === "ALL" || r.form === sel || (sel.endsWith("-") || sel === "SC 13" ? r.form.startsWith(sel) : false)) &&
        (!q || (r.desc + " " + r.items + " " + r.form + " " + formZh(r.form) + " " + itemsZh(r.items)).toLowerCase().includes(q))).slice(0, 200);
      $("#cf-table").innerHTML = `<table><tr><th>表單</th><th>中文說明</th><th>申報日</th><th>資料期間</th><th>8-K 事件內容</th><th>原始描述</th><th></th></tr>
        ${rows.map((r) => `<tr><td><b>${esc(r.form)}</b></td><td>${esc(formZh(r.form)) || '<span class="muted">—</span>'}</td><td>${r.filed}</td><td class="muted">${r.period || ""}</td><td>${esc(itemsZh(r.items))}</td><td class="muted">${esc(r.desc)}</td><td><a href="${r.url}" target="_blank" rel="noopener">開啟 ↗</a></td></tr>`).join("")}</table>
        ${rows.length === 200 ? `<div class="msg">只顯示前 200 筆，請用上方分類或搜尋縮小範圍。</div>` : ""}${rows.length === 0 ? `<div class="msg">沒有符合條件的文件。</div>` : ""}`;
    };
    $("#cf-forms").querySelectorAll("button").forEach((b) => (b.onclick = () => { sel = b.dataset.f; draw(); }));
    $("#cf-q").oninput = (e) => { q = e.target.value.toLowerCase(); draw(); };
    draw();
  }, "公司向美國證管會（SEC）提交的所有正式文件：財報、重大事件、內部人買賣都在這裡。", [
    "<b>10-K 年報</b>：一年一次，最完整，含業務介紹、風險因素、經查核的財報。",
    "<b>10-Q 季報</b>：每季一次（第四季併入年報）。",
    "<b>8-K 重大事件</b>：公布財報、高層異動、併購、重大合約等，需在事件後 4 個工作天內申報。",
    "<b>Form 4 內部人交易</b>：董事、高階主管或持股 10% 以上大股東買賣自家股票，需在 2 個工作天內申報。",
    "<b>SC 13D / 13G</b>：有人持股超過 5%；13D 代表可能想影響公司經營，13G 是被動投資。",
  ]);
}

// ------------------------------------------------------------------ DCF
let dcfBase = null, dcfState = null;

function dcfDefaults(b) {
  const h = b.hist.filter((x) => x.revenue);
  const last3 = h.slice(-3);
  const avg = (f) => { const v = last3.map(f).filter((x) => x != null && isFinite(x)); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : 0; };
  const g0 = h.length > 1 ? (h.at(-1).revenue / h.at(-2).revenue - 1) * 100 : 8;
  const gStart = Math.max(-10, Math.min(40, g0));
  const tg = 3.0;
  const ev = b.price * b.shares_m + (b.debt_m || 0) - (b.cash_m || 0);
  const evEbitda = b.ttm.ebitda > 0 ? ev / b.ttm.ebitda : 12;
  return {
    rf: b.rf, beta: +fmt(b.beta, 2), erp: b.erp, cd: +fmt(b.cost_debt, 2), tax: +fmt(b.tax_rate, 1),
    exit: Math.round(Math.max(6, Math.min(30, evEbitda)) * 10) / 10, tg, mid: false,
    years: [1, 2, 3, 4, 5].map((i) => ({
      growth: +(gStart + (tg + 2 - gStart) * ((i - 1) / 4)).toFixed(1),
      margin: +avg((x) => (x.ebit / x.revenue) * 100).toFixed(1),
      da: +avg((x) => (x.da / x.revenue) * 100).toFixed(1),
      capex: +avg((x) => (x.capex / x.revenue) * 100).toFixed(1),
      nwc: +avg((x) => (x.dnwc != null ? (x.dnwc / x.revenue) * 100 : null)).toFixed(1),
    })),
    edited: {},
  };
}

function dcfCompute(b, s, waccOverride, exitOverride) {
  const E = b.price * b.shares_m, D = b.debt_m || 0;
  const ke = s.rf + s.beta * s.erp, kd = s.cd * (1 - s.tax / 100);
  const wacc = waccOverride ?? (ke * E + kd * D) / (E + D);
  const exit = exitOverride ?? s.exit;
  let rev = b.hist.at(-1).revenue;
  const rows = [];
  let pvSum = 0;
  s.years.forEach((y, i) => {
    const prevRev = rev;
    rev = rev * (1 + y.growth / 100);
    const ebit = rev * y.margin / 100, taxes = ebit * s.tax / 100, ebiat = ebit - taxes;
    const da = rev * y.da / 100, capex = rev * y.capex / 100, dnwc = rev * y.nwc / 100;
    const fcf = ebiat + da - capex - dnwc;
    const t = s.mid ? i + 0.5 : i + 1;
    const pv = fcf / Math.pow(1 + wacc / 100, t);
    pvSum += pv;
    rows.push({ rev, ebit, taxes, ebiat, da, capex, dnwc, fcf, pv, prevRev });
  });
  const lastR = rows.at(-1);
  const tEbitda = lastR.ebit + lastR.da;
  const tv = tEbitda * exit;
  const pvTv = tv / Math.pow(1 + wacc / 100, s.mid ? 4.5 : 5);
  const ev = pvSum + pvTv;
  const equity = ev - D + (b.cash_m || 0);
  const price = equity / b.shares_m;
  const gordonTv = (lastR.fcf * (1 + s.tg / 100)) / ((wacc - s.tg) / 100);
  const gordonPrice = (pvSum + gordonTv / Math.pow(1 + wacc / 100, s.mid ? 4.5 : 5) - D + (b.cash_m || 0)) / b.shares_m;
  const impliedG = ((tv * wacc / 100) - lastR.fcf) / (tv + lastR.fcf) * 100;
  return { ke, kd, wacc, E, D, rows, tEbitda, tv, pvTv, pvSum, ev, equity, price, gordonPrice, impliedG, tvShare: pvTv / ev * 100 };
}

function pageDcf() {
  companyBar("現金流折現估值", "DCF", async (t, body, msg) => {
    dcfBase = await api(`/api/company/dcf?t=${t}`);
    const saved = localStorage.getItem("mm.dcf." + t);
    dcfState = saved ? JSON.parse(saved) : dcfDefaults(dcfBase);
    msg.textContent = `${dcfBase.name} · 資產負債表日期 ${dcfBase.balance_date}`;
    body.innerHTML = `<div class="banner">這是教學用的估值模型，不是目標價，也不是投資建議。歷史數字由 SEC 財報自動帶入；所有假設都可以修改，改過的格子會以橘色標示，並自動存在這台電腦的瀏覽器。</div><div id="dcf-ins"></div><div id="dcf-body"></div>`;
    drawDcf();
  }, "如果把這家公司未來幾年能賺的現金，全部折算回今天，一股值多少錢？和現在股價比是貴還是便宜？", [
    "<b>核心概念</b>：未來的 1 元不如今天的 1 元值錢，所以要用「折現率」把未來現金流折回今天。",
    "<b>自由現金流（無槓桿）</b>＝稅後營業利益 ＋ 折舊攤銷 − 資本支出 − 營運資金增加：公司經營每年真正多出來的現金。",
    "<b>WACC 加權平均資金成本</b>＝股東與債權人要求的平均報酬率，也就是折現率。WACC 越高，估出來的價值越低。",
    "<b>終值</b>：第 5 年之後的價值，這裡用「第 5 年 EBITDA × 退出倍數」估算。終值通常占總價值一大半，所以結論對長期假設非常敏感。",
    "<b>敏感度表</b>：同時改變 WACC 與退出倍數時，估值會落在哪個範圍，比單一數字更有參考價值。",
  ]);
}

function drawDcf() {
  const b = dcfBase, s = dcfState, r = dcfCompute(b, s);
  localStorage.setItem("mm.dcf." + b.ticker, JSON.stringify(s));
  const inp = (k, lab, tip, w = 76) => `<div class="field"><label>${lab} ${info(tip)}</label><input class="cell ${s.edited[k] ? "edited" : ""}" data-a="${k}" value="${s[k]}" style="width:${w}px"></div>`;
  const H = b.hist;
  const histCols = H.map((h) => `<th class="n">${h.year}<span class="sub">實際</span></th>`).join("");
  const lastY = +H.at(-1).year;
  const fcCols = [1, 2, 3, 4, 5].map((i) => `<th class="n" style="color:var(--accent)">${lastY + i}<span class="sub">預估</span></th>`).join("");
  const hv = (f, d = 0) => H.map((h) => `<td class="n muted">${f(h) == null || !isFinite(f(h)) ? "—" : mm(f(h), d)}</td>`).join("");
  const fv = (f, d = 0) => r.rows.map((x) => `<td class="n">${mm(f(x), d)}</td>`).join("");
  const drv = (key) => s.years.map((y, i) => `<td class="n"><input class="cell ${s.edited[key + i] ? "edited" : ""}" data-y="${i}" data-k="${key}" value="${y[key]}" style="width:60px"></td>`).join("");
  const pctH = (num, den) => H.map((h) => `<td class="n muted" style="font-size:12px">${h[num] != null && h[den] ? fmt((h[num] / h[den]) * 100, 1) + "%" : "—"}</td>`).join("");
  const growthH = H.map((h, i) => `<td class="n muted" style="font-size:12px">${i ? fmt((h.revenue / H[i - 1].revenue - 1) * 100, 1) + "%" : "—"}</td>`).join("");
  const blank = H.map(() => "<td></td>").join("");

  // ---- 重點解讀 (recomputed on every edit)
  const diff = (r.price / b.price - 1) * 100;
  const sensPrices = [-1, 1].flatMap((dw) => [-2, 2].map((de) => dcfCompute(b, s, r.wacc + dw, Math.max(1, s.exit + de)).price));
  $("#dcf-ins").innerHTML = insight([
    { tone: diff > 15 ? "up" : diff < -15 ? "down" : "", text: `依目前假設，模型估算每股價值約 <b>${money(r.price)}</b>，現價 ${money(b.price)}：${diff > 15 ? `模型認為股價<b>低估約 ${fmt(diff, 0)}%</b>。` : diff < -15 ? `模型認為股價<b>高估約 ${fmt(-diff, 0)}%</b>，代表市場的預期比這組假設樂觀。` : `兩者差距在 ±15% 內，大致合理反映目前假設。`}` },
    { tone: "", text: `折現率（WACC）為 <b>${fmt(r.wacc, 2)}%</b>：股東要求報酬 ${fmt(r.ke, 1)}%（無風險利率 ${fmt(s.rf, 2)}% ＋ Beta ${fmt(s.beta, 2)} × 風險溢酬 ${fmt(s.erp, 1)}%），債務成本稅後 ${fmt(r.kd, 1)}%。` },
    { tone: r.tvShare > 75 ? "warn" : "", text: `終值占企業價值 <b>${fmt(r.tvShare, 0)}%</b>${r.tvShare > 75 ? "，超過 75%：結論高度依賴「5 年後」的假設，數字看看就好。" : "。"}` },
    { tone: "warn", text: `只要 WACC 變動 ±1 個百分點、退出倍數 ±2 倍，估值就落在 <b>${money(Math.min(...sensPrices), 0)} – ${money(Math.max(...sensPrices), 0)}</b> 之間，說明 DCF 對假設非常敏感。` },
  ]);

  // sensitivity
  const waccs = [-2, -1, 0, 1, 2].map((d) => r.wacc + d), exits = [-4, -2, 0, 2, 4].map((d) => Math.max(1, s.exit + d));
  const sens = waccs.map((w) => `<tr><td class="n"><b>${fmt(w, 1)}%</b></td>${exits.map((e) => { const p = dcfCompute(b, s, w, e).price; const up = (p / b.price - 1) * 100;
    return `<td class="n ${up >= 0 ? "up" : "down"}" style="${w === r.wacc && e === s.exit ? "outline:2px solid var(--accent);font-weight:700" : ""}">${money(p, 0)}</td>`; }).join("")}</tr>`).join("");

  $("#dcf-body").innerHTML = `
    <div class="panel"><div class="ptitle">${T("關鍵假設", "Assumptions")} ${info("預設值：無風險利率＝最新 10 年期美債殖利率；Beta 來自 Yahoo；債務成本＝利息費用 ÷ 借款；稅率＝近 5 年有效稅率中位數（只採 0–40% 的年度）；退出倍數預設為目前的 EV ÷ 近四季 EBITDA（限制在 6–30 倍）。")}</div>
      <p class="pdesc">預設值自動來自 SEC 財報、美國公債殖利率與即時股價；每一格都可以改，改完自動重算。</p>
      <div class="controls">
        ${inp("rf", "無風險利率 %", "通常用 10 年期美國公債殖利率：沒有風險的投資能拿到的報酬。")}
        ${inp("beta", "Beta", "股價相對大盤的波動程度。1＝和大盤一樣；大於 1＝波動更大，要求的報酬也更高。")}
        ${inp("erp", "股票風險溢酬 %", "投資股票比買公債多要求的報酬，常用 4–6%。")}
        ${inp("cd", "債務成本（稅前）%", "公司借錢的利率，預設＝利息費用 ÷ 借款。")}
        ${inp("tax", "稅率 %", "預估的有效稅率。利息可抵稅，所以債務成本會打稅後折扣。")}
        ${inp("exit", "退出倍數（EV/EBITDA）", "假設第 5 年底，市場願意用幾倍 EBITDA 買下這家公司。")}
        ${inp("tg", "永續成長率 %（交叉驗證用）", "另一種算終值的方法：假設現金流之後每年以這個速度永遠成長，通常不超過 2–3%（接近長期經濟成長）。")}
        <div class="field"><label>年中折現 ${info("假設現金流平均在年中收到（而不是年底），估值會略高一點，較貼近現實。")}</label><input type="checkbox" id="dcf-mid" ${s.mid ? "checked" : ""}></div></div>
      <div class="msg">折現率 WACC ＝ <b style="color:var(--text)">${fmt(r.wacc, 2)}%</b> · 股東要求報酬 ${fmt(r.ke, 2)}% · 稅後債務成本 ${fmt(r.kd, 2)}% · 資金結構：股權 ${fmt(r.E / (r.E + r.D) * 100, 1)}% ／ 債務 ${fmt(r.D / (r.E + r.D) * 100, 1)}%</div></div>
    <div class="panel"><div class="row-head"><div class="ptitle">${T("現金流預測模型", "Model")} ${info("左邊灰色＝過去 5 年實際數字；右邊＝未來 5 年預估。\n可修改的是各年的「比率」（成長率、利潤率等），金額會自動算出。")}</div><div class="chips"><span class="msg">單位：百萬美元</span><button class="btn ghost" id="dcf-reset">恢復預設假設</button></div></div>
      <p class="pdesc">由上往下：營收 → 營業利益 → 扣稅 → 加回折舊、扣掉投資 → 得到每年的自由現金流，再折現回今天。</p>
      <div class="scroll"><table>
        <tr><th>項目</th>${histCols}${fcCols}</tr>
        <tr><td><b>營收</b></td>${hv((h) => h.revenue)}${fv((x) => x.rev)}</tr>
        <tr><td class="muted">　營收成長率 %</td>${growthH}${drv("growth")}</tr>
        <tr><td><b>營業利益（EBIT）</b></td>${hv((h) => h.ebit)}${fv((x) => x.ebit)}</tr>
        <tr><td class="muted">　營業利益率 %</td>${pctH("ebit", "revenue")}${drv("margin")}</tr>
        <tr><td>所得稅</td>${hv((h) => h.taxes)}${fv((x) => x.taxes)}</tr>
        <tr><td><b>稅後營業利益</b> <span class="sub">EBIT − 稅</span></td>${hv((h) => (h.ebit != null && h.taxes != null ? h.ebit - h.taxes : null))}${fv((x) => x.ebiat)}</tr>
        <tr><td>＋ 折舊與攤銷</td>${hv((h) => h.da)}${fv((x) => x.da)}</tr>
        <tr><td class="muted">　占營收 %</td>${pctH("da", "revenue")}${drv("da")}</tr>
        <tr><td>− 資本支出</td>${hv((h) => h.capex)}${fv((x) => x.capex)}</tr>
        <tr><td class="muted">　占營收 %</td>${pctH("capex", "revenue")}${drv("capex")}</tr>
        <tr><td>− 營運資金增加 ${info("存貨、應收帳款增加會卡住現金，所以要扣掉。")}</td>${hv((h) => h.dnwc)}${fv((x) => x.dnwc)}</tr>
        <tr><td class="muted">　占營收 %</td>${pctH("dnwc", "revenue")}${drv("nwc")}</tr>
        <tr class="total"><td>＝ 自由現金流（無槓桿）</td>${blank}${r.rows.map((x) => `<td class="n ${x.fcf >= 0 ? "up" : "down"}">${mm(x.fcf)}</td>`).join("")}</tr>
        <tr><td>折回今天的價值 ${info("用 WACC 把每年的自由現金流折算回今天。越後面的年份折得越多。")}</td>${blank}${fv((x) => x.pv)}</tr>
      </table></div></div>
    <div class="grid2">
      <div class="panel"><div class="ptitle">${T("從企業價值到每股價值", "EV → Equity Bridge")}</div><p class="pdesc">企業價值屬於股東和債權人；扣掉借款、加回現金後，才是股東的部分。單位：百萬美元。</p><table>
        <tr><td>第 5 年 EBITDA（營業利益＋折舊攤銷）</td><td class="n">${mm(r.tEbitda)}</td></tr>
        <tr><td>× 退出倍數 ${fmt(s.exit, 1)} 倍 ＝ 終值</td><td class="n">${mm(r.tv)}</td></tr>
        <tr><td>終值折回今天</td><td class="n">${mm(r.pvTv)}</td></tr>
        <tr><td>＋ 未來 5 年自由現金流折回今天</td><td class="n">${mm(r.pvSum)}</td></tr>
        <tr class="total"><td>企業價值 <span class="sub">（終值占 ${fmt(r.tvShare, 0)}%）</span></td><td class="n">${mm(r.ev)}</td></tr>
        <tr><td>− 借款總額</td><td class="n">${mm(-(b.debt_m || 0))}</td></tr>
        <tr><td>＋ 現金與短期投資</td><td class="n">${mm(b.cash_m)}</td></tr>
        <tr class="total"><td>股東權益價值</td><td class="n">${mm(r.equity)}</td></tr>
        <tr><td>÷ 流通股數（百萬股）</td><td class="n">${mm(b.shares_m)}</td></tr>
        <tr class="total"><td>模型估算每股價值</td><td class="n" style="font-size:17px;color:var(--accent)">${money(r.price)}</td></tr>
        <tr><td>目前股價</td><td class="n">${money(b.price)} <span class="${cls(r.price - b.price)}">（模型價值${r.price >= b.price ? "高於" : "低於"}現價 ${fmt(Math.abs((r.price / b.price - 1) * 100), 1)}%）</span></td></tr>
        <tr><td class="muted">交叉驗證：以永續成長率 ${fmt(s.tg, 1)}% 計算</td><td class="n muted">${money(r.gordonPrice)}</td></tr>
        <tr><td class="muted">退出倍數隱含的永續成長率 ${info("如果改用「永續成長」法，要多少成長率才能得到同樣的終值。若遠高於 3%，代表退出倍數可能太樂觀。")}</td><td class="n muted">${fmt(r.impliedG, 1)}%</td></tr>
      </table></div>
      <div class="panel"><div class="ptitle">${T("敏感度分析：每股價值", "Sensitivity")} ${info("直列＝折現率 WACC，橫列＝退出倍數。\n上漲色＝高於目前股價、下跌色＝低於目前股價。\n外框格＝你目前的假設。")}</div>
        <p class="pdesc">假設稍微變動，估值就會大幅改變。看整張表的範圍，比只看單一數字更有意義。</p>
        <table><tr><th class="n">WACC ＼ 退出倍數</th>${exits.map((e) => `<th class="n">${fmt(e, 1)} 倍</th>`).join("")}</tr>${sens}</table></div>
    </div>`;

  $("#dcf-body").querySelectorAll("input[data-a]").forEach((el) => (el.onchange = () => { s[el.dataset.a] = parseFloat(el.value) || 0; s.edited[el.dataset.a] = true; drawDcf(); }));
  $("#dcf-body").querySelectorAll("input[data-y]").forEach((el) => (el.onchange = () => { s.years[+el.dataset.y][el.dataset.k] = parseFloat(el.value) || 0; s.edited[el.dataset.k + el.dataset.y] = true; drawDcf(); }));
  $("#dcf-mid").onchange = (e) => { s.mid = e.target.checked; drawDcf(); };
  $("#dcf-reset").onclick = () => { dcfState = dcfDefaults(b); drawDcf(); };
}

// ------------------------------------------------------------------ SOTP
const SOTP_METRICS = { revenue: "營收", ebitda: "EBITDA", ebit: "營業利益", netinc: "淨利" };
function pageSotp() {
  companyBar("分部加總估值", "Sum of the Parts", async (t, body, msg) => {
    const b = await api(`/api/company/dcf?t=${t}`);
    msg.textContent = `${b.name} · 近四季數字來自 SEC 財報`;
    const key = "mm.sotp." + t;
    const evNow = b.price * b.shares_m + (b.debt_m || 0) - (b.cash_m || 0);
    let segs = JSON.parse(localStorage.getItem(key) || "null") || [
      { name: "核心業務（整間公司）", metric: "ebitda", value: Math.round(b.ttm.ebitda || 0), multiple: b.ttm.ebitda > 0 ? +(evNow / b.ttm.ebitda).toFixed(1) : 10 },
    ];
    body.innerHTML = `
      <div class="banner">免費資料沒有可靠的各部門數字，請從公司年報（10-K）第 8 項的「部門資訊（Segment Information）」附註抄入各事業部的營收或營業利益，再參考同業估值（見「同業比較」頁）給每個部門一個倍數。第一列預設是「整間公司 × 目前 EV/EBITDA」，所以一開始加總會等於市價。不構成投資建議。</div>
      <div id="sp-ins"></div>
      <div class="kpis">
        ${kpi(T("近四季營收", "TTM"), mToYi(b.ttm.revenue))}
        ${kpi(T("近四季 EBITDA", "TTM"), mToYi(b.ttm.ebitda))}
        ${kpi(T("淨負債", "Net Debt"), mToYi((b.debt_m || 0) - (b.cash_m || 0)), { why: "借款 − 現金；負值＝淨現金" })}
        ${kpi("流通股數", fmt(b.shares_m, 0) + " 百萬股")}
        ${kpi("目前股價", money(b.price))}</div>
      <div class="panel"><div class="row-head"><div class="ptitle">${T("各事業部門", "Segments")} ${info("部門價值＝部門指標 × 倍數。\n例如雲端部門營業利益 100 億 × 25 倍＝2,500 億美元。\n高成長、高利潤的部門通常給較高倍數。")}</div><div class="chips"><span class="msg">單位：百萬美元</span><button class="btn ghost" id="sp-add">＋ 新增部門</button><button class="btn ghost" id="sp-reset">重設</button></div></div>
        <p class="pdesc">把公司拆成幾個事業分別估值再加總，常用來找出「整體被市場低估」的多角化公司。</p>
        <div class="scroll" id="sp-table"></div></div>
      <div class="grid2"><div class="panel"><div class="ptitle">${T("各部門貢獻的每股價值", "Value Contribution")}</div><div id="sp-bars"></div></div><div class="panel"><div class="ptitle">${T("加總到每股價值", "Bridge")}</div><div id="sp-bridge"></div></div></div>`;
    const draw = () => {
      localStorage.setItem(key, JSON.stringify(segs));
      segs.forEach((s) => (s.ev = (s.value || 0) * (s.multiple || 0)));
      const ev = segs.reduce((a, s) => a + s.ev, 0);
      const eq = ev - (b.debt_m || 0) + (b.cash_m || 0), px = eq / b.shares_m;
      const diff = (px / b.price - 1) * 100;
      const top = segs.slice().sort((a, c) => c.ev - a.ev)[0];
      $("#sp-ins").innerHTML = insight([
        { tone: diff > 10 ? "up" : diff < -10 ? "down" : "", text: `各部門加總後每股價值約 <b>${money(px)}</b>，現價 ${money(b.price)}：${Math.abs(diff) < 2 ? "幾乎相等（目前仍是預設的整間公司估值，請輸入各部門數字）。" : diff > 10 ? `加總價值比現價高約 ${fmt(diff, 0)}%，依你的假設，市場可能低估了部分事業。` : diff < -10 ? `加總價值比現價低約 ${fmt(-diff, 0)}%，市場給的評價比你的假設更高。` : `差距在 ±10% 內。`}` },
        segs.length > 1 && top && ev ? `價值最大的部門是「${esc(top.name)}」，占全部企業價值 ${fmt(top.ev / ev * 100, 0)}%。` : null,
      ]);
      $("#sp-table").innerHTML = `<table><tr><th>部門名稱</th><th>估值指標</th><th class="n">指標數值</th><th class="n">倍數</th><th class="n">部門價值</th><th class="n">占比</th><th class="n">每股價值</th><th></th></tr>
        ${segs.map((s, i) => `<tr><td><input data-i="${i}" data-k="name" value="${esc(s.name)}" style="width:240px"></td>
          <td><select data-i="${i}" data-k="metric">${Object.entries(SOTP_METRICS).map(([k, l]) => `<option value="${k}" ${s.metric === k ? "selected" : ""}>${l}</option>`).join("")}</select></td>
          <td class="n"><input class="cell" data-i="${i}" data-k="value" value="${s.value}" style="width:100px"></td>
          <td class="n"><input class="cell" data-i="${i}" data-k="multiple" value="${s.multiple}"></td>
          <td class="n">${mm(s.ev)}</td><td class="n">${ev ? fmt(s.ev / ev * 100, 1) : 0}%</td><td class="n">${money(s.ev / b.shares_m)}</td>
          <td><button class="btn ghost" data-del="${i}" title="刪除此部門">×</button></td></tr>`).join("")}</table>`;
      const max = Math.max(...segs.map((s) => Math.abs(s.ev)), 1);
      $("#sp-bars").innerHTML = segs.map((s, i) => `<div style="display:flex;align-items:center;gap:10px;margin:8px 0"><div style="width:200px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(s.name)}</div>
        <div style="flex:1;background:var(--panel2);height:16px;border-radius:999px;overflow:hidden"><div style="height:16px;width:${Math.abs(s.ev) / max * 100}%;background:${RRG_COLORS[i % 12]}"></div></div><div style="width:110px;text-align:right">${money(s.ev / b.shares_m)} / 股</div></div>`).join("");
      $("#sp-bridge").innerHTML = `<table><tr><td>各部門價值加總</td><td class="n">${mm(ev)}</td></tr><tr><td>− 借款總額</td><td class="n">${mm(-(b.debt_m || 0))}</td></tr>
        <tr><td>＋ 現金與短期投資</td><td class="n">${mm(b.cash_m)}</td></tr><tr class="total"><td>股東權益價值</td><td class="n">${mm(eq)}</td></tr>
        <tr class="total"><td>分部加總每股價值</td><td class="n" style="color:var(--accent);font-size:17px">${money(px)}</td></tr>
        <tr><td>相對目前股價 ${money(b.price)}</td><td class="n ${cls(px - b.price)}">${sgn(diff, 1)}</td></tr></table>`;
      $("#sp-table").querySelectorAll("[data-k]").forEach((el) => (el.onchange = () => {
        const s = segs[+el.dataset.i], k = el.dataset.k;
        if (k === "metric") { s.metric = el.value; s.value = Math.round(b.ttm[el.value] || 0); }
        else s[k] = k === "name" ? el.value : parseFloat(el.value) || 0;
        draw();
      }));
      $("#sp-table").querySelectorAll("[data-del]").forEach((el) => (el.onclick = () => { segs.splice(+el.dataset.del, 1); draw(); }));
    };
    $("#sp-add").onclick = () => { segs.push({ name: "新部門", metric: "ebitda", value: 0, multiple: 10 }); draw(); };
    $("#sp-reset").onclick = () => { localStorage.removeItem(key); pageSotp(); };
    draw();
  }, "把公司拆成幾個事業部門，各自估值再加總，看看整體值多少。適合業務很多元的大公司。", [
    "<b>為什麼要分開估</b>：不同事業的成長與利潤差很多，例如雲端業務和硬體業務，市場給的倍數可能差好幾倍。",
    "<b>部門價值</b>＝部門的營收或獲利 × 合理倍數；倍數可參考經營類似業務的上市公司。",
    "<b>加總後</b>扣掉借款、加回現金，再除以股數，就是每股價值。",
    "如果加總價值明顯高於市值，稱為「集團折價」，有時是公司分拆或出售部門的誘因。",
  ]);
}

// ------------------------------------------------------------------ RV
const RV_COLS = [
  ["mcap", "市值", (v) => bn(v, 0)], ["pe", "本益比", mult], ["fpe", "預估本益比", mult], ["ps", "股價營收比", mult], ["pb", "股價淨值比", mult],
  ["ev_ebitda", "EV/EBITDA", mult], ["ev_rev", "EV/營收", mult], ["gross_m", "毛利率", pct1], ["op_m", "營業利益率", pct1],
  ["net_m", "淨利率", pct1], ["rev_g", "營收成長", (v) => sgn(v, 1)], ["roe", "ROE", pct1], ["div_y", "殖利率", (v) => (v == null ? "—" : fmt(v, 2) + "%")], ["y1", "1 年股價報酬", (v) => sgn(v, 1)],
];
const RV_LOWER_BETTER = new Set(["pe", "fpe", "ps", "pb", "ev_ebitda", "ev_rev"]);
let rvX = "rev_g", rvY = "ev_rev";
function pageRv() {
  companyBar("同業比較", "Relative Value", async (t, body, msg) => {
    const load = async (extra) => {
      const d = await api(`/api/company/peers?t=${t}${extra ? "&peers=" + encodeURIComponent(extra) : ""}`);
      msg.textContent = `同業：${extra ? "自訂清單" : d.sub ? "同一個細產業（" + d.sub + "）市值最大的公司" : "同產業市值最大的公司"} · 資料來源：Yahoo`;
      const median = (k) => { const v = d.rows.slice(1).map((r) => r[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
      const pctRank = (k) => { const me = d.rows[0][k]; const v = d.rows.map((r) => r[k]).filter((x) => x != null); if (me == null || v.length < 3) return null; return Math.round(v.filter((x) => x < me).length / (v.length - 1) * 100); };
      const me = d.rows[0] || {};
      // ---- 重點解讀
      const ins = [];
      const vals = ["pe", "ev_ebitda", "ps"].map((k) => (me[k] != null && median(k) ? me[k] / median(k) : null)).filter((x) => x != null);
      if (vals.length) {
        const avgRel = vals.reduce((a, c) => a + c, 0) / vals.length;
        ins.push({ tone: avgRel > 1.2 ? "warn" : avgRel < 0.8 ? "up" : "", text: `綜合本益比、EV/EBITDA、股價營收比，${esc(d.ticker)} 的估值約是同業中位數的 <b>${fmt(avgRel, 2)} 倍</b>：${avgRel > 1.2 ? "比同業貴，市場給它較高溢價，通常要有更快的成長或更好的獲利來支撐。" : avgRel < 0.8 ? "比同業便宜，可能被低估，也可能是成長或獲利較弱，要看原因。" : "和同業差不多。"}` });
      }
      if (me.pe != null && median("pe") != null) ins.push(`本益比 ${mult(me.pe)}，同業中位數 ${mult(median("pe"))}。`);
      const opR = pctRank("op_m"), gR = pctRank("rev_g"), roeR = pctRank("roe");
      if (opR != null) ins.push({ tone: opR >= 60 ? "up" : opR <= 40 ? "down" : "", text: `營業利益率在 ${d.rows.length} 家公司中排在第 <b>${opR}</b> 百分位（100＝最高）${opR >= 60 ? "，本業賺錢效率優於多數同業。" : opR <= 40 ? "，賺錢效率落後多數同業。" : "，居中。"}` });
      if (gR != null) ins.push({ tone: gR >= 60 ? "up" : gR <= 40 ? "down" : "", text: `營收成長率排在第 <b>${gR}</b> 百分位${roeR != null ? `；ROE 排在第 ${roeR} 百分位` : ""}。` });

      body.innerHTML = `
        ${insight(ins)}
        <div class="panel"><div class="row-head"><div class="ptitle">${T("同業比較表", "Peer Comparison")} ${info("第一列（底色標示）＝你查詢的公司。\n同業中位數不含它自己。\n百分位＝它在這群公司中的排名，0＝最低、100＝最高。\n估值倍數「越低越便宜」，所以估值欄位的百分位越低顏色越好；獲利欄位則相反。")}</div>
          <div class="chips"><input id="rv-extra" placeholder="自訂同業，例如 AMD,INTC" style="width:220px" value="${esc(extra || "")}"><button class="btn ghost" id="rv-go">套用同業</button></div></div>
          <p class="pdesc">估值高低要和同類公司比才有意義。雙擊其他公司那一列，可以改查那家公司。</p>
          <div class="scroll"><table><tr><th>公司</th>${RV_COLS.map(([, l]) => `<th class="n">${l}</th>`).join("")}</tr>
          ${d.rows.map((r, i) => `<tr class="${i === 0 ? "sel" : "clickable"}" data-s="${esc(r.symbol)}"><td><b style="${i === 0 ? "color:var(--accent)" : ""}">${esc(r.symbol)}</b><div class="sub">${esc(r.name)}</div></td>${RV_COLS.map(([k, , f]) => `<td class="n">${f(r[k])}</td>`).join("")}</tr>`).join("")}
          <tr class="total"><td>同業中位數</td>${RV_COLS.map(([k, , f]) => `<td class="n">${f(median(k))}</td>`).join("")}</tr>
          <tr><td class="muted">${esc(d.ticker)} 排名百分位</td>${RV_COLS.map(([k]) => { const p = pctRank(k); const good = p == null ? null : RV_LOWER_BETTER.has(k) ? p <= 50 : p >= 50; return `<td class="n ${p == null ? "muted" : good ? "up" : "down"}">${p == null ? "—" : p}</td>`; }).join("")}</tr>
          </table></div></div>
        <div class="panel"><div class="row-head"><div class="ptitle">${T("散佈圖", "Scatter")} ${info("每個點是一家公司。常見用法：X 軸選「營收成長」、Y 軸選「EV/營收」——成長越快的公司通常估值越高；落在趨勢下方的公司相對便宜。")}</div><div class="chips">
          <span class="msg">橫軸</span><select id="rv-x">${RV_COLS.map(([k, l]) => `<option value="${k}" ${k === rvX ? "selected" : ""}>${l}</option>`).join("")}</select>
          <span class="msg">縱軸</span><select id="rv-y">${RV_COLS.map(([k, l]) => `<option value="${k}" ${k === rvY ? "selected" : ""}>${l}</option>`).join("")}</select></div></div><div id="rv-sc"></div></div>`;
      const scatter = () => {
        const el = $("#rv-sc"), W = el.clientWidth || 700, H = 380, L = 56, R = 20, Tp = 14, B = 40;
        const pts = d.rows.filter((r) => r[rvX] != null && r[rvY] != null);
        if (pts.length < 2) { el.innerHTML = `<div class="msg">這兩個指標的資料不足，請換一組。</div>`; return; }
        const xs = pts.map((p) => p[rvX]), ys = pts.map((p) => p[rvY]);
        const pad = (lo, hi) => { const p = (hi - lo) * 0.1 || 1; return [lo - p, hi + p]; };
        const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
        const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - R), Y = (v) => Tp + (1 - (v - y0) / (y1 - y0)) * (H - Tp - B);
        const lab = (k) => RV_COLS.find((c) => c[0] === k)[1];
        let svg = `<svg width="${W}" height="${H}" style="background:${C.bg};border-radius:8px">`;
        for (let i = 0; i <= 4; i++) {
          const yv = y0 + (y1 - y0) * i / 4, xv = x0 + (x1 - x0) * i / 4;
          svg += `<line x1="${L}" x2="${W - R}" y1="${Y(yv)}" y2="${Y(yv)}" stroke="${C.grid}"/><text x="${L - 6}" y="${Y(yv) + 4}" fill="${C.text}" font-size="11" text-anchor="end">${fmt(yv, 1)}</text>
            <text x="${X(xv)}" y="${H - 22}" fill="${C.text}" font-size="11" text-anchor="middle">${fmt(xv, 1)}</text>`;
        }
        svg += `<text x="${(L + W) / 2}" y="${H - 5}" fill="${C.strong}" font-size="12" text-anchor="middle">${lab(rvX)}</text><text x="14" y="${H / 2}" fill="${C.strong}" font-size="12" text-anchor="middle" transform="rotate(-90 14 ${H / 2})">${lab(rvY)}</text>`;
        pts.forEach((p) => { const isMe = p.symbol === d.ticker;
          svg += `<circle cx="${X(p[rvX])}" cy="${Y(p[rvY])}" r="${isMe ? 7 : 5}" fill="${isMe ? C.accent : alpha(C.grey, 0.8)}" stroke="${C.bg}" stroke-width="1.5"/><text x="${X(p[rvX]) + 9}" y="${Y(p[rvY]) + 4}" fill="${isMe ? C.accent : C.strong}" font-size="11" font-weight="${isMe ? 700 : 400}">${esc(p.symbol)}</text>`; });
        el.innerHTML = svg + "</svg>";
      };
      $("#rv-x").onchange = (e) => { rvX = e.target.value; scatter(); };
      $("#rv-y").onchange = (e) => { rvY = e.target.value; scatter(); };
      $("#rv-go").onclick = () => { body.innerHTML = `<div class="loading">載入同業資料中</div>`; load($("#rv-extra").value.trim()); };
      body.querySelectorAll("tr.clickable[data-s]").forEach((tr) => (tr.ondblclick = () => { $("#co-sym").value = tr.dataset.s; $("#co-load").click(); }));
      scatter();
    };
    body.innerHTML = `<div class="loading">載入同業資料中（約 10 家公司）</div>`;
    await load("");
  }, "和同產業的公司相比，這家公司的股價算貴還是便宜？賺錢能力排在第幾名？", [
    "<b>為什麼要比同業</b>：科技股本益比 30 倍可能很正常，銀行股 30 倍就非常貴；不同產業標準差很多。",
    "<b>中位數</b>：把同業排一排取中間值，比平均數不容易被極端值拉偏。",
    "<b>百分位</b>：0＝這群中最低、100＝最高。估值倍數越低越便宜；利潤率、成長率越高越好。",
    "比別人貴不一定不好：如果成長更快、利潤更高，市場給溢價是合理的。用散佈圖可以一眼看出來。",
  ]);
}

Object.assign(PAGES, { val: pageVal, fa: pageFa, dvd: pageDvd, cf: pageCf, dcf: pageDcf, sotp: pageSotp, rv: pageRv });
