# 資安說明

這個專案雖然是作品集示範，但照正式系統的標準實作。以下是實際做了哪些防護、對應到程式的哪裡。

## 身分驗證與帳號

| 項目         | 做法                                                                     | 位置                                               |
| ------------ | ------------------------------------------------------------------------ | -------------------------------------------------- |
| 密碼儲存     | bcrypt（cost 12）雜湊，不存明碼                                          | `apps/api/src/routes/auth.ts`                      |
| 密碼規則     | 至少 12 碼、需含英文字母、數字與符號；前後端共用同一份驗證               | `packages/shared/src/constants.ts`、`schemas.ts`   |
| 暴力破解     | 同一帳號連錯 5 次鎖定 15 分鐘；每個 IP 每 15 分鐘最多 20 次登入請求      | `auth.ts`、`middleware/rateLimit.ts`               |
| 帳號列舉     | 帳號不存在時仍做一次 bcrypt 比對、回傳相同訊息；忘記密碼一律回覆同一句話 | `auth.ts`                                          |
| 首次登入     | 新帳號與重設後的帳號必須先改密碼，改密碼前其他 API 一律拒絕              | `middleware/auth.ts`                               |
| 閒置         | 前端閒置自動鎖定（需重新輸入密碼）；登入憑證 2 小時未使用自動失效        | `pages/account/IdleLock.tsx`、`middleware/auth.ts` |
| 讓舊登入失效 | 改密碼、停用帳號、變更權限時遞增 `token_version`，其他裝置的登入立即失效 | `users.token_version`                              |

## 工作階段與 CSRF

- 登入憑證（JWT，HS256）放在 **HttpOnly、SameSite=Lax** 的 cookie，前端 JavaScript 讀不到；HTTPS 部署時加上 `Secure`。
- 所有寫入請求（POST/PATCH/PUT/DELETE）需同時帶 `csrf` cookie 與 `x-csrf-token` 標頭（double-submit），以固定時間比較；並檢查 `Origin` 是否在允許清單。
- CORS 只允許設定檔裡的網域，且需帶 credentials。

## 授權（RBAC）

- 每支 API 在伺服器端檢查身分：管理者才能排課、管理教師／教室／帳號、看系統日誌；老師只能看自己的課程與名單、填自己的志願；分班老師只能判定學生級數；學生只拿得到自己的資料。
- 一個帳號可以有多種身分，權限取聯集；變更身分或停用後，舊的登入立即失效。管理者不能移除自己的管理者身分，避免沒有人能管理。
- 各身分登入時只回傳用得到的資料，不是前端隱藏（例如老師拿不到其他老師的志願，也拿不到全校學生名單）。
- 即使自己組請求，也改不了權限以外的欄位（伺服器端拒絕）。
- 自動化測試涵蓋這些情境：`apps/api/test/data.test.ts`。

## 輸入驗證與注入防護

- 所有輸入用 zod 驗證型別、長度、格式；前後端共用同一份 schema。
- SQL 一律參數化，連線關閉 `multipleStatements`；路徑參數只接受英數字。
- 寫入前確認引用的教師、教室、學生確實存在於同一個沙盒。
- 匯出 CSV 時處理公式注入（`=`、`+`、`-`、`@` 開頭的儲存格）。
- 匯入 Excel 只在瀏覽器解析，檔案上限 2 MB／500 筆，電子郵件、電話、護照與居留證等欄位會自動略過，不會上傳。

## HTTP 安全標頭（Helmet）

- Content-Security-Policy：只允許自己的網域載入程式；字型只允許 Google Fonts；禁止被嵌入 iframe。
- HSTS（HTTPS 部署時）、X-Content-Type-Options、Referrer-Policy: no-referrer、關閉 `X-Powered-By`。
- JSON 請求大小上限 1 MB。

## 訪客沙盒

- 每位訪客第一次進站會得到一個隨機 128 位元的沙盒 ID（HttpOnly cookie），所有資料表都以 `(sandbox_id, id)` 為主鍵，查詢一律帶沙盒條件，訪客之間完全隔離。
- 閒置 24 小時自動刪除；總數有上限；每個 IP 每小時最多建立 30 個。

## 日誌與個資

- 系統日誌記錄登入、新增、修改、刪除、排課異動（操作者、時間、內容、IP）。
- IP 只存遮罩後的值（例如 `203.0.113.x`）；伺服器日誌不記錄 cookie、密碼、標頭。
- 不收集教師 Email、電話與學生護照／居留證號碼。
- 示範資料全部去識別化。

## 密鑰與設定

- 密鑰只放在 `.env`（不進 Git）；`.env.example` 只有範例值。
- 正式環境若 `JWT_SECRET` 太弱會拒絕啟動，沒設定則自動產生隨機值。
- 登入頁公開的示範帳號密碼只能登入各自的沙盒，不是正式環境的密鑰。

## 相依套件

- CI 會跑 `npm audit --omit=dev --audit-level=high`。
- 已把 react-router 升到 7.18 以上，修補 open redirect 與 ReDoS 公告。

## 回報問題

發現安全問題請直接寄信給作者，不要公開開 issue。
