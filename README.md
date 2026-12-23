# 智慧排課與分班系統

> 給教學單位用的排課後台：排課老師把教師、教室、學生**拖曳**進課程，手機則改成分步點選；系統即時檢查衝堂、教師時數、可授課級數與學生必排時段，並能把本季課表一鍵升級成下一季。

React 18 ＋ Node.js（Express）＋ MySQL，前後端以 TypeScript 撰寫、共用同一份排課規則。作品集展示版讓**每位訪客都有自己獨立的資料沙盒**，可以放心亂改。

**線上展示：<https://tim2131-smart-scheduling.vercel.app>**（登入頁點一下示範帳號即可進入）

| 總覽                                        | 行事曆拖曳排課                                            |
| ------------------------------------------- | --------------------------------------------------------- |
| ![總覽畫面](docs/screenshots/dashboard.png) | ![拖曳課程到其他時段](docs/screenshots/calendar-drag.png) |

**手機也能排課**：不用拖曳，改成「課程 → 教師 → 教室 → 學生」四步點選，換時間時直接標出哪個時段可以、原教室有人用就幫忙找空教室。

![手機排課](docs/screenshots/phone.png)

## 功能

| 模組           | 重點                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 登入與帳號     | 管理者、老師、分班老師、學生四種身分，選單依身分顯示；同一個帳號可以有多種身分，權限合併。首次登入強制改密碼、連錯 5 次鎖定、閒置自動鎖定                              |
| 課程類別與季別 | 四季班、暑期短期班、遊學團切換；各季日期由管理者在「季別行事曆」維護。教師與教室跨類別共用，時數和衝堂合併計算                                                         |
| 總覽           | 本季課程數、已排學生、教師時數警示、衝堂數、待處理事項                                                                                                                 |
| 排課行事曆     | 月／週／日／列表檢視，**拖曳換時段、拉下緣調時數**，衝堂先確認、可復原；也能點選「換時間」，由系統找空教室；同時段多班比對                                             |
| 建立／編輯課程 | 拖曳排教師、教室、學生（平板長按拖曳、手機分步點選），一次開同時段多班；依可授課級數與志願序排列合適的老師                                                             |
| 課程管理       | 篩選搜尋、批次發布草稿／換教室／通知、學生換班、匯出 Excel                                                                                                             |
| 教師管理       | 可授課級數 A～I、第一到第五志願與其他志願、志願收集（截止日、一鍵提醒、批次編輯）、時數監控、歷年授課紀錄、清單／卡片切換                                              |
| 學生管理       | 依測驗成績建議級數、判定與改判原因紀錄、批次判定可復原、時段意願與開班規劃、**審核學生的調整時段申請**、清單／卡片切換                                                 |
| 教室管理       | 空教室查詢、設備一覽、使用率分析、教室排課對照表                                                                                                                       |
| 自動分配下一季 | 四步驟精靈：匯入續讀調查 → 一季升一級、依時段志願序分配（沒填就保留原時段，A1 → B1）、衝堂再確認、正式發佈成獨立的一季；之後新生分批匯入，用「自動編班」排進剩下的名額 |
| 報表匯出匯入   | 真正產生 .xlsx；Excel／CSV 匯入學生、續讀調查結果、開課總表、測驗成績、教師、教室，含欄位對映、格式檢查與衝堂提醒，個資欄位自動略過                                    |
| 系統設定       | 帳號與身分、**課程名稱**（新增、改名、停用、排序，排課和志願共用）、季別行事曆、排課規則、密碼政策、系統日誌（可搜尋／匯出）                                           |
| 老師           | 我的課表（可列印、匯出）、課程與學生名單、填寫開課志願與可授課級數                                                                                                     |
| 分班老師       | 判定、批次修改學生級數，套用系統建議                                                                                                                                   |
| 學生           | 帳號＝學號；只看得到自己的分班結果與課表，可以申請調整上課時段、看審核結果、撤回申請                                                                                   |

另有完整英文介面（含彈窗、提示、通知、日誌與匯出檔）、RWD（手機、平板、桌機）、鍵盤操作與螢幕閱讀器標籤。

## 技術

- **前端**：React 18、TypeScript、Vite、React Router 7、TanStack Query；拖曳以 Pointer Events 自製（滑鼠與觸控都能用）
- **後端**：Node.js 22、Express 5、mysql2、zod、bcryptjs、jsonwebtoken、Helmet、express-rate-limit、pino
- **資料庫**：MySQL 8.4（也相容 MariaDB 10.11，例如 XAMPP 8.4）
- **共用套件** `@sched/shared`：型別、常數、排課規則（衝堂、班別代碼、時數、下一季規劃）與輸入驗證 schema，前後端同一份
- **測試**：Vitest（規則單元測試 20 項、API 整合測試 57 項，含權限與沙盒隔離）、Playwright（頁面與 RWD 檢查）
- **部署**：Docker 多階段建置，單一容器同時提供 API 與前端

```mermaid
flowchart LR
  B[瀏覽器<br/>React SPA] -- HTTPS・HttpOnly cookie・CSRF token --> A[Express API]
  A -- 參數化 SQL --> D[(MySQL<br/>每位訪客一個沙盒)]
  S[[@sched/shared<br/>排課規則・schema]] -.-> B
  S -.-> A
```

## 快速開始

需要 Node.js 20.6 以上。

### 方法一：Docker（最簡單）

```bash
cp .env.example .env
docker compose up --build
```

打開 <http://localhost:8080>，點登入頁的示範帳號即可。MySQL 會開在 `127.0.0.1:3312`，避開本機常用的 3306。

### 方法二：本機開發（熱更新）

```bash
npm install
cp .env.example .env          # 依你的資料庫修改 DATABASE_URL
docker compose up -d db       # 只啟動資料庫；或改用 XAMPP／本機 MySQL
npm run db:setup              # 建立資料表
npm run dev                   # API http://localhost:4000、網站 http://localhost:5173
```

用 XAMPP 的話，先在 phpMyAdmin 建立資料庫與帳號：

```sql
CREATE DATABASE sched CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'sched'@'localhost' IDENTIFIED BY 'sched';
GRANT ALL ON sched.* TO 'sched'@'localhost';
```

再把 `.env` 的 `DATABASE_URL` 改成 XAMPP 的埠號，例如 `mysql://sched:sched@127.0.0.1:3310/sched`。

### 示範帳號

| 帳號       | 密碼               | 身分                 |
| ---------- | ------------------ | -------------------- |
| `lin.pj`   | `Demo@Admin2026`   | 管理者（排課老師）   |
| `wang.dm`  | `Demo@Teacher2026` | 老師                 |
| `yang.sf`  | `Demo@Placer2026`  | 分班老師             |
| `lee.ml`   | `Welcome@2026!`    | 首次登入，需先改密碼 |
| `S1150201` | `Demo@Student2026` | 學生（王小明）       |

每位訪客的資料互不影響，閒置 24 小時自動清除；選單裡的「還原示範資料」可隨時重來。

## 常用指令

| 指令                | 說明                                                 |
| ------------------- | ---------------------------------------------------- |
| `npm run dev`       | 同時啟動 API 與前端開發伺服器                        |
| `npm test`          | 全部測試（API 測試需要 `sched_test` 資料庫，見下方） |
| `npm run typecheck` | TypeScript 型別檢查                                  |
| `npm run build`     | 建置前端與後端                                       |
| `npm start`         | 執行建置後的伺服器（設定 `WEB_DIST` 時一併提供前端） |
| `npm run format`    | Prettier 格式化                                      |

API 測試會清空並重建測試資料庫，預設連 `mysql://sched:sched@127.0.0.1:3306/sched_test`，可用 `TEST_DATABASE_URL` 覆寫。

## 中英文介面

程式一律寫中文，不需要在每個地方包一層函式；切換成英文時，由自訂的 JSX runtime（`apps/web/src/i18n/jsx-runtime.ts`）在產生畫面時換成英文。

| 要做什麼                   | 怎麼做                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| 改翻譯                     | 改 [`apps/web/src/i18n/en.json`](apps/web/src/i18n/en.json)，左邊中文、右邊英文              |
| 新增或修改畫面文字         | 直接寫中文，再執行 `npm run i18n:sync -w @sched/web`，漏掉的句子會加進 `en.json`，把英文填好 |
| 句子裡有變數               | `"已排入 {0} 老師": "{0} assigned"`；要分單複數寫成 `"衝堂 {0} 筆": "{0} conflict{0\|s}"`    |
| 同一個字在某處要用不同英文 | 在元素加 `data-en`，例如 `<button data-en="Day">日</button>`                                 |

`npm test` 會檢查所有中文（畫面、API 訊息、示範資料）都有翻譯，漏了就會失敗並列出是哪個檔案的哪一句。

## 專案結構

```
.
├── apps
│   ├── api                 Express API
│   │   ├── src
│   │   │   ├── db          連線、資料表遷移、去識別化的示範資料
│   │   │   ├── middleware  沙盒、登入、CSRF、流量限制、驗證、錯誤處理
│   │   │   ├── routes      各模組 API
│   │   │   └── services    沙盒建立與清除、資料讀取
│   │   └── test            API 整合測試
│   └── web                 React 前端
│       └── src
│           ├── layout      頁首、選單、頁尾
│           ├── pages       各模組頁面
│           ├── state       登入狀態與資料快取
│           └── ui          彈窗、提示、圖示
├── packages/shared         前後端共用的型別、規則、驗證
├── docs                    架構說明與截圖
├── Dockerfile
└── docker-compose.yml
```

## 部署（HTTPS，全部免費）

正式環境一律使用 HTTPS。目前的線上展示使用以下兩個免費方案，不需要信用卡：

| 用途     | 服務                                                                            | 免費額度                                        |
| -------- | ------------------------------------------------------------------------------- | ----------------------------------------------- |
| 資料庫   | [TiDB Cloud Starter](https://www.pingcap.com/tidb-cloud-starter/)（相容 MySQL） | 5 GiB 儲存、每月 5,000 萬 RU，強制 TLS 加密連線 |
| 應用程式 | [Vercel](https://vercel.com) Hobby（前端 CDN＋API 無伺服器函式）                | 自動簽發 HTTPS 憑證；不會休眠                   |

1. **資料庫**：在 TiDB Cloud 建立 Starter 實例（建議選新加坡），把消費上限設為 $0。用 SQL Editor 執行 `CREATE DATABASE sched;`，再到 Connect 產生密碼。
2. **應用程式**：Vercel → Add New → Project → 匯入這個 repo，Application Preset 選 **Other**（[`vercel.json`](vercel.json) 已設定好建置與路由）。
3. **只需要手動填一個變數**：

   ```
   DATABASE_URL=mysql://<前綴>.root:<密碼>@gateway01.<區域>.prod.aws.tidbcloud.com:4000/sched
   ```

其他設定（`DB_SSL`、`COOKIE_SECURE`、`TRUST_PROXY`、`JWT_SECRET`）會在 Vercel 上自動套用預設值。開啟 `COOKIE_SECURE` 後，http 會自動導向 https 並送出 HSTS 標頭；第一次啟動會自動建立資料表，訪客沙盒 24 小時後自動清除，資料量不會持續成長。

改用其他平台時，同一個 `Dockerfile` 也能部署到 Railway、Fly.io 或任何支援 Docker 的主機；資料庫可換成任一 MySQL 8 服務（需要加密連線時設 `DB_SSL=true`，自簽憑證另外提供 `DB_SSL_CA`）。

## 資安

完整說明見 [SECURITY.md](SECURITY.md)。重點：bcrypt、登入鎖定與流量限制、HttpOnly SameSite cookie＋CSRF、伺服器端權限檢查、zod 驗證與參數化 SQL、CSP 等安全標頭、日誌 IP 遮罩、個資最小化。

## 資料與授權

- 本專案改寫自作者為語言中心設計的排課系統原型；所有學校名稱、人名、聯絡方式與 IP 皆已替換為虛構的示範資料。
- 圖示來自 [Font Awesome Free](https://fontawesome.com)（CC BY 4.0）。
- 程式碼僅供作品集展示。
