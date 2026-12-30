-- 停課日：國定假日、颱風等，全中心共用；不補課，季別的結束日不變
CREATE TABLE holidays (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sandbox_id CHAR(22) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  name VARCHAR(20) NOT NULL,
  name_en VARCHAR(60) NOT NULL DEFAULT '',
  KEY idx_holidays (sandbox_id, start_date),
  CONSTRAINT fk_holidays_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 通知是哪一件事發出來的；改日期或刪除時，先收回舊的通知
ALTER TABLE notices ADD COLUMN ref VARCHAR(24) NULL;
