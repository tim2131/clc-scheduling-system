-- 2026-12-30 版：年度與季別、換季、遊學團梯次、草稿可以先不排老師和教室

-- 本季、下一季、已結束改由日期推算，不再存狀態；from_term＝由哪一季自動分配發佈過來
ALTER TABLE terms
  ADD COLUMN year INT NOT NULL DEFAULT 0,
  ADD COLUMN from_term VARCHAR(64) NULL,
  ADD COLUMN name_en VARCHAR(60) NOT NULL DEFAULT '',
  ADD COLUMN class_groups JSON NULL;
UPDATE terms SET year = YEAR(start_date) + IF(MONTH(start_date) = 12, 1, 0);
ALTER TABLE terms DROP COLUMN state, DROP COLUMN position;

-- 示範環境的「模擬日期」：和實際日期差幾天
ALTER TABLE sandboxes ADD COLUMN day_shift INT NOT NULL DEFAULT 0;

-- 換季後重新收集志願：上一次填的先留著，帶進表單讓老師確認
ALTER TABLE teachers ADD COLUMN last_wishes JSON NULL;

-- 草稿的教室可以先空著（老師已經可以是空的）
ALTER TABLE courses MODIFY COLUMN room_id VARCHAR(16) NULL;
