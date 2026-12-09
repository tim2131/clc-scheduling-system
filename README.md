# 智慧排課與分班系統

> 給教學單位排課老師用的排課後台：把教師、教室、學生**拖曳**進課程，系統即時檢查衝堂、教師時數與學生必排時段，並能把本季課表一鍵升級成下一季。

React 18 ＋ Node.js（Express）＋ MySQL，前後端以 TypeScript 撰寫、共用同一份排課規則。作品集展示版讓**每位訪客都有自己獨立的資料沙盒**，可以放心亂改。

**線上展示：<https://tim2131-smart-scheduling.vercel.app>**（登入頁點一下示範帳號即可進入）

| 總覽                                        | 行事曆拖曳排課                                            |
| ------------------------------------------- | --------------------------------------------------------- |
| ![總覽畫面](docs/screenshots/dashboard.png) | ![拖曳課程到其他時段](docs/screenshots/calendar-drag.png) |

## 功能

| 模組           | 重點                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 登入與帳號     | 管理者／老師／學生三種權限分頁登入（示範帳號已帶入）、首次登入強制改密碼、連錯 5 次鎖定、閒置自動鎖定                      |
| 總覽           | 本季課程數、已排學生、教師時數警示、衝堂數、待處理事項                                                                     |
| 排課行事曆     | 週／日／月／列表檢視，**拖曳換時段、拉下緣調時數**，衝堂先確認，可復原；同時段多班比對                                     |
| 建立／編輯課程 | 拖曳排教師、教室、學生（平板長按拖曳），同時段多班、重複星期、批次排入                                                     |
| 課程管理       | 篩選搜尋、批次發布草稿／換教室／通知、匯出 Excel                                                                           |
| 教師管理       | 開課志願（含「無回應」「其他」）、偏好時段矩陣、時數監控、衝突查看                                                         |
| 學生管理       | 智慧判定、批次修改級數、備註與必排時段、新舊生時段意願比對、**審核學生的調整時段申請**（同意時有同級同時段的班就直接轉班） |
| 教室管理       | 空教室查詢、使用率分析、教室排課對照表                                                                                     |
| 自動分配下一季 | 四步驟精靈：一季升一級、續讀生自動分配、衝堂再確認、正式發佈                                                               |
| 報表匯出匯入   | 真正產生 .xlsx；Excel／CSV 匯入含欄位對映與格式檢查                                                                        |
| 系統設定       | 帳號權限、排序規則、密碼政策、系統日誌（可搜尋／匯出）                                                                     |
| 老師視角       | 我的課表、填寫開課志願與偏好時段                                                                                           |
| 學生視角       | 帳號＝學號；只看得到自己的分班結果與課表，可以申請調整上課時段、看審核結果與承辦回覆、撤回待審核的申請                     |

另有英文介面切換、RWD（手機、平板、桌機）、鍵盤操作與螢幕閱讀器標籤。

## 技術

- **前端**：React 18、TypeScript、Vite、React Router 7、TanStack Query；拖曳以 Pointer Events 自製（滑鼠與觸控都能用）
- **後端**：Node.js 22、Express 5、mysql2、zod、bcryptjs、jsonwebtoken、Helmet、express-rate-limit、pino
- **資料庫**：MySQL 8.4（也相容 MariaDB 10.11，例如 XAMPP 8.4）
- **共用套件** `@sched/shared`：型別、常數、排課規則（衝堂、班別代碼、時數、下一季規劃）與輸入驗證 schema，前後端同一份
- **測試**：Vitest（規則單元測試、API 整合測試含權限與沙盒隔離）、Playwright（頁面與 RWD 檢查）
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

打開 <http://localhost:8080>，點登入頁的示範帳號即可。MySQL 會開在 `127.0.0.1:3307`，避開本機常用的 3306。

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

| 用途     | 服務                                                                            | 免費額度                                                 |
| -------- | ------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 資料庫   | [TiDB Cloud Starter](https://www.pingcap.com/tidb-cloud-starter/)（相容 MySQL） | 5 GiB 儲存、每月 5,000 萬 RU，強制 TLS 加密連線          |
| 應用程式 | [Render](https://render.com) Free Web Service（Docker）                         | 自動簽發 HTTPS 憑證；閒置 15 分鐘會休眠，喚醒約需 1 分鐘 |

1. **資料庫**：在 TiDB Cloud 建立 Starter 實例（建議選新加坡），把消費上限設為 $0。用 SQL Editor 執行 `CREATE DATABASE sched;`，再到 Connect 產生密碼。
2. **應用程式**：Render → New → **Blueprint** → 選這個 repo，會讀取 [`render.yaml`](render.yaml) 建立免費的 Docker 服務；`JWT_SECRET` 由 Render 自動產生。
3. **只需要手動填一個變數**：

   ```
   DATABASE_URL=mysql://<前綴>.root:<密碼>@gateway01.<區域>.prod.aws.tidbcloud.com:4000/sched
   ```

其他設定（`DB_SSL`、`COOKIE_SECURE`、`TRUST_PROXY`）已寫在 `render.yaml`，Render 的網址會自動加入允許來源。開啟 `COOKIE_SECURE` 後，http 會自動導向 https 並送出 HSTS 標頭；第一次啟動會自動建立資料表，訪客沙盒 24 小時後自動清除，資料量不會持續成長。

改用其他平台時，同一個 `Dockerfile` 也能部署到 Railway、Fly.io 或任何支援 Docker 的主機；資料庫可換成任一 MySQL 8 服務（需要加密連線時設 `DB_SSL=true`，自簽憑證另外提供 `DB_SSL_CA`）。

## 資安

完整說明見 [SECURITY.md](SECURITY.md)。重點：bcrypt、登入鎖定與流量限制、HttpOnly SameSite cookie＋CSRF、伺服器端權限檢查、zod 驗證與參數化 SQL、CSP 等安全標頭、日誌 IP 遮罩、個資最小化。

## 資料與授權

- 本專案改寫自作者為語言中心設計的排課系統原型；所有學校名稱、人名、聯絡方式與 IP 皆已替換為虛構的示範資料。
- 圖示來自 [Font Awesome Free](https://fontawesome.com)（CC BY 4.0）。
- 程式碼僅供作品集展示。
