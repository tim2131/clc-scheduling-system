-- Docker 開發環境第一次建立資料庫時執行：另外建一個測試用資料庫（API 測試會清空資料表）
CREATE DATABASE IF NOT EXISTS sched_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON sched_test.* TO 'sched'@'%';
FLUSH PRIVILEGES;
