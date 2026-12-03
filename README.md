# 華語中心排課系統

> 給語言中心排課老師用的排課後台：把教師、教室、學生**拖曳**進課程，系統即時檢查衝堂、教師時數與學生必排時段，並能把本季課表一鍵升級成下一季。

React 18 ＋ Node.js（Express）＋ MySQL，前後端以 TypeScript 撰寫、共用同一份排課規則。作品集展示版讓**每位訪客都有自己獨立的資料沙盒**，可以放心亂改。

| 總覽                                        | 行事曆拖曳排課                                            |
| ------------------------------------------- | --------------------------------------------------------- |
| ![總覽畫面](docs/screenshots/dashboard.png) | ![拖曳課程到其他時段](docs/screenshots/calendar-drag.png) |

## 功能

| 模組           | 重點                                                                                   |
| -------------- | -------------------------------------------------------------------------------------- |
| 登入與帳號     | 示範帳號一鍵登入、首次登入強制改密碼、連錯 5 次鎖定、閒置自動鎖定                      |
| 總覽           | 本季課程數、已排學生、教師時數警示、衝堂數、待處理事項                                 |
| 排課行事曆     | 週／日／月／列表檢視，**拖曳換時段、拉下緣調時數**，衝堂先確認，可復原；同時段多班比對 |
| 建立／編輯課程 | 拖曳排教師、教室、學生（平板長按拖曳），同時段多班、重複星期、批次排入                 |
| 課程管理       | 篩選搜尋、批次發布草稿／換教室／通知、匯出 Excel                                       |
| 教師管理       | 開課志願（含「無回應」「其他」）、偏好時段矩陣、時數監控、衝突查看                     |
| 學生管理       | 智慧判定、批次修改級數、備註與必排時段、新舊生時段意願比對                             |
| 教室管理       | 空教室查詢、使用率分析、教室排課對照表                                                 |
| 自動分配下一季 | 四步驟精靈：一季升一級、續讀生自動分配、衝堂再確認、正式發佈                           |
| 報表匯出匯入   | 真正產生 .xlsx；Excel／CSV 匯入含欄位對映與格式檢查                                    |
| 系統設定       | 帳號權限、排序規則、密碼政策、系統日誌（可搜尋／匯出）                                 |
| 老師視角       | 我的課表、填寫開課志願與偏好時段                                                       |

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

| 帳號      | 密碼               | 身分                 |
| --------- | ------------------ | -------------------- |
| `lin.pj`  | `Demo@Admin2026`   | 管理者（排課老師）   |
| `wang.dm` | `Demo@Teacher2026` | 老師                 |
| `lee.ml`  | `Welcome@2026!`    | 首次登入，需先改密碼 |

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

## 部署（HTTPS）

正式環境一律使用 HTTPS。建議選會自動簽發憑證的平台：

1. **資料庫**：任一 MySQL 8 服務，例如 [Aiven for MySQL](https://aiven.io/mysql)（有免費方案）、Railway、雲端主機上的 MySQL。
2. **應用程式**：用本專案的 `Dockerfile` 部署到 [Render](https://render.com)（New → Web Service → 選這個 repo，Runtime 選 Docker），或 Railway、Fly.io。平台會提供 `https://` 網址，也能綁自己的網域。免費方案閒置一段時間會休眠，第一次開啟要等幾十秒。
3. **環境變數**：

   | 變數            | 值                                   |
   | --------------- | ------------------------------------ |
   | `DATABASE_URL`  | `mysql://帳號:密碼@主機:3306/資料庫` |
   | `JWT_SECRET`    | 至少 32 字元的隨機字串               |
   | `CORS_ORIGINS`  | 網站的 https 網址                    |
   | `COOKIE_SECURE` | `true`                               |
   | `TRUST_PROXY`   | `1`（平台前面有反向代理）            |

開啟 `COOKIE_SECURE` 後，http 會自動導向 https，並送出 HSTS 標頭；第一次啟動會自動建立資料表。

## 資安

完整說明見 [SECURITY.md](SECURITY.md)。重點：bcrypt、登入鎖定與流量限制、HttpOnly SameSite cookie＋CSRF、伺服器端權限檢查、zod 驗證與參數化 SQL、CSP 等安全標頭、日誌 IP 遮罩、個資最小化。

## 資料與授權

- 本專案改寫自作者為語言中心設計的排課系統原型；所有學校名稱、人名、聯絡方式與 IP 皆已替換為虛構的示範資料。
- 圖示來自 [Font Awesome Free](https://fontawesome.com)（CC BY 4.0）。
- 程式碼僅供作品集展示。
