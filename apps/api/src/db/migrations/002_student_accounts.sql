-- 學生帳號：帳號＝學號，只能看自己的課表與申請
ALTER TABLE users MODIFY COLUMN role ENUM('admin','teacher','student') NOT NULL;
ALTER TABLE users ADD COLUMN student_id VARCHAR(12) NULL;

-- 學生調整時段申請：學生登入學生端提出，管理者在「學生管理 · 調整申請」審核
CREATE TABLE IF NOT EXISTS student_requests (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sandbox_id  CHAR(22)     NOT NULL,
  student_id  VARCHAR(12)  NOT NULL,
  from_code   VARCHAR(4)   NOT NULL DEFAULT '',
  want_code   VARCHAR(4)   NOT NULL,
  reason      VARCHAR(200) NOT NULL,
  status      ENUM('待審核','已同意','未同意') NOT NULL DEFAULT '待審核',
  reply       VARCHAR(200) NOT NULL DEFAULT '',
  created_at  DATETIME     NOT NULL,
  decided_at  DATETIME     NULL,
  decided_by  VARCHAR(16)  NOT NULL DEFAULT '',
  PRIMARY KEY (id),
  KEY idx_sr_sandbox_status (sandbox_id, status),
  KEY idx_sr_student (sandbox_id, student_id),
  CONSTRAINT fk_sr_student FOREIGN KEY (sandbox_id, student_id) REFERENCES students (sandbox_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
