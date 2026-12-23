-- 2026-12 版：課程類別與季別、小班每天上課、一帳號多身分、志願與級數判定流程

-- 沙盒版本：示範資料結構改變時加一，舊版沙盒會自動換成新的
ALTER TABLE sandboxes ADD COLUMN seed_version INT NOT NULL DEFAULT 1;

-- 季別／期別：四季班的一季、暑期短期班的一期、遊學團的一梯
CREATE TABLE IF NOT EXISTS terms (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(64)  NOT NULL,
  program     ENUM('reg','short','tour') NOT NULL DEFAULT 'reg',
  start_date  DATE         NOT NULL,
  end_date    DATE         NOT NULL,
  weeks       INT          NOT NULL,
  state       ENUM('current','open','closed') NOT NULL DEFAULT 'open',
  position    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (sandbox_id, id),
  CONSTRAINT fk_terms_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE,
  CONSTRAINT ck_terms_dates CHECK (end_date > start_date AND weeks > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO terms (sandbox_id, id, program, start_date, end_date, weeks, state, position)
  SELECT DISTINCT sandbox_id, term, 'reg', '2026-09-28', '2026-12-18', 12, 'open', 0 FROM courses;

-- 上課日獨立成表：小班課程週一到週五每天上課，一門課對應多天
CREATE TABLE IF NOT EXISTS course_days (
  sandbox_id  CHAR(22)     NOT NULL,
  course_id   VARCHAR(8)   NOT NULL,
  day         TINYINT      NOT NULL,
  PRIMARY KEY (sandbox_id, course_id, day),
  CONSTRAINT fk_cd_course FOREIGN KEY (sandbox_id, course_id) REFERENCES courses (sandbox_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_cd_day CHECK (day BETWEEN 1 AND 7)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO course_days (sandbox_id, course_id, day) SELECT sandbox_id, id, day FROM courses;

-- @optional 有些雲端資料庫預設不建立 CHECK 條件
ALTER TABLE courses DROP CONSTRAINT ck_courses_time;
ALTER TABLE courses DROP INDEX idx_courses_term_day;
ALTER TABLE courses DROP COLUMN day, DROP COLUMN repeat_text;
UPDATE courses SET type = '小班' WHERE type = '必修';
-- @optional 只剩小班與選修兩種類型；不支援縮減選項的資料庫可以略過
ALTER TABLE courses MODIFY COLUMN type ENUM('小班','選修') NOT NULL;
-- 還沒有老師的班先存成草稿，老師欄位可以是空的（待指派）
ALTER TABLE courses MODIFY COLUMN teacher_id VARCHAR(8) NULL;
ALTER TABLE courses
  ADD COLUMN repeat_rule ENUM('每週','每兩週','不重複') NOT NULL DEFAULT '每週',
  ADD COLUMN repeat_until DATE NULL,
  ADD COLUMN repeat_count INT NULL,
  ADD INDEX idx_courses_term (sandbox_id, term);
ALTER TABLE courses ADD CONSTRAINT fk_courses_term FOREIGN KEY (sandbox_id, term) REFERENCES terms (sandbox_id, id);

-- 學生每一季的報名資料：每季各自獨立（級數、編號時段、測驗、判定紀錄…）
CREATE TABLE IF NOT EXISTS enrollments (
  sandbox_id  CHAR(22)     NOT NULL,
  term_id     VARCHAR(64)  NOT NULL,
  student_id  VARCHAR(12)  NOT NULL,
  level       VARCHAR(2)   NOT NULL DEFAULT '—',
  slot_code   VARCHAR(2)   NOT NULL DEFAULT '1',
  type        ENUM('new','cont','ret') NOT NULL,
  gap         INT          NOT NULL DEFAULT 0,
  forced      JSON         NULL,
  tests       JSON         NOT NULL,
  hours       INT          NOT NULL DEFAULT 0,
  attendance  INT          NOT NULL DEFAULT 0,
  suggested   VARCHAR(2)   NOT NULL DEFAULT 'A',
  judge       ENUM('尚未判定','待判定','判定完成','已同步') NOT NULL DEFAULT '尚未判定',
  judged_by   VARCHAR(16)  NOT NULL DEFAULT '',
  judged_at   DATETIME     NULL,
  judge_reason VARCHAR(100) NOT NULL DEFAULT '',
  renew       ENUM('確定續讀','未回覆','不續讀','—') NOT NULL DEFAULT '—',
  PRIMARY KEY (sandbox_id, term_id, student_id),
  KEY idx_enroll_student (sandbox_id, student_id),
  CONSTRAINT fk_enroll_term FOREIGN KEY (sandbox_id, term_id) REFERENCES terms (sandbox_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_enroll_student FOREIGN KEY (sandbox_id, student_id) REFERENCES students (sandbox_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO enrollments (sandbox_id, term_id, student_id, level, slot_code, type, gap, forced, tests, hours, attendance, suggested, judge, renew)
  SELECT s.sandbox_id, t.id, s.id, s.level, SUBSTRING(CONCAT(s.pref_code, '11'), 2, 1), s.type, s.gap, s.forced, s.tests, s.hours,
         s.attendance, LEFT(CONCAT(s.sug, 'A'), 1),
         IF(s.judge IN ('尚未判定','待判定','判定完成','已同步'), s.judge, '尚未判定'),
         IF(s.renew IN ('確定續讀','未回覆','不續讀'), s.renew, '—')
  FROM students s JOIN (SELECT sandbox_id, MIN(id) AS id FROM terms GROUP BY sandbox_id) t ON t.sandbox_id = s.sandbox_id;
ALTER TABLE students
  DROP COLUMN level, DROP COLUMN sec, DROP COLUMN pref_code, DROP COLUMN type, DROP COLUMN gap, DROP COLUMN pref,
  DROP COLUMN forced, DROP COLUMN tests, DROP COLUMN hours, DROP COLUMN attendance, DROP COLUMN judge, DROP COLUMN sug,
  DROP COLUMN renew;

-- 教師：不再收集可授課時段，改看可授課級數（levels）與第一到第五志願（wishes）
ALTER TABLE teachers
  DROP COLUMN avail,
  ADD COLUMN wish_at DATETIME NULL,
  ADD COLUMN max_hours INT NOT NULL DEFAULT 0,
  ADD COLUMN online TINYINT(1) NOT NULL DEFAULT 0;
UPDATE teachers SET max_hours = base_hours * 2;

-- 一個帳號可以有多種身分，權限合併
ALTER TABLE users ADD COLUMN roles SET('admin','teacher','placer','student') NOT NULL DEFAULT 'teacher';
UPDATE users SET roles = CONCAT(role, '');
ALTER TABLE users DROP COLUMN role;

-- 學生換時段申請：記下是哪一季；時段代碼改為 1–4
ALTER TABLE student_requests ADD COLUMN term_id VARCHAR(64) NOT NULL DEFAULT '';
UPDATE student_requests SET from_code = SUBSTRING(CONCAT(from_code, '11'), 2, 1), want_code = SUBSTRING(CONCAT(want_code, '11'), 2, 1);

-- 按過「請忽略」的提醒：不再跳出，可以從通知的「已忽略的提醒」恢復
CREATE TABLE IF NOT EXISTS ignored_issues (
  sandbox_id  CHAR(22)     NOT NULL,
  issue_key   VARCHAR(191) NOT NULL,
  label       VARCHAR(200) NOT NULL,
  ignored_by  VARCHAR(16)  NOT NULL,
  ignored_at  DATETIME     NOT NULL,
  PRIMARY KEY (sandbox_id, issue_key),
  CONSTRAINT fk_ignored_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
