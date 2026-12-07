-- 站內通知：管理者／老師的動作通知到相關的人（學生、老師），在各自的頁面顯示
CREATE TABLE IF NOT EXISTS notices (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sandbox_id   CHAR(22)     NOT NULL,
  target_type  ENUM('student','teacher') NOT NULL,
  target_id    VARCHAR(12)  NOT NULL,
  kind         VARCHAR(16)  NOT NULL,
  title        VARCHAR(64)  NOT NULL,
  body         VARCHAR(300) NOT NULL DEFAULT '',
  sender       VARCHAR(16)  NOT NULL DEFAULT '',
  created_at   DATETIME     NOT NULL,
  read_at      DATETIME     NULL,
  PRIMARY KEY (id),
  KEY idx_notices_target (sandbox_id, target_type, target_id, created_at),
  CONSTRAINT fk_notices_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
