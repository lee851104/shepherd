"use strict";
// ================================================================== REBALANCING — 投資組合再平衡
// Holdings live only in this browser (localStorage). Nothing is sent anywhere except the ticker list for prices.
const REBAL_KEY = "mm.rebal.v1";
const REBAL_DEFAULT = {
  cash: 10000,
  rows: [
    { name: "美國大型股", ticker: "SPY", shares: 60, target: 40, band: 5 },
    { name: "那斯達克 100", ticker: "QQQ", shares: 30, target: 20, band: 4 },
    { name: "半導體", ticker: "SMH", shares: 30, target: 10, band: 3 },
    { name: "黃金", ticker: "GLD", shares: 30, target: 10, band: 3 },
    { name: "長天期美債", ticker: "TLT", shares: 100, target: 10, band: 3 },
  ],
  cashTarget: 10,
  last: null,       // { date, weights: {ticker: w} }
};
const rebalLoad = () => { try { return JSON.parse(localStorage.getItem(REBAL_KEY)) || structuredClone(REBAL_DEFAULT); } catch (_) { return structuredClone(REBAL_DEFAULT); } };
const rebalSave = (p) => localStorage.setItem(REBAL_KEY, JSON.stringify(p));
let rebalPrices = {};

async function pageRebal() {
  app.innerHTML = pageHead("投資組合再平衡", "Rebalancing",
    "你的持股比例有沒有偏離當初設定的目標？如果偏離太多，要買賣多少股才能調回來？",
    [
      "<b>為什麼要再平衡</b>：漲多的資產占比會越來越大，讓組合風險悄悄變高。定期把比例調回目標，等於紀律地「賣高買低」。",
      "<b>目標比例</b>：你希望每項資產占總資產的百分比，全部（含現金）加起來應為 100%。",
      "<b>容忍區間（±百分點）</b>：允許偏離目標的範圍。例如目標 40%、區間 ±5，代表 35%～45% 之間都不用動，避免頻繁交易增加手續費與稅負。",
      "只有超出區間的項目才會建議交易，並把它調回目標比例；股數四捨五入，零頭留在現金。",
      "持股資料只存在這個瀏覽器，不會上傳；只有股票代號會用來查詢即時價格。",
    ]) + `
    <div id="rb-insight"></div>
    <div class="panel"><div class="row-head"><div class="ptitle">${T("持股與目標", "Holdings")} ${info("輸入每項資產的股數、目標比例與容忍區間。\n修改後會自動重新計算並儲存在這個瀏覽器。")}</div>
      <div class="chips"><button class="btn ghost" id="rb-add">＋ 新增一列</button><button class="btn ghost" id="rb-reset">恢復範例</button><button class="btn" id="rb-refresh">更新價格</button></div></div>
      <p class="pdesc">範例組合僅供示範，請改成你自己的持股。</p>
      <div class="scroll" id="rb-edit"></div></div>
    <div class="panel"><div class="row-head"><div class="ptitle">${T("目前比例 vs 容忍區間", "Position vs Band")} ${info("淺色區塊 = 容忍區間，直線 = 目標比例。\n實心圓點 = 今天的比例；灰色圓點 = 上次按「標記為已再平衡」時的比例。\n圓點跑出淺色區塊就代表需要調整。")}</div>
      <div class="chips"><span class="msg" id="rb-last"></span><button class="btn ghost" id="rb-mark">標記為已再平衡</button></div></div>
      <div id="rb-bands"></div></div>
    <div class="panel"><div class="ptitle">${T("建議交易", "Trades to Restore Targets")} ${info("只針對超出容忍區間的項目，計算買賣多少股可以回到目標比例。\n股數四捨五入到整股，差額留在現金。未考慮手續費與稅。")}</div><div class="scroll" id="rb-trades"></div></div>`;

  $("#rb-add").onclick = () => { const p = rebalLoad(); p.rows.push({ name: "", ticker: "", shares: 0, target: 0, band: 3 }); rebalSave(p); drawRebalEditor(); };
  $("#rb-reset").onclick = () => { rebalSave(structuredClone(REBAL_DEFAULT)); drawRebalEditor(); refreshRebalPrices(); };
  $("#rb-refresh").onclick = refreshRebalPrices;
  $("#rb-mark").onclick = () => {
    const p = rebalLoad(), w = rebalCompute(p);
    p.last = { date: new Date().toISOString().slice(0, 10), weights: Object.fromEntries(w.rows.map((r) => [r.key, r.weight])) };
    rebalSave(p); drawRebal();
  };
  drawRebalEditor();
  await refreshRebalPrices();
}

function drawRebalEditor() {
  const p = rebalLoad();
  const tgtSum = p.rows.reduce((a, r) => a + (+r.target || 0), 0) + (+p.cashTarget || 0);
  $("#rb-edit").innerHTML = `<table><tr><th>名稱</th><th>代號</th><th class="n">股數</th><th class="n">目標比例 %</th><th class="n">容忍區間 ±百分點</th><th></th></tr>
    ${p.rows.map((r, i) => `<tr><td><input data-i="${i}" data-k="name" value="${esc(r.name)}" style="width:170px"></td>
      <td><input data-i="${i}" data-k="ticker" class="sym" value="${esc(r.ticker)}"></td>
      <td class="n"><input data-i="${i}" data-k="shares" class="cell" value="${r.shares}"></td>
      <td class="n"><input data-i="${i}" data-k="target" class="cell" value="${r.target}"></td>
      <td class="n"><input data-i="${i}" data-k="band" class="cell" value="${r.band}"></td>
      <td><button class="btn ghost" data-del="${i}" title="刪除這一列">×</button></td></tr>`).join("")}
    <tr><td>現金</td><td class="muted">美元</td><td class="n"><input data-k="cash" class="cell" value="${p.cash}" style="width:100px"></td>
      <td class="n"><input data-k="cashTarget" class="cell" value="${p.cashTarget}"></td><td class="n muted">±2</td><td></td></tr>
    <tr class="total"><td colspan="3">目標比例合計</td><td class="n ${Math.abs(tgtSum - 100) > 0.01 ? "down" : "up"}">${fmt(tgtSum, 1)}%</td><td colspan="2" class="muted">${Math.abs(tgtSum - 100) > 0.01 ? "合計應為 100%，請調整" : "✓"}</td></tr></table>`;
  $("#rb-edit").querySelectorAll("input").forEach((inp) => (inp.onchange = () => {
    const q = rebalLoad(), k = inp.dataset.k;
    const val = ["name", "ticker"].includes(k) ? inp.value.trim() : parseFloat(inp.value) || 0;
    if (inp.dataset.i != null) q.rows[+inp.dataset.i][k] = k === "ticker" ? val.toUpperCase() : val; else q[k] = val;
    rebalSave(q); drawRebalEditor();
    if (k === "ticker") refreshRebalPrices(); else drawRebal();
  }));
  $("#rb-edit").querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => { const q = rebalLoad(); q.rows.splice(+b.dataset.del, 1); rebalSave(q); drawRebalEditor(); drawRebal(); }));
}

async function refreshRebalPrices() {
  const p = rebalLoad();
  const syms = p.rows.map((r) => r.ticker).filter(Boolean);
  $("#rb-last").textContent = "正在更新價格…";
  try { if (syms.length) rebalPrices = { ...rebalPrices, ...(await api("/api/quotes?symbols=" + encodeURIComponent(syms.join(",")))) }; }
  catch (e) { $("#rb-last").textContent = "價格更新失敗：" + e.message; return; }
  drawRebal();
}

function rebalCompute(p) {
  const rows = p.rows.filter((r) => r.ticker).map((r) => {
    const price = rebalPrices[r.ticker];
    return { ...r, key: r.ticker, price, value: price != null ? price * r.shares : 0 };
  });
  rows.push({ name: "現金", ticker: "CASH", key: "CASH", shares: null, price: 1, value: +p.cash || 0, target: +p.cashTarget || 0, band: 2 });
  const total = rows.reduce((a, r) => a + r.value, 0);
  rows.forEach((r) => {
    r.weight = total ? (r.value / total) * 100 : 0;
    r.dev = r.weight - r.target;
    r.out = Math.abs(r.dev) > r.band;
  });
  return { rows, total };
}

/** Whole-share trades that bring out-of-band positions back to target. */
function rebalTrades(rows, total) {
  return rows.filter((r) => r.out && r.ticker !== "CASH" && r.price).map((r) => {
    const sh = Math.round(((r.target / 100) * total - r.value) / r.price);
    return { r, sh, amt: sh * r.price };
  }).filter((t) => t.sh !== 0);
}

function rebalInsight(rows, total, trades) {
  const items = [];
  const out = rows.filter((r) => r.out && (r.price != null || r.ticker === "CASH"));
  const noPrice = rows.filter((r) => r.ticker !== "CASH" && r.price == null);
  const worst = rows.filter((r) => r.price != null || r.ticker === "CASH").sort((a, b) => Math.abs(b.dev) - Math.abs(a.dev))[0];
  items.push({ tone: "", text: `組合總值 <b>${money(total, 0)}</b>，共 ${rows.length} 項（含現金）。` });
  if (!out.length) items.push({ tone: "up", text: "所有項目都在容忍區間內，<b>目前不需要交易</b>。再平衡不必頻繁進行，等有項目超出區間再處理即可。" });
  else items.push({ tone: "warn", text: `<b>${out.length} 項超出容忍區間</b>：${out.map((r) => `${esc(r.name || r.ticker)}（目前 ${fmt(r.weight, 1)}%，目標 ${fmt(r.target, 1)}%±${fmt(r.band, 1)}）`).join("、")}。` });
  if (worst && Math.abs(worst.dev) > 0.05) items.push({ tone: worst.out ? "warn" : "", text: `偏離最多的是 ${esc(worst.name || worst.ticker)}：比目標${worst.dev > 0 ? "多" : "少"} ${fmt(Math.abs(worst.dev), 1)} 個百分點${worst.dev > 0 ? "（多半是因為它漲得比其他資產多）" : ""}。` });
  if (trades.length) {
    const buy = trades.filter((t) => t.sh > 0).reduce((a, t) => a + t.amt, 0), sell = -trades.filter((t) => t.sh < 0).reduce((a, t) => a + t.amt, 0);
    items.push({ tone: "", text: `建議賣出約 <b>${money(sell, 0)}</b>、買進約 <b>${money(buy, 0)}</b>，差額由現金補足或存入；實際交易前請考慮手續費與稅負。` });
  }
  if (noPrice.length) items.push({ tone: "down", text: `查不到價格：${noPrice.map((r) => esc(r.ticker)).join("、")}，請確認代號是否正確（需為美股代號）。` });
  return insight(items, "重點解讀", "依你輸入的持股與即時價格計算，僅供參考，不是投資建議。");
}

function drawRebal() {
  const p = rebalLoad(), { rows, total } = rebalCompute(p);
  $("#rb-last").textContent = (p.last ? `上次再平衡：${p.last.date}` : "尚未標記過再平衡") + ` · 總值 ${money(total, 0)}`;
  const trades = rebalTrades(rows, total);
  $("#rb-insight").innerHTML = rebalInsight(rows, total, trades);

  const maxW = Math.max(10, ...rows.map((r) => Math.max(r.weight, r.target + r.band, p.last?.weights[r.key] || 0))) * 1.1;
  const pos = (w) => Math.max(0, Math.min(100, (w / maxW) * 100));
  $("#rb-bands").innerHTML = `<table>${rows.map((r) => {
    const lastW = p.last?.weights[r.key];
    const state = r.price == null && r.ticker !== "CASH" ? `<span class="pill neutral">查無價格</span>`
      : r.out ? `<span class="pill down">${r.dev > 0 ? "高於區間" : "低於區間"}</span>` : `<span class="pill up">區間內 ✓</span>`;
    return `<tr><td style="width:190px"><b>${esc(r.name || r.ticker)}</b> <span class="muted">${r.ticker === "CASH" ? "" : esc(r.ticker)}</span></td>
      <td style="width:55%;vertical-align:middle"><div class="band">
        <div class="zone" style="left:${pos(r.target - r.band)}%;width:${pos(r.target + r.band) - pos(r.target - r.band)}%"></div>
        <div class="tgt" style="left:${pos(r.target)}%"></div>
        ${lastW != null ? `<div class="dot" style="left:${pos(lastW)}%;background:${C.grey}" title="上次：${fmt(lastW, 1)}%"></div>` : ""}
        <div class="dot" style="left:${pos(r.weight)}%;background:${r.out ? C.down : C.accent}" title="今天：${fmt(r.weight, 1)}%"></div></div></td>
      <td class="n">${fmt(r.weight, 1)}% <span class="muted">／目標 ${fmt(r.target, 1)}%</span></td>
      <td class="n">${state}</td></tr>`;
  }).join("")}</table>`;

  if (!trades.length) { $("#rb-trades").innerHTML = `<div class="msg" style="padding:8px 0">所有項目都在容忍區間內，不需要交易。</div>`; return; }
  let cashDelta = 0;
  const lines = trades.map(({ r, sh, amt }) => {
    cashDelta -= amt;
    return `<tr><td>${esc(r.name)} <span class="muted">${esc(r.ticker)}</span></td><td><span class="pill ${sh > 0 ? "up" : "down"}">${sh > 0 ? "買進" : "賣出"}</span></td>
      <td class="n">${fmt(Math.abs(sh), 0)}</td><td class="n">${money(r.price)}</td><td class="n">${money(Math.abs(amt), 0)}</td>
      <td class="n">${fmt(r.weight, 1)}% → ${fmt(((r.value + amt) / total) * 100, 1)}%</td></tr>`;
  });
  $("#rb-trades").innerHTML = `<table><tr><th>項目</th><th>動作</th><th class="n">股數</th><th class="n">價格</th><th class="n">金額</th><th class="n">比例變化</th></tr>${lines.join("")}
    <tr class="total"><td colspan="4">現金淨變化</td><td class="n ${cls(cashDelta)}">${cashDelta >= 0 ? "+" : "−"}${money(Math.abs(cashDelta), 0)}</td><td class="n">現金比例 → ${fmt((((+p.cash || 0) + cashDelta) / total) * 100, 1)}%</td></tr></table>`;
}

PAGES.rebal = pageRebal;
