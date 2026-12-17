# 市場儀表板規格（依 Shepherd Capital Markets 影片畫面整理）

來源：2026-12-14 / 12-15 / 12-16 三支【美股复盘】影片截圖。
原站 shepherdcapitalmarkets.com 為 Patreon 會員專屬，無法直接參考；以下全部由影片畫面推得。
自建版本使用自己的名稱與資料來源，不沿用對方品牌。

## 整體風格
- 深色背景（近黑 #0d0d0d），等寬字體（類 JetBrains Mono / IBM Plex Mono），全大寫小標
- 主色：橘色（#f0a040 類）標題與按鈕，漲綠跌紅
- 頂欄：左側 LOGO + "MARKET DASHBOARD"、中間頁面切換下拉（MARKETS / TECHNICALS / FIXED INCOME …）、右側市場狀態（● MARKET CLOSED）
- 每個區塊標題旁有 (i) 說明圖示；圖表有時間範圍按鈕 1M 3M 6M YTD 1Y 3Y 5Y 10Y LOG

## 頁面 1：MARKETS
1. 頂部 KPI 卡片列：
   - SPY / QQQ / IWM：收盤價、盤後價(AH)、日漲跌與 %
   - SPX DRAWDOWN / NDX DRAWDOWN：距高點 %、距高點交易日數 (HIGH 日期)
   - SPX ADV / DEC、NDX ADV / DEC：上漲/下跌/持平家數 + RATIO
2. 各指數區塊（S&P 500 (SPX)、NASDAQ 100 (NDX)，可能還有 Russell）：
   - 左：價格面積圖（橘色漸層）
   - 右：% OF 成分股 ABOVE 200-DAY MA（含 50% 虛線）
   - TOP 10 GAINERS / TOP 10 LOSERS 表格：Ticker+名稱、Sector、Sub-sector、Price、% CHG
   - 板塊表現表（Sector ETF：XLU、XLRE、XLB…，多個期間報酬 + 迷你折線）
   - MARKET BREADTH BY SECTOR：Sector、N、% above 5/20/50/100/200 DMA
   - MOVING AVERAGE SLOPES：Sector × 5D/20D/50D/100D/200D 均線斜率

## 頁面 2：TECHNICALS
1. RELATIVE STRENGTH RATIO
   - Preset 下拉 + Numerator / Denominator（例 XSD/SMH、QQQ/SPY、SMH/QQQ）+ Period（1Y…）+ LOAD
   - 比值線 + 60MA + 200MA；滑鼠 tooltip 顯示日期與三值
   - 下方 MACD (8/17/9)：MACD、Signal、Histogram（綠/紅）
2. SINGLE-TICKER TECHNICALS
   - 輸入：Ticker、MA Periods（20,50,200）、Slope Window(D)（5）、Period（5Y）+ LOAD
   - 數據列：PRICE、DAY、52W HIGH、52W LOW、REL VOL、20/50/200 SMA、DIST vs 200、Z-SCORE、200 SMA SLOPE
   - 主圖：LINE / CANDLES 切換、期間按鈕、+INDICATOR、SMA 20/50/200 標籤可移除
   - 下方兩小圖：SMA SLOPE (% PER DAY)、Z-SCORE VS 200 DMA（直方圖）

## 頁面 3：FIXED INCOME
1. 說明文字（美國財政部殖利率公布時間）
2. TREASURY YIELDS — LEVEL & CHANGE (BPS)：3M/4M/6M/1Y/2Y/3Y/5Y/7Y/10Y/20Y/30Y；欄位 YIELD、1D、1W、1M、YTD；加 10Y−2Y、10Y−3M 列
3. 殖利率曲線圖：Latest / 1 Week Ago / 1 Month Ago / Start of Year 四條曲線
4. CURVE SLOPES OVER TIME（2s10s / 3m10s）
5. CREDIT SPREADS BY RATING (OAS)：BB、B、CCC & lower、BBB(IG)、HY aggregate
6. HIGH-YIELD & INVESTMENT-GRADE YIELDS

## 免費資料來源（建議）
- 股價/ETF/成分股：yfinance（Yahoo）
- 成分股清單：Wikipedia S&P 500 / Nasdaq-100 列表
- 公債殖利率：US Treasury 每日殖利率 CSV 或 FRED（DGS3MO…DGS30）
- 信用利差：FRED（BAMLH0A1HYBBEY / BAMLH0A2HYBEY / BAMLH0A3HYCEY / BAMLC0A4CBBB / BAMLH0A0HYM2）

---

# 補充：完整頁面清單（2026-12-17 第二輪查看影片後）

來源：「吓死我了！英伟达暴涨31%…」17:41 工具介紹段落中的導覽選單，加上「美债利率重回5%」、「美股大反弹很惊人」、「黄仁勋走了，英伟达还值多少钱」、「纳指暴跌进入技术性熊市」等影片畫面。
頁尾寫明資料來源：Yahoo（行情）、SEC EDGAR（財報與估值）、FRED 與美國財政部（總經與利率）、Atlanta Fed（升降息機率）。

| 群組 | 代碼 | 頁面 | 狀態 |
|---|---|---|---|
| COMPANY | VAL | Valuation & Quality | ✅ 已做 |
| COMPANY | RV | Rel Value | ✅ 已做（依名稱推測） |
| COMPANY | FA | Financials | ✅ 已做（依名稱推測） |
| COMPANY | DVD | Dividends | ✅ 已做（依名稱推測） |
| COMPANY | CF | Filings | ✅ 已做（依名稱推測） |
| COMPANY | DCF | DCF | ✅ 已做 |
| COMPANY | SOTP | SOTP（分部加總估值） | ✅ 已做（依名稱推測；分部數字需手動輸入） |
| MARKETS | GP | Technicals | ✅ 已做 |
| MARKETS | MKT | Markets | ✅ 已做 |
| MARKETS | IMAP | Heat Maps | ✅ 已做 |
| MARKETS | RRG | Sector Rotation | ✅ 已做 |
| MARKETS | REBAL | Rebalancing | ✅ 已做 |
| MACRO & RATES | YCRV | Fixed Income | ✅ 已做 |
| MACRO & RATES | MACRO | Macro | ✅ 已做（升降息路徑改用 Fed funds 期貨推算，非 Atlanta Fed） |

## VAL — Valuation & Quality
- 副標：TRAILING MULTIPLES · PROFITABILITY · TRENDS · SEC-SOURCED
- 公司區塊：Ticker 輸入 + LOAD，顯示價格與資料時間
- VALUATION MULTIPLES（trailing）：Trailing P/E、P/S、P/B、EV/EBITDA、EV/Revenue、Trailing EPS、Market Cap、Enterprise Value
- PROFITABILITY & QUALITY（TTM，▲▼ 對比一年前）：Gross / Operating / Net Margin、ROE、ROIC、FCF Margin、Revenue Growth (YoY)、Rule of 40、Cash Conversion、Net Debt / EBITDA
- FUNDAMENTAL TRENDS（Annual / Quarterly 切換）：Revenue & Growth（長條 + YoY 折線）、Margins（毛利/營業/淨利）、Net Income & Diluted EPS、Free Cash Flow & FCF Margin

## DCF
- 頂部說明：教學用、非目標價；未修改的數字自動由 SEC 財報帶入
- ASSUMPTIONS：Risk-free rate (10Y UST)、Beta、Equity risk premium、Cost of debt、Tax rate、Exit multiple (EV/EBITDA)、Terminal growth、Mid-year convention 勾選
- WACC 列：WACC、Cost of equity、權益/負債比重
- MODEL 表（$ millions）：歷史 5 年 + 預測 5 年（可編輯）：Revenue、% growth、EBIT、% margin、Taxes、EBIAT、D&A、% of sales、CapEx、% of sales、Change in NWC、% of sales、Unlevered FCF、PV of FCF；按鈕 Reset historical to SEC / Clear all inputs
- TERMINAL VALUE & ENTERPRISE → EQUITY BRIDGE：Terminal EBITDA、× Exit multiple = TV、PV of TV、TV 占 EV 比例、PV of forecast FCF、EV、減淨負債、Equity value、每股價值
- SENSITIVITY：implied price（WACC × exit multiple 矩陣）

## RRG — Sector Rotation
- 提示列：分類為近似 GICS、研究用途
- 控制：LEVEL L1–L4（板塊→產業群→產業→子產業）、WEIGHTING Cap-wtd / Equal-wtd、LOOKBACK 1M/3M/6M/12M、MIN NAMES、PATH Arrows / Tails
- 左：RELATIVE ROTATION GRAPH，X = RS-Ratio（相對 SPX 的強弱水準），Y = RS-Momentum，四象限 Improving / Leading / Weakening / Lagging，每組一條軌跡
- 右：RELATIVE STRENGTH vs SPX（前 3／後 3，以 100 為基準），點表格列可增減
- 下：STRONGEST / WEAKEST 卡片（報酬、RS、象限、成員數、上漲比例、最大權重股）＋排名表

## IMAP — Heat Maps
- S&P 500 成分股樹狀圖（面積 = 市值），依 GICS 板塊分組，紅綠代表報酬
- 期間 1D / 1W / 1M / 3M / YTD / 1Y
- 滑鼠提示：代號、名稱、板塊、權重、價格，以及 1D/1W/1M/3M/YTD/1Y 報酬

## MACRO
- 頂部景氣判斷：如 "Now (Sep 2026): Reflation — growth above trend, inflation is accelerating"
- GROWTH & ACTIVITY（最近 12 個月熱力表）：Chicago Fed NAI (3-mo)、Atlanta Fed GDPNow、Real GDP、Industrial Production、Real Retail Sales、Personal Income、Personal Spending、Empire State Mfg、Philly Fed Mfg
- LABOR MARKET：Unemployment Rate、Nonfarm Payrolls、Avg Hourly Earnings、Job Openings (JOLTS)
- INFLATION — PCE & CPI：Headline PCE、Core PCE、Trimmed Mean PCE（1M 年化 / 6M 年化 / 12M）、Headline CPI、Core CPI
- FED — MARKET-IMPLIED PATH、BY HORIZON（Atlanta Fed 市場隱含升降息機率）
- 金融狀況：Chicago Fed NFCI、OFR Financial Stress Index
- COMMODITIES & USD：Gold、Silver、Platinum、Palladium、WTI、Copper、Natural Gas、Uranium、US Dollar (DXY)，欄位 Price / 1D / 1W / 1M / YTD / 1Y

## REBAL — Rebalancing
- 每個部位設定目標權重和容許區間（上下限）
- 圖示各部位目前位置 vs 上次調整時，標示「區間內 ✓」或超出
- 超出區間時算出要買賣多少回到目標

## 推測頁面（影片沒出現畫面，依名稱推測）
- RV：與同業比較估值倍數和獲利能力
- FA：損益表、資產負債表、現金流量表（年／季）
- DVD：股利歷史、殖利率、配發率、股利成長
- CF：SEC 申報文件列表（10-K / 10-Q / 8-K）與連結
- SOTP：各事業部門分別估值後加總
