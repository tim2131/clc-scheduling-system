-- 每位訪客一個沙盒；所有資料表都以 (sandbox_id, id) 為主鍵，刪除沙盒時連帶清除
CREATE TABLE IF NOT EXISTS sandboxes (
  id           CHAR(22)    NOT NULL,
  created_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip_hash      CHAR(64)    NULL,
  PRIMARY KEY (id),
  KEY idx_sandboxes_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sandbox_id      CHAR(22)     NOT NULL,
  username        VARCHAR(32)  NOT NULL,
  name            VARCHAR(16)  NOT NULL,
  role            ENUM('admin','teacher') NOT NULL,
  teacher_id      VARCHAR(8)   NULL,
  password_hash   VARCHAR(72)  NOT NULL,
  must_change_pw  TINYINT(1)   NOT NULL DEFAULT 0,
  status          ENUM('啟用','停用') NOT NULL DEFAULT '啟用',
  failed_attempts INT          NOT NULL DEFAULT 0,
  locked_until    DATETIME     NULL,
  token_version   INT          NOT NULL DEFAULT 0,
  last_login_at   DATETIME     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (sandbox_id, username),
  CONSTRAINT fk_users_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rooms (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(16)  NOT NULL,
  name        VARCHAR(24)  NOT NULL,
  cap         INT          NOT NULL,
  bld         VARCHAR(48)  NOT NULL DEFAULT '',
  equipment   JSON         NOT NULL,
  open_hours  VARCHAR(48)  NOT NULL DEFAULT '',
  status      ENUM('正常','維護中','停用') NOT NULL DEFAULT '正常',
  PRIMARY KEY (sandbox_id, id),
  CONSTRAINT fk_rooms_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teachers (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(8)   NOT NULL,
  name        VARCHAR(16)  NOT NULL,
  title       VARCHAR(16)  NOT NULL,
  type        ENUM('專任','兼任') NOT NULL,
  base_hours  INT          NOT NULL,
  extra_hours INT          NOT NULL DEFAULT 0,
  levels      JSON         NOT NULL,
  wishes      JSON         NULL,
  others      JSON         NOT NULL,
  avail       JSON         NOT NULL,
  history     JSON         NOT NULL,
  active      TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (sandbox_id, id),
  CONSTRAINT fk_teachers_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS students (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(12)  NOT NULL,
  zh          VARCHAR(16)  NOT NULL,
  en          VARCHAR(32)  NOT NULL,
  nat         VARCHAR(16)  NOT NULL,
  level       VARCHAR(2)   NOT NULL,
  sec         INT          NOT NULL DEFAULT 1,
  pref_code   VARCHAR(4)   NOT NULL DEFAULT '',
  type        ENUM('new','cont','ret') NOT NULL,
  gap         INT          NOT NULL DEFAULT 0,
  special     VARCHAR(16)  NOT NULL DEFAULT '',
  enroll      VARCHAR(16)  NOT NULL,
  pref        VARCHAR(32)  NOT NULL DEFAULT '',
  forced      JSON         NULL,
  notes       JSON         NOT NULL,
  tests       JSON         NOT NULL,
  hours       INT          NOT NULL DEFAULT 0,
  attendance  INT          NOT NULL DEFAULT 0,
  history     JSON         NOT NULL,
  judge       VARCHAR(8)   NOT NULL DEFAULT '',
  sug         VARCHAR(2)   NOT NULL DEFAULT '',
  active      TINYINT(1)   NOT NULL DEFAULT 1,
  entry       VARCHAR(16)  NOT NULL DEFAULT '',
  renew       VARCHAR(8)   NOT NULL DEFAULT '',
  PRIMARY KEY (sandbox_id, id),
  CONSTRAINT fk_students_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS courses (
  sandbox_id  CHAR(22)     NOT NULL,
  id          VARCHAR(8)   NOT NULL,
  term        VARCHAR(64)  NOT NULL,
  type        ENUM('必修','小班','選修') NOT NULL,
  name        VARCHAR(32)  NOT NULL,
  level       VARCHAR(2)   NOT NULL,
  day         TINYINT      NOT NULL,
  start_hour  TINYINT      NOT NULL,
  duration    TINYINT      NOT NULL,
  teacher_id  VARCHAR(8)   NOT NULL,
  room_id     VARCHAR(16)  NOT NULL,
  cap         INT          NOT NULL,
  repeat_text VARCHAR(128) NOT NULL DEFAULT '',
  status      ENUM('正常','草稿') NOT NULL DEFAULT '正常',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (sandbox_id, id),
  KEY idx_courses_term_day (sandbox_id, term, day),
  CONSTRAINT fk_courses_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE,
  CONSTRAINT fk_courses_teacher FOREIGN KEY (sandbox_id, teacher_id) REFERENCES teachers (sandbox_id, id),
  CONSTRAINT fk_courses_room FOREIGN KEY (sandbox_id, room_id) REFERENCES rooms (sandbox_id, id),
  CONSTRAINT ck_courses_time CHECK (day BETWEEN 1 AND 7 AND start_hour BETWEEN 8 AND 17 AND duration BETWEEN 1 AND 4 AND start_hour + duration <= 18)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS course_students (
  sandbox_id  CHAR(22)     NOT NULL,
  course_id   VARCHAR(8)   NOT NULL,
  student_id  VARCHAR(12)  NOT NULL,
  position    INT          NOT NULL DEFAULT 0,
  PRIMARY KEY (sandbox_id, course_id, student_id),
  KEY idx_cs_student (sandbox_id, student_id),
  CONSTRAINT fk_cs_course FOREIGN KEY (sandbox_id, course_id) REFERENCES courses (sandbox_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_cs_student FOREIGN KEY (sandbox_id, student_id) REFERENCES students (sandbox_id, id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS logs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sandbox_id  CHAR(22)     NOT NULL,
  at          DATETIME     NOT NULL,
  user_name   VARCHAR(16)  NOT NULL,
  action      VARCHAR(16)  NOT NULL,
  detail      VARCHAR(255) NOT NULL,
  ip          VARCHAR(45)  NOT NULL DEFAULT '—',
  PRIMARY KEY (id),
  KEY idx_logs_sandbox_at (sandbox_id, at),
  CONSTRAINT fk_logs_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  sandbox_id  CHAR(22)     NOT NULL,
  k           VARCHAR(32)  NOT NULL,
  v           JSON         NOT NULL,
  PRIMARY KEY (sandbox_id, k),
  CONSTRAINT fk_settings_sandbox FOREIGN KEY (sandbox_id) REFERENCES sandboxes (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
