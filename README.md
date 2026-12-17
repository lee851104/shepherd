# Meridian Markets — 本機市場儀表板

參考 Shepherd Capital Markets 影片中的會員儀表板自建（規格見 [SPEC.md](SPEC.md)），只在本機執行。

## 啟動

```powershell
python server.py
```

打開 http://127.0.0.1:8050 。第一次載入會下載約 520 檔股票 3 年日線（約 15–60 秒），之後走 `cache/` 快取。
開盤時段快取 10 分鐘，收盤後 6 小時；要強制更新就刪掉 `cache/` 資料夾。

## 頁面（右上選單切換，共 14 頁）

| 群組 | 頁面 | 內容 | 資料來源 |
|---|---|---|---|
| COMPANY | VAL 估值與品質 | 本益比、P/S、P/B、EV/EBITDA 等倍數；毛利率、ROE、ROIC、FCF 率等（▲▼ 對比一年前）；營收、利潤率、EPS、FCF 年/季趨勢圖 | SEC EDGAR + Yahoo 現價 |
| COMPANY | RV 同業比較 | 同 GICS 子產業市值前 10 大的倍數與獲利能力、中位數、百分位、可選 X/Y 的散佈圖；可自訂同業 | Yahoo |
| COMPANY | FA 財報 | 損益表、資產負債表、現金流量表，年 / 季切換 | SEC EDGAR |
| COMPANY | DVD 股利 | 近 12 月股利、殖利率、配發率、1/3/5 年成長、連續調升年數、歷年股利、殖利率走勢、FCF 覆蓋率 | Yahoo + SEC |
| COMPANY | CF 申報文件 | 最近約 1000 份 SEC 文件，可依表單類型篩選與搜尋，連到 sec.gov 原文 | SEC EDGAR |
| COMPANY | DCF 現金流折現 | 歷史 5 年自動帶入、未來 5 年可逐格修改；WACC、退出倍數、年中慣例；EV→股權價值；WACC × 退出倍數敏感度表（修改會存在瀏覽器） | SEC + 10 年美債 + Yahoo beta |
| COMPANY | SOTP 分部加總 | 自行輸入各事業部門數字與倍數，加總成每股價值（免費資料沒有可靠的分部數字） | SEC TTM 數字 |
| MARKETS | MARKETS | SPY/QQQ/IWM 報價與盤後、回撤、漲跌家數、板塊表現與 S&P 權重、板塊 1 年累積報酬圖、站上 200 日均線比例、漲跌前 10、板塊寬度、均線斜率 | Yahoo、Wikipedia、Nasdaq |
| MARKETS | TECHNICALS | 相對強弱比值 + 60/200MA + MACD(8/17/9)；個股 K 線、SMA、斜率、Z-score | Yahoo |
| MARKETS | HEAT MAPS | S&P 500 / Nasdaq-100 市值加權熱力圖，1D–YTD；點方塊跳到該股技術面 | Yahoo + Nasdaq 市值 |
| MARKETS | SECTOR ROTATION | 板塊 / 子產業相對旋轉圖 (RRG)、四象限、尾巴、RS 線、排行表 | Yahoo |
| MARKETS | REBALANCING | 輸入持股與目標權重，顯示偏離區間與再平衡交易（存在瀏覽器） | Yahoo 即時價 |
| MACRO & RATES | FIXED INCOME | 美債殖利率表、殖利率曲線、2s10s / 3m10s、信用利差、HY/IG 殖利率 | US Treasury、FRED |
| MACRO & RATES | MACRO | 成長 / 就業 / 通膨表（依 5 年 z-score 上色）、景氣象限、Fed funds 期貨推算的利率路徑、NFCI、OFR 金融壓力指數、原物料 | FRED、OFR、Yahoo 期貨 |

公司頁的股票代號在七頁間共用，只支援在 SEC 申報的美國公司。

## 介面

- 左側選單切換頁面；手機或窄視窗時點左上 ☰ 打開。點左上標誌回到大盤總覽。
- 每頁頂端有白話說明、可展開的「新手看這裡」，以及依當下數據自動產生的「重點解讀」。
- 右上可切換 **亮色／深色**，以及漲跌顏色 **綠漲紅跌（美股習慣）／紅漲綠跌（台股習慣）**，設定會記住。

## SEC 連線設定

SEC 要求自動化程式在 User-Agent 帶上名稱與聯絡信箱。預設用通用字串；想用自己的就在啟動前設定：

```powershell
$env:SEC_USER_AGENT = "MyDashboard you@example.com"; python server.py
```

## 檔案

- `data.py` — 市場、技術面、固定收益
- `markets_ext.py` — 熱力圖、RRG、即時價、總經
- `company.py` — 公司財報（SEC EDGAR XBRL）、股利、申報文件、同業、DCF 輸入
- `server.py` — FastAPI，提供 `/api/*` 與網頁
- `static/` — 前端（原生 JS + TradingView lightweight-charts，從 unpkg CDN 載入），每頁一個檔案在 `static/pages/`

## 網站版（GitHub Pages）

推到 GitHub 的 `main` 分支後，`.github/workflows/deploy.yml` 會自動：

1. 執行 `build_static.py`，把所有頁面需要的資料預先算好存成 JSON（`dist/data/`）
2. 發佈到 GitHub Pages：https://lee851104.github.io/shepherd/

排程：美股交易時段（週一到週五）每小時更新一次，收盤後再跑一次；個股資料超過 20 小時才重建（約 520 家公司，需要幾分鐘）。
也可以到 GitHub 的 Actions 頁面手動執行「更新資料並部署網站」。

網站版和本機版的差異：

- 資料最多延遲約 1 小時，不是即時報價
- 技術分析只能查 S&P 500、那斯達克 100 成分股與常見 ETF（約 580 檔）；個股頁只收錄 S&P 500 與那斯達克 100 成分股
- 想查任意代號、即時價格，在自己電腦執行 `python server.py`

選用設定：在 repo 的 Settings → Secrets and variables → Actions 新增 `SEC_USER_AGENT`（格式 `名稱 聯絡信箱`），SEC 連線就會用你的身分；不設定則用通用字串。

`seed/` 是成分股名單與市值的備份快照：GitHub 的伺服器連不上 Wikipedia／Nasdaq 時會改用它。

## 即時版（Hugging Face Space）

和本機版功能完全一樣（任何代號、即時價格），用 Docker 執行 `server.py`。閒置約 48 小時會休眠，再次開啟要等 1～2 分鐘。

一次性設定：

1. 到 https://huggingface.co 註冊，在 Settings → Access Tokens 建立一個 **Write** 權限的 token
2. 在 GitHub repo 的 Settings → Secrets and variables → Actions：
   - Secrets 新增 `HF_TOKEN`（貼上 token）
   - （選用）Variables 新增 `HF_SPACE`，例如 `你的帳號/meridian-markets`；不設定就用這個預設名稱
3. 到 Actions 頁面手動執行「部署到 Hugging Face（即時版）」，或推新的 commit

Space 會自動建立，之後每次推到 `main` 都會自動同步。網址：`https://huggingface.co/spaces/<帳號>/<Space 名稱>`。
沒設定 `HF_TOKEN` 時，這個流程會直接略過，不會失敗。

也可以在任何有 Docker 的地方執行：

```powershell
docker build -t meridian .
docker run -p 7860:7860 meridian
```

## 指標定義

- **回撤**：最新收盤距 10 年內最高收盤的 %，以及高點後的交易日數（用收盤價算，所以會跟用盤中高點的網站略有不同）
- **均線斜率（板塊表）**：板塊成分股各自 N 日 SMA 過去 5 天變化 % 的中位數
- **SMA SLOPE (% PER DAY)**：SMA 在斜率窗口內的每日平均變化率
- **Z-SCORE**：(收盤 − 200 日均線) / 200 日價格標準差
- **200 SMA SLOPE**：200 日均線在斜率窗口內的變化，年化
- **RRG**：群組指數 ÷ SPY 為 RS；RS-Ratio = 100 × RS / RS 50 日均；RS-Momentum = 100 + 2 × (Ratio − 10 日前 Ratio)
- **TTM**：最近四季加總；ROE 用平均股東權益；ROIC = 營業利益 × (1 − 21%) ÷ (負債 + 權益 − 現金)
- **DCF**：無槓桿 FCF = EBIT × (1 − 稅率) + 折舊攤銷 − 資本支出 − 營運資金變動；終值 = 最後一年 EBITDA × 退出倍數

僅供個人研究，不構成投資建議。
