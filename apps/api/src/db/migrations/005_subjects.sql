-- 續讀調查：學生填的下一季時段志願序，例如 ["2","1"]；NULL = 沒填，保留原時段
ALTER TABLE enrollments ADD COLUMN prefs JSON NULL;

-- 課程名稱清單：由管理者維護，排課、開課志願、匯入開課總表共用（原本寫死在程式裡）
CREATE TABLE IF NOT EXISTS subjects (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(8)   NOT NULL,
  name        VARCHAR(32)  NOT NULL,
  name_en     VARCHAR(40)  NOT NULL DEFAULT '',
  kind        ENUM('lang','elective','tour') NOT NULL,
  active      TINYINT(1)   NOT NULL DEFAULT 1,
  position    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (sandbox_id, id),
  UNIQUE KEY uk_subjects_name (sandbox_id, kind, name),
  CONSTRAINT fk_subjects_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
