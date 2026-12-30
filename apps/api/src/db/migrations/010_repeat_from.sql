-- 重複設定的開始日期；NULL＝這一季的開課日
ALTER TABLE courses ADD COLUMN repeat_from DATE NULL AFTER repeat_rule;
