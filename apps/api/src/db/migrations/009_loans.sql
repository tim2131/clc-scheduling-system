-- 教室借用：管理者登記，有課的時間不能借
CREATE TABLE room_loans (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  sandbox_id CHAR(22) NOT NULL,
  room_id VARCHAR(16) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  from_hour TINYINT NOT NULL,
  to_hour TINYINT NOT NULL,
  borrower VARCHAR(20) NOT NULL,
  reason VARCHAR(30) NOT NULL,
  KEY idx_room_loans (sandbox_id, room_id, start_date),
  CONSTRAINT fk_room_loans_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
