-- 系統不寄信：忘記密碼改成送出申請，管理者重設後給臨時密碼
ALTER TABLE users
  -- 送出重設申請的時間；重設完就清掉
  ADD COLUMN reset_requested_at DATETIME NULL,
  -- 改過密碼的示範帳號，登入頁不再帶入原本的示範密碼
  ADD COLUMN pw_changed TINYINT(1) NOT NULL DEFAULT 0;
